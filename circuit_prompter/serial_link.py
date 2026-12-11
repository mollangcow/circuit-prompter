"""Serial sessions: one reader thread per board port, a cursor log of the lines it sends, and writes back.

The board's sketches print one line per report (`C|tag|v1,v2`). The page reads
the lines after its last cursor (`events_after`), optionally waiting for new ones.
"""
import glob
import os
import sys
import threading
import time

from . import config

try:
    import serial  # noqa: F401  (an installed pySerial is used as is)
except ImportError:
    sys.path.insert(0, str(config.VENDOR_DIR))

EVENTS_KEPT = 2000
LINE_MAX = 2048


def normalize_port(port):
    """'/dev/cu.usbmodem1' for 'cu.usbmodem1' and similar (macOS, Linux). Windows COMn passes through."""
    raw = str(port or '').strip()
    if not raw or os.name == 'nt' or os.path.exists(raw):
        return raw
    if raw.startswith(('cu.', 'tty.')):
        return os.path.join('/dev', raw)
    base = os.path.basename(raw)
    if base != raw and os.path.exists(os.path.join('/dev', base)):
        return os.path.join('/dev', base)
    if raw.startswith('/dev/'):
        return raw
    matches = glob.glob(os.path.join('/dev', raw))
    return matches[0] if matches else raw


def port_candidates(port):
    """The port and, on macOS, its cu./tty. twin."""
    primary = normalize_port(port)
    if not primary:
        return []
    out = [primary]
    base = os.path.basename(primary)
    if base.startswith('cu.'):
        out.append(os.path.join('/dev', 'tty.' + base[3:]))
    elif base.startswith('tty.'):
        out.append(os.path.join('/dev', 'cu.' + base[4:]))
    return out


class Session:
    """Keeps one port open and records every line the board sends."""

    def __init__(self, port, baud=config.SERIAL_BAUD):
        self.port = normalize_port(port)
        self.baud = int(baud)
        self.candidates = [p for p in port_candidates(self.port) if os.path.exists(p)] or port_candidates(self.port)
        self.active_port = ''
        self.error = ''
        self.events = []
        self.cursor = 0
        self._buffer = ''
        self._serial = None
        self._cond = threading.Condition()
        self._write_lock = threading.Lock()
        self._stop = threading.Event()
        self._ready = threading.Event()
        self._thread = threading.Thread(target=self._run, daemon=True)
        self._thread.start()

    def _open(self, port):
        import serial
        ser = serial.Serial()
        ser.port, ser.baudrate, ser.timeout, ser.write_timeout = port, self.baud, 0.05, 1
        ser.open()
        # Raising DTR/RTS once (which resets an UNO R3) is more reliable for native USB boards.
        try:
            ser.setDTR(True)
            ser.setRTS(True)
        except Exception:
            pass
        return ser

    def _add_text(self, text):
        self._buffer += text.replace('\r\n', '\n').replace('\r', '\n')
        lines = []
        while '\n' in self._buffer:
            line, self._buffer = self._buffer.split('\n', 1)
            line = line.strip()
            if line:
                lines.append(line)
        if len(self._buffer) > LINE_MAX:
            self._buffer = ''
        if lines:
            with self._cond:
                now = time.time() * 1000
                for line in lines:
                    self.cursor += 1
                    self.events.append({'cursor': self.cursor, 'line': line, 'receivedAt': now})
                del self.events[:-EVENTS_KEPT]
                self._cond.notify_all()

    def _run(self):
        last_error = ''
        for port in self.candidates:
            if self._stop.is_set():
                break
            try:
                self._serial = self._open(port)
            except ImportError:
                self.error = 'pySerial을 불러오지 못했습니다.'
                break
            except Exception as error:
                last_error = str(error)
                time.sleep(0.08)
                continue
            self.active_port = port
            self._ready.set()
            ser = self._serial
            try:
                while not self._stop.is_set():
                    try:
                        chunk = ser.read(ser.in_waiting or 1).decode('utf-8', errors='ignore')
                    except Exception as error:
                        last_error = str(error)
                        time.sleep(0.05)
                        continue
                    if chunk:
                        self._add_text(chunk)
            finally:
                self._close()
            return
        if not self.error:
            self.error = f'시리얼 포트를 열지 못했습니다: {last_error or ", ".join(self.candidates) or self.port}'
        self._ready.set()
        with self._cond:
            self._cond.notify_all()

    def _close(self):
        ser, self._serial = self._serial, None
        try:
            if ser and ser.is_open:
                ser.close()
        except Exception:
            pass

    def alive(self):
        return self._thread.is_alive() and not self._stop.is_set() and not self.error

    def events_after(self, cursor, wait=0.0):
        """Lines after `cursor` (waiting up to `wait` s for one) and the newest cursor."""
        deadline = time.time() + max(0.0, min(float(wait), 5.0))
        with self._cond:
            while True:
                events = [e for e in self.events if e['cursor'] > cursor] if cursor < self.cursor else []
                left = deadline - time.time()
                if events or self.error or left <= 0 or not self.alive():
                    return events, self.cursor
                self._cond.wait(left)

    def write(self, message):
        self._ready.wait(timeout=2.0)
        if self.error:
            return self.error
        with self._write_lock:
            ser = self._serial
            if not ser or not ser.is_open:
                return '시리얼 연결이 열려 있지 않습니다.'
            try:
                ser.write((message + '\n').encode('utf-8'))
                ser.flush()
                return ''
            except Exception as error:
                return str(error)

    def stop(self):
        self._stop.set()
        self._close()
        if self._thread.is_alive() and self._thread is not threading.current_thread():
            self._thread.join(timeout=1.0)


_sessions = {}
_sessions_lock = threading.Lock()


def _matches(session, candidates):
    return session.port in candidates or session.active_port in candidates


def session_for(port, baud=config.SERIAL_BAUD):
    """The live session on this port, started if needed."""
    key = normalize_port(port)
    with _sessions_lock:
        session = _sessions.get(key)
        if session and session.alive() and session.baud == int(baud):
            return session
        if session:
            session.stop()
        session = _sessions[key] = Session(key, baud)
        return session


def stop_sessions(port=None):
    """Close the session on this port (or every session). Returns how many were closed."""
    candidates = set(port_candidates(port)) if port else None
    with _sessions_lock:
        closing = [s for k, s in _sessions.items() if candidates is None or k in candidates or _matches(s, candidates)]
        for key in [k for k, s in _sessions.items() if s in closing]:
            del _sessions[key]
    for session in closing:
        session.stop()
    return len(closing)


def write(port, message, baud=config.SERIAL_BAUD):
    """Send one line to the board: through its open session, or by opening the port once."""
    candidates = set(port_candidates(port))
    with _sessions_lock:
        session = next((s for s in _sessions.values() if _matches(s, candidates)), None)
    if session and session.alive():
        error = session.write(message)
        if not error:
            return ''
    import serial
    last_error = ''
    for candidate in [p for p in port_candidates(port) if os.path.exists(p)] or port_candidates(port):
        ser = None
        try:
            ser = serial.Serial()
            ser.port, ser.baudrate, ser.timeout, ser.write_timeout = candidate, int(baud), 0.1, 1
            ser.open()
            time.sleep(0.05)
            ser.write((message + '\n').encode('utf-8'))
            ser.flush()
            return ''
        except Exception as error:
            last_error = str(error)
        finally:
            try:
                if ser and ser.is_open:
                    ser.close()
            except Exception:
                pass
    return last_error or '시리얼 쓰기에 실패했습니다.'
