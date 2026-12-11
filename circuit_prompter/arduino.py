"""arduino-cli: finding it, checking the setup, listing boards, compiling and uploading."""
import json
import os
import shutil
import subprocess
import tempfile
import threading

from . import config, serial_link

COMPILE_TIMEOUT = 120
LIST_TIMEOUT = 10
PORT_LOCK_WAIT = 3.0


class ArduinoError(Exception):
    """A failure the page shows. `code` lets the page pick its own wording."""

    def __init__(self, code, message, stdout='', stderr=''):
        super().__init__(message)
        self.code, self.stdout, self.stderr = code, stdout, stderr


def find_cli():
    """The arduino-cli binary: env CIRCUIT_PROMPTER_ARDUINO_CLI, then ./bin, then PATH."""
    name = 'arduino-cli.exe' if os.name == 'nt' else 'arduino-cli'
    for candidate in (os.environ.get('CIRCUIT_PROMPTER_ARDUINO_CLI'), str(config.APP_ROOT / 'bin' / name)):
        if candidate and os.path.isfile(candidate) and os.access(candidate, os.X_OK):
            return candidate
    return shutil.which('arduino-cli')


def _cli():
    cli = find_cli()
    if not cli:
        raise ArduinoError('cli_missing', 'arduino-cli를 찾지 못했습니다. README의 설치 안내를 따라 설치해 주세요.')
    return cli


def _run(args, timeout):
    return subprocess.run([_cli(), *args], capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=timeout)


def setup_status():
    """What the setup has and lacks: {cli, version, cores: {id: bool}, libraries: {name: bool}}."""
    cli = find_cli()
    status = {'cli': bool(cli), 'version': '', 'cores': {c: False for c in config.CORES},
              'libraries': {name: False for name in config.LIBRARIES}}
    if not cli:
        return status
    try:
        version = json.loads(_run(['version', '--format', 'json'], LIST_TIMEOUT).stdout or '{}')
        status['version'] = version.get('VersionString', '')
        cores = json.loads(_run(['core', 'list', '--format', 'json'], LIST_TIMEOUT).stdout or '{}')
        cores = cores.get('platforms', cores) if isinstance(cores, dict) else cores
        installed = {item.get('id') for item in cores or [] if item.get('installed_version', item.get('installed'))}
        status['cores'] = {c: c in installed for c in config.CORES}
        libs = json.loads(_run(['lib', 'list', '--format', 'json'], LIST_TIMEOUT).stdout or '{}')
        libs = libs.get('installed_libraries', libs) if isinstance(libs, dict) else libs
        names = {(item.get('library') or {}).get('name') for item in libs or []}
        status['libraries'] = {name: name in names for name in config.LIBRARIES}
    except (OSError, ValueError, subprocess.TimeoutExpired):
        pass
    return status


def list_ports():
    """Serial ports with the board arduino-cli matched: [{address, label, boardName, fqbn}]."""
    try:
        result = _run(['board', 'list', '--format', 'json'], LIST_TIMEOUT)
    except subprocess.TimeoutExpired:
        raise ArduinoError('timeout', '보드 목록을 읽는 데 시간이 너무 오래 걸립니다.')
    data = json.loads(result.stdout) if result.stdout.strip() else []
    items = data if isinstance(data, list) else data.get('detected_ports', data.get('ports', []))
    ports = []
    for item in items:
        port = item.get('port', item)
        if port.get('protocol', 'serial') != 'serial':
            continue
        boards = item.get('matching_boards') or [{}]
        address = serial_link.normalize_port(port.get('address', ''))
        ports.append({'address': address, 'label': port.get('label', address),
                      'boardName': boards[0].get('name', ''), 'fqbn': boards[0].get('fqbn', '')})
    return ports


def _check_fqbn(fqbn):
    if fqbn not in config.FQBNS:
        raise ArduinoError('board_unsupported', '지원하지 않는 보드입니다. Arduino UNO R3 또는 UNO R4 WiFi를 선택해 주세요.')


def _failure_code(text):
    """A code for arduino-cli's own failure output (the page words it)."""
    low = text.lower()
    if any(s in low for s in ('platform not installed', 'unknown fqbn', 'invalid fqbn')):
        return 'core_missing'
    if any(s in low for s in ('no device found', 'resource busy', "can't open device", 'could not open port',
                              'ser_open', 'access is denied', 'permission denied')):
        return 'port_busy'
    if any(s in low for s in ('not in sync', 'programmer is not responding', 'timed out')):
        return 'no_response'
    return 'compile_error'


_port_locks = {}
_port_locks_guard = threading.Lock()


def _port_lock(port):
    with _port_locks_guard:
        return _port_locks.setdefault(serial_link.normalize_port(port), threading.Lock())


def _sketch(code):
    folder = tempfile.mkdtemp(prefix='circuit_prompter_')
    sketch_dir = os.path.join(folder, 'sketch')
    os.makedirs(sketch_dir)
    with open(os.path.join(sketch_dir, 'sketch.ino'), 'w', encoding='utf-8') as f:
        f.write(code)
    return folder, sketch_dir


def compile_sketch(code, fqbn):
    """Compile only. Returns {stdout, stderr}; raises ArduinoError."""
    _check_fqbn(fqbn)
    folder, sketch_dir = _sketch(code)
    try:
        result = _run(['compile', '-b', fqbn, sketch_dir], COMPILE_TIMEOUT)
    except subprocess.TimeoutExpired:
        raise ArduinoError('timeout', '컴파일 시간이 초과되었습니다.')
    finally:
        shutil.rmtree(folder, ignore_errors=True)
    if result.returncode:
        raise ArduinoError(_failure_code(result.stdout + result.stderr), '코드를 컴파일하지 못했습니다.', result.stdout, result.stderr)
    return {'stdout': result.stdout, 'stderr': result.stderr}


def upload(code, fqbn, port):
    """Compile and upload to the board on `port`. Returns {stdout, stderr}; raises ArduinoError."""
    _check_fqbn(fqbn)
    port = serial_link.normalize_port(port)
    # The telemetry session holds the port: close it first.
    serial_link.stop_sessions(port)
    lock = _port_lock(port)
    if not lock.acquire(timeout=PORT_LOCK_WAIT):
        raise ArduinoError('port_busy', '시리얼 포트가 다른 작업 중입니다. 잠시 후 다시 업로드해 주세요.')
    folder, sketch_dir = _sketch(code)
    try:
        candidates = [p for p in serial_link.port_candidates(port) if os.path.exists(p)] or ([port] if os.name == 'nt' else [])
        if not candidates:
            raise ArduinoError('port_missing', '선택한 포트에 보드가 연결되어 있지 않습니다. 보드를 다시 연결한 뒤 포트를 새로고침해 주세요.')
        result = None
        for candidate in candidates:
            try:
                result = _run(['compile', '--upload', '-b', fqbn, '-p', candidate, sketch_dir], COMPILE_TIMEOUT)
            except subprocess.TimeoutExpired:
                raise ArduinoError('timeout', '업로드 시간이 초과되었습니다. 보드 연결을 확인해 주세요.')
            if result.returncode == 0:
                return {'stdout': result.stdout, 'stderr': result.stderr}
            # macOS lists a board twice (cu.* and tty.*): try the twin only when the device was not found.
            combined = (result.stdout + result.stderr).lower()
            if 'no device found' not in combined and 'uploading error' not in combined:
                break
        raise ArduinoError(_failure_code(result.stdout + result.stderr), '업로드하지 못했습니다.', result.stdout, result.stderr)
    finally:
        lock.release()
        shutil.rmtree(folder, ignore_errors=True)
