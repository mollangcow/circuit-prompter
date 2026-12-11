"""The phone as a camera: an HTTPS listener on this computer's Wi-Fi address.

Phone browsers give a page the camera only over HTTPS, so the phone page is
served from a second listener with a self-signed certificate (the phone shows
a warning once). The desktop page reaches the frames and photos through the
app's own server (/api/phone/*), which stays on 127.0.0.1.

Shared state, all in memory: the newest frame and photo, whether the phone's
camera should run (`live`), the desktop's diagnosis button state (`test`), the
phone's dock presses (`cmd`), and the part boxes the phone draws (`track`).
"""
import json
import os
import secrets
import shutil
import socket
import ssl
import subprocess
import threading
import time
from http.server import BaseHTTPRequestHandler
from socketserver import ThreadingMixIn, TCPServer
from urllib.parse import parse_qs, urlparse

from . import config

FRAME_MAX = 3_000_000
PHOTO_MAX = 20_000_000
TRACK_MAX = 120_000
CONNECTED_WITHIN = 4.0
TEST_STATES = ('', 'ready', 'up', 'running', 'reset')
COMMANDS = ('test', 'reset', 'run')
PAGE = config.PUBLIC_DIR / 'phone.html'
TRACK_SCRIPT = config.PUBLIC_DIR / 'js' / 'camera' / 'live-track.mjs'
ENDED_PAGE = ('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">'
              '<p style="font:16px system-ui;padding:24px">연결이 끝났습니다. 컴퓨터에서 QR 코드를 다시 띄워 주세요.</p>').encode('utf-8')


class Link:
    """What the desktop and the phone share. Every field is guarded by `cond`."""

    def __init__(self):
        self.cond = threading.Condition()
        self.token = None
        self.frame, self.frame_seq, self.frame_at = None, 0, 0.0
        self.photo, self.photo_seq = None, 0
        self.live, self.live_by = True, ''
        self.test = ''
        self.cmd, self.cmd_seq = '', 0
        self.track, self.track_sig, self.track_seq = None, '', 0
        self.seen_at = 0.0
        self.server, self.ip, self.port = None, None, None

    def valid(self, token):
        with self.cond:
            return bool(self.token and token and secrets.compare_digest(token, self.token))

    def new_token(self):
        with self.cond:
            self.token = secrets.token_urlsafe(16)
            self.frame, self.frame_at, self.photo = None, 0.0, None
            self.live, self.live_by, self.seen_at, self.test = True, '', 0.0, ''
            self.track, self.track_sig, self.track_seq = None, '', self.track_seq + 1
            self.cond.notify_all()
            return self.token

    def end(self):
        with self.cond:
            self.token, self.frame, self.photo = None, None, None
            self.cond.notify_all()

    def status(self):
        with self.cond:
            return {'active': bool(self.token),
                    'connected': bool(self.token) and time.time() - max(self.frame_at, self.seen_at) < CONNECTED_WITHIN,
                    'frameSeq': self.frame_seq, 'photoSeq': self.photo_seq, 'live': self.live, 'liveBy': self.live_by,
                    'test': self.test, 'cmd': self.cmd, 'cmdSeq': self.cmd_seq, 'trackSig': self.track_sig}

    def wait_for(self, kind, after, timeout):
        """(seq, jpeg) once a frame or photo numbered after `after` exists, or None after `timeout` s."""
        end = time.time() + timeout
        with self.cond:
            while True:
                seq, data = (self.frame_seq, self.frame) if kind == 'frame' else (self.photo_seq, self.photo)
                if self.token and data is not None and seq > after:
                    return seq, data
                left = end - time.time()
                if left <= 0:
                    return None
                self.cond.wait(left)

    def put_image(self, kind, data):
        with self.cond:
            if kind == 'frame':
                self.frame, self.frame_at, self.frame_seq = data, time.time(), self.frame_seq + 1
            else:
                self.photo, self.photo_seq = data, self.photo_seq + 1
            self.cond.notify_all()

    def set_live(self, on, by):
        with self.cond:
            self.live, self.live_by = bool(on), by
            self.cond.notify_all()

    def set_test(self, value):
        with self.cond:
            self.test = value if value in TEST_STATES else ''

    def command(self, name):
        with self.cond:
            self.cmd, self.cmd_seq = name, self.cmd_seq + 1
            self.cond.notify_all()

    def set_track(self, body):
        """`body`: {sig: short id of this data, data: what the phone draws}. False when refused."""
        if not isinstance(body, dict) or not isinstance(body.get('sig'), str) or not 0 < len(body['sig']) <= 64:
            return False
        data = json.dumps(body.get('data'), separators=(',', ':')).encode('utf-8')
        if len(data) > TRACK_MAX:
            return False
        with self.cond:
            self.track, self.track_sig, self.track_seq = data, body['sig'], self.track_seq + 1
        return True

    def phone_state(self):
        with self.cond:
            self.seen_at = time.time()
            return {'live': self.live, 'test': self.test, 'track': self.track_seq}


link = Link()


# ---- The phone's side.

class _Server(ThreadingMixIn, TCPServer):
    allow_reuse_address = True
    daemon_threads = True


class PhoneHandler(BaseHTTPRequestHandler):
    # Kept-open connections: about ten uploads a second.
    protocol_version = 'HTTP/1.1'
    timeout = 60

    def setup(self):
        # The TLS handshake runs here, in this connection's own thread, so a stalled
        # phone cannot block new connections.
        self.request.settimeout(10)
        self.request.do_handshake()
        super().setup()

    def handle(self):
        try:
            super().handle()
        except (ssl.SSLError, ConnectionResetError, BrokenPipeError, socket.timeout):
            pass

    def log_message(self, *args):
        pass

    def _query(self):
        return parse_qs(urlparse(self.path).query)

    def _send(self, status, body=b'', kind='application/json; charset=utf-8', close=False):
        if isinstance(body, (dict, list)):
            body = json.dumps(body).encode('utf-8')
        try:
            self.send_response(status)
            self.send_header('Content-Type', kind)
            self.send_header('Content-Length', str(len(body)))
            self.send_header('Cache-Control', 'no-store')
            self.send_header('X-Content-Type-Options', 'nosniff')
            if close:
                self.send_header('Connection', 'close')
                self.close_connection = True
            self.end_headers()
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError, ssl.SSLError):
            self.close_connection = True

    def do_GET(self):
        path, token = urlparse(self.path).path, (self._query().get('t') or [''])[0]
        if path == '/phone':
            if not link.valid(token):
                return self._send(403, ENDED_PAGE, 'text/html; charset=utf-8')
            return self._send(200, PAGE.read_bytes(), 'text/html; charset=utf-8')
        if not link.valid(token):
            return self._send(403, {'error': 'token'})
        if path == '/phone/state':
            return self._send(200, link.phone_state())
        if path == '/phone/track':
            with link.cond:
                return self._send(200, link.track or b'null')
        if path == '/phone/track.js':
            return self._send(200, TRACK_SCRIPT.read_bytes(), 'text/javascript; charset=utf-8')
        self._send(404, {'error': 'not found'})

    def do_POST(self):
        path, query = urlparse(self.path).path, self._query()
        if not link.valid((query.get('t') or [''])[0]):
            return self._send(403, {'error': 'token'}, close=True)
        if path == '/phone/end':
            link.end()
            return self._send(200, {'ok': True}, close=True)
        if path == '/phone/live':
            link.set_live((query.get('on') or ['0'])[0] == '1', (query.get('by') or ['phone'])[0][:12])
            return self._send(200, {'ok': True}, close=True)
        if path == '/phone/cmd':
            name = (query.get('name') or [''])[0]
            if name not in COMMANDS:
                return self._send(400, {'error': 'command'}, close=True)
            link.command(name)
            return self._send(200, {'ok': True}, close=True)
        if path in ('/phone/frame', '/phone/photo'):
            length = int(self.headers.get('Content-Length', 0) or 0)
            limit = FRAME_MAX if path == '/phone/frame' else PHOTO_MAX
            if not 0 < length <= limit or not self.headers.get('Content-Type', '').startswith('image/jpeg'):
                # The body was not read, so this connection cannot be reused.
                return self._send(400, {'error': 'image'}, close=True)
            link.put_image('frame' if path == '/phone/frame' else 'photo', self.rfile.read(length))
            return self._send(200, {'ok': True})
        self._send(404, {'error': 'not found'}, close=True)


# ---- Starting the listener.

def lan_ip():
    """The address other devices on the Wi-Fi reach this computer at (127.0.0.1 if none)."""
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        sock.connect(('10.255.255.255', 1))  # UDP connect sends no packet
        return sock.getsockname()[0]
    except OSError:
        return '127.0.0.1'
    finally:
        sock.close()


def ensure_cert(ip):
    """A self-signed certificate for this address, made once per address with openssl."""
    folder = config.data_dir() / 'certs'
    folder.mkdir(parents=True, exist_ok=True)
    cert, key = folder / f'phone-{ip}.crt', folder / f'phone-{ip}.key'
    if cert.exists() and key.exists():
        return cert, key
    if not shutil.which('openssl'):
        raise OSError('openssl을 찾지 못해 휴대폰 연결용 인증서를 만들 수 없습니다.')
    subprocess.run(['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', str(key), '-out', str(cert),
                    '-days', '397', '-subj', '/CN=CircuitPrompter phone camera',
                    '-addext', f'subjectAltName=IP:{ip}', '-addext', 'extendedKeyUsage=serverAuth'],
                   check=True, capture_output=True)
    os.chmod(key, 0o600)
    return cert, key


def start(main_port):
    """A new token (any earlier phone is cut off) and the phone page URL for the QR code."""
    ip = lan_ip()
    if ip.startswith('127.'):
        raise OSError('Wi-Fi 주소를 찾지 못했습니다. 컴퓨터가 Wi-Fi에 연결되어 있는지 확인해 주세요.')
    with link.cond:
        if link.server and link.ip != ip:
            link.server.shutdown()
            link.server.server_close()
            link.server = None
        if not link.server:
            cert, key = ensure_cert(ip)
            port = main_port + config.PHONE_PORT_OFFSET
            server = _Server(('0.0.0.0', port), PhoneHandler)
            context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
            context.load_cert_chain(str(cert), str(key))
            server.socket = context.wrap_socket(server.socket, server_side=True, do_handshake_on_connect=False)
            threading.Thread(target=server.serve_forever, daemon=True).start()
            link.server, link.ip, link.port = server, ip, port
    token = link.new_token()
    status = link.status()
    return {'ok': True, 'url': f'https://{ip}:{link.port}/phone?t={token}', 'ip': ip, 'port': link.port,
            'frameSeq': status['frameSeq'], 'photoSeq': status['photoSeq']}


def stop():
    with link.cond:
        server, link.server = link.server, None
    link.end()
    if server:
        server.shutdown()
        server.server_close()
