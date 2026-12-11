"""Paths and limits shared by the server modules."""
import os
import sys
from pathlib import Path

APP_ROOT = Path(__file__).resolve().parent.parent
PUBLIC_DIR = APP_ROOT / 'public'
VENDOR_DIR = Path(__file__).resolve().parent / 'vendor'

DEFAULT_PORT = 8085
# The phone listener uses the app port + this offset (8085 -> 9085).
PHONE_PORT_OFFSET = 1000

# Boards the app supports: plan board id -> arduino-cli FQBN.
BOARDS = {
    'uno-r3': 'arduino:avr:uno',
    'uno-r4-wifi': 'arduino:renesas_uno:unor4wifi',
}
FQBNS = frozenset(BOARDS.values())
CORES = ('arduino:avr', 'arduino:renesas_uno')
LIBRARIES = ('Servo',)

SERIAL_BAUD = 9600


def data_dir():
    """Per-user folder for files the app writes (the phone certificate)."""
    if sys.platform == 'darwin':
        base = Path.home() / 'Library' / 'Application Support'
    elif os.name == 'nt':
        base = Path(os.environ.get('APPDATA') or Path.home())
    else:
        base = Path(os.environ.get('XDG_DATA_HOME') or Path.home() / '.local' / 'share')
    folder = base / 'CircuitPrompter'
    folder.mkdir(parents=True, exist_ok=True)
    return folder
