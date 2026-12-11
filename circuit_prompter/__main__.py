"""Start CircuitPrompter: `python3 -m circuit_prompter [--port 8085] [--no-open]`."""
import argparse
import threading
import webbrowser

from . import config, phone, serial_link
from .server import Handler, Server


def main():
    parser = argparse.ArgumentParser(prog='circuit_prompter')
    parser.add_argument('--port', type=int, default=config.DEFAULT_PORT)
    parser.add_argument('--no-open', action='store_true', help='do not open the browser')
    args = parser.parse_args()
    url = f'http://127.0.0.1:{args.port}/'
    with Server(('127.0.0.1', args.port), Handler) as server:
        print(f'CircuitPrompter: {url}  (Ctrl+C로 종료)', flush=True)
        if not args.no_open:
            threading.Timer(0.5, lambda: webbrowser.open(url)).start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            serial_link.stop_sessions()
            phone.stop()


if __name__ == '__main__':
    main()
