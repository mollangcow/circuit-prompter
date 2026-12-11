"""The app's HTTP server on 127.0.0.1: the page, its files, and the JSON API."""
import gzip
import json
import mimetypes
import os
import socketserver
import subprocess
import time
from http.server import BaseHTTPRequestHandler
from urllib.parse import parse_qs, urlparse

from . import __version__, arduino, config, gemini, phone, serial_link

BODY_MAX = 16_000_000
LOCAL_HOSTS = ('127.0.0.1', 'localhost', '::1')
GZIP_TYPES = ('.html', '.js', '.mjs', '.css', '.json', '.svg', '.txt', '.md')
TYPES = {'.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html',
         '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2'}


class BadRequest(Exception):
    pass


class Server(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True
    request_queue_size = 128


class Handler(BaseHTTPRequestHandler):
    server_version = 'CircuitPrompter/' + __version__

    # ---- Plumbing.

    def log_message(self, fmt, *args):
        if os.environ.get('CIRCUIT_PROMPTER_LOG'):
            super().log_message(fmt, *args)

    def end_headers(self):
        self.send_header('X-Content-Type-Options', 'nosniff')
        super().end_headers()

    def _local(self):
        """Only pages served by this server may call it (blocks DNS rebinding and cross-site requests)."""
        host = self.headers.get('Host') or ''
        if urlparse('//' + host).hostname not in LOCAL_HOSTS:
            return False
        origin = self.headers.get('Origin')
        return not origin or origin in (f'http://{host}', f'https://{host}')

    def _json(self, data, status=200):
        body = json.dumps(data, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(body)

    def _body(self):
        length = int(self.headers.get('Content-Length') or 0)
        if not 0 <= length <= BODY_MAX:
            raise BadRequest('요청이 너무 큽니다.')
        if not length:
            return {}
        data = json.loads(self.rfile.read(length).decode('utf-8'))
        if not isinstance(data, dict):
            raise BadRequest('요청 형식이 올바르지 않습니다.')
        return data

    def _path(self):
        return urlparse(self.path).path

    def _query(self, name, default=''):
        return (parse_qs(urlparse(self.path).query).get(name) or [default])[0]

    # ---- Dispatch.

    def do_GET(self):
        if not self._local():
            return self._json({'error': 'Local origin required'}, 403)
        route = GET_ROUTES.get(self._path())
        if route:
            return self._call(route)
        self._static()

    def do_POST(self):
        if not self._local():
            return self._json({'error': 'Local origin required'}, 403)
        route = POST_ROUTES.get(self._path())
        if not route:
            return self._json({'ok': False, 'error': 'not found'}, 404)
        self._call(route)

    def do_OPTIONS(self):
        self._json({'error': 'Cross-origin access disabled'}, 403)

    def _call(self, route):
        try:
            route(self)
        except (BrokenPipeError, ConnectionResetError):
            pass
        except (BadRequest, ValueError, TypeError, KeyError) as error:
            self._json({'ok': False, 'error': str(error)}, 400)
        except arduino.ArduinoError as error:
            self._json({'ok': False, 'code': error.code, 'error': str(error), 'stdout': error.stdout, 'stderr': error.stderr}, 400)
        except gemini.AIError as error:
            self._json(error.payload(), error.status)

    # ---- Static files: only public/, no directory listing.

    def _static(self):
        path = self._path()
        if path == '/':
            path = '/index.html'
        file = (config.PUBLIC_DIR / path.lstrip('/')).resolve()
        if config.PUBLIC_DIR not in file.parents or not file.is_file():
            return self._json({'error': 'not found'}, 404)
        stat = file.stat()
        etag = f'"{stat.st_mtime_ns:x}-{stat.st_size:x}"'
        zipped = file.suffix in GZIP_TYPES and stat.st_size > 1024 and 'gzip' in (self.headers.get('Accept-Encoding') or '')
        if zipped:
            etag = etag[:-1] + '-gz"'
        if self.headers.get('If-None-Match') == etag:
            self.send_response(304)
            self.send_header('ETag', etag)
            self.end_headers()
            return
        body = _gzip(file, stat) if zipped else file.read_bytes()
        kind = TYPES.get(file.suffix) or mimetypes.guess_type(file.name)[0] or 'application/octet-stream'
        if kind.startswith('text/') or kind in ('application/json', 'image/svg+xml'):
            kind += '; charset=utf-8'
        self.send_response(200)
        self.send_header('Content-Type', kind)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('ETag', etag)
        self.send_header('Vary', 'Accept-Encoding')
        # Revalidate every time, so an edited file shows on the next load.
        self.send_header('Cache-Control', 'no-cache')
        if zipped:
            self.send_header('Content-Encoding', 'gzip')
        self.end_headers()
        self.wfile.write(body)


_gzip_cache = {}


def _gzip(file, stat):
    key = (str(file), stat.st_mtime_ns, stat.st_size)
    if key not in _gzip_cache:
        _gzip_cache[key] = gzip.compress(file.read_bytes(), compresslevel=6, mtime=0)
    return _gzip_cache[key]


# ---- Routes.

def status(h):
    h._json({'ok': True, 'version': __version__, 'serverNow': time.time() * 1000})


def setup(h):
    h._json({'ok': True, **arduino.setup_status()})


def ports(h):
    h._json({'ok': True, 'ports': arduino.list_ports()})


def compile_code(h):
    body = h._body()
    if not str(body.get('code', '')).strip():
        raise BadRequest('코드가 비어 있습니다.')
    h._json({'ok': True, **arduino.compile_sketch(body['code'], str(body.get('fqbn', '')))})


def upload(h):
    body = h._body()
    if not str(body.get('code', '')).strip():
        raise BadRequest('코드가 비어 있습니다.')
    if not body.get('port'):
        raise BadRequest('포트를 선택해 주세요.')
    h._json({'ok': True, **arduino.upload(body['code'], str(body.get('fqbn', '')), str(body['port']))})


def evidence(h):
    """Board lines after `cursor`. `wait` (s, at most 5) holds the answer until a line arrives."""
    body = h._body()
    port = str(body.get('port', ''))
    if not port:
        raise BadRequest('포트를 선택해 주세요.')
    session = serial_link.session_for(port)
    events, cursor = session.events_after(int(body.get('cursor', 0)), float(body.get('wait', 0) or 0))
    h._json({'ok': not session.error, 'error': session.error, 'events': events, 'cursor': cursor,
             'serverNow': time.time() * 1000, 'sessionActive': session.alive()})


def serial_write(h):
    body = h._body()
    port, message = str(body.get('port', '')), str(body.get('message', '')).strip()
    if not port or not message:
        raise BadRequest('포트 또는 메시지가 지정되지 않았습니다.')
    error = serial_link.write(port, message)
    h._json({'ok': not error, 'error': error}, 500 if error else 200)


def serial_stop(h):
    body = h._body()
    h._json({'ok': True, 'stopped': serial_link.stop_sessions(str(body.get('port') or '') or None)})


def ai(h):
    h._json({'ok': True, 'result': gemini.generate(h._body())})


def ai_stream(h):
    events = gemini.stream(h._body())  # validation errors raise before anything is sent
    h.send_response(200)
    h.send_header('Content-Type', 'application/x-ndjson; charset=utf-8')
    h.send_header('Cache-Control', 'no-store')
    h.send_header('Connection', 'close')
    h.end_headers()
    for event in events:
        h.wfile.write((json.dumps(event, ensure_ascii=False) + '\n').encode('utf-8'))
        h.wfile.flush()
    h.close_connection = True


def phone_session(h):
    try:
        h._json(phone.start(h.server.server_address[1]))
    except (OSError, subprocess.CalledProcessError) as error:
        h._json({'ok': False, 'error': f'휴대폰 연결을 준비하지 못했습니다: {error}'}, 500)


def phone_end(h):
    phone.link.end()
    h._json({'ok': True})


def phone_live(h):
    phone.link.set_live(bool(h._body().get('on')), 'computer')
    h._json({'ok': True})


def phone_test(h):
    phone.link.set_test(str(h._body().get('state', '')))
    h._json({'ok': True})


def phone_track(h):
    h._json({'ok': phone.link.set_track(h._body())})


def phone_state(h):
    h._json(phone.link.status())


def phone_image(kind, wait):
    def route(h):
        try:
            after = int(h._query('after', '0'))
        except ValueError:
            after = 0
        got = phone.link.wait_for(kind, after, wait)
        if not got:
            h.send_response(204)
            h.send_header('Cache-Control', 'no-store')
            h.end_headers()
            return
        h.send_response(200)
        h.send_header('Content-Type', 'image/jpeg')
        h.send_header('Content-Length', str(len(got[1])))
        h.send_header('Cache-Control', 'no-store')
        h.send_header('X-Seq', str(got[0]))
        h.end_headers()
        h.wfile.write(got[1])
    return route


GET_ROUTES = {
    '/api/status': status,
    '/api/setup': setup,
    '/api/ports': ports,
    '/api/phone/state': phone_state,
    '/api/phone/frame': phone_image('frame', 1.5),
    '/api/phone/photo': phone_image('photo', 20),
}
POST_ROUTES = {
    '/api/compile': compile_code,
    '/api/upload': upload,
    '/api/evidence': evidence,
    '/api/serial/write': serial_write,
    '/api/serial/stop': serial_stop,
    '/api/ai': ai,
    '/api/ai/stream': ai_stream,
    '/api/phone/session': phone_session,
    '/api/phone/end': phone_end,
    '/api/phone/live': phone_live,
    '/api/phone/test': phone_test,
    '/api/phone/track': phone_track,
}
