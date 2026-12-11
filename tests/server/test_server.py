"""Server tests: `python3 -m unittest discover tests/server` from the repository root.

Compile tests need arduino-cli with the two cores (skipped otherwise).
"""
import io
import json
import os
import threading
import unittest
import urllib.error
import urllib.request
from unittest import mock

from circuit_prompter import arduino, config, gemini, phone, serial_link
from circuit_prompter.server import Handler, Server

BLINK = 'void setup(){pinMode(13,OUTPUT);}\nvoid loop(){digitalWrite(13,HIGH);delay(500);digitalWrite(13,LOW);delay(500);}\n'


class Running:
    """The app server on a free port for one test class."""

    @classmethod
    def setUpClass(cls):
        cls.server = Server(('127.0.0.1', 0), Handler)
        cls.port = cls.server.server_address[1]
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def request(self, path, body=None, headers=None):
        data = None if body is None else json.dumps(body).encode()
        req = urllib.request.Request(f'http://127.0.0.1:{self.port}{path}', data=data,
                                     headers={'Content-Type': 'application/json', **(headers or {})},
                                     method='GET' if body is None else 'POST')
        try:
            with urllib.request.urlopen(req, timeout=20) as response:
                return response.status, response.read(), response.headers
        except urllib.error.HTTPError as error:
            return error.code, error.read(), error.headers


class GuardAndStatic(Running, unittest.TestCase):
    def test_status(self):
        status, body, _ = self.request('/api/status')
        self.assertEqual(status, 200)
        self.assertTrue(json.loads(body)['ok'])

    def test_foreign_host_and_origin_refused(self):
        self.assertEqual(self.request('/api/status', headers={'Host': 'evil.example'})[0], 403)
        self.assertEqual(self.request('/api/serial/stop', {}, headers={'Origin': 'http://evil.example'})[0], 403)

    def test_only_public_files(self):
        self.assertEqual(self.request('/../circuit_prompter/server.py')[0], 404)
        self.assertEqual(self.request('/js/')[0], 404)

    def test_index_and_etag(self):
        (config.PUBLIC_DIR / 'index.html').exists() or self.skipTest('no index.html yet')
        status, _, headers = self.request('/')
        self.assertEqual(status, 200)
        status, _, _ = self.request('/', headers={'If-None-Match': headers['ETag']})
        self.assertEqual(status, 304)

    def test_unknown_post(self):
        self.assertEqual(self.request('/api/nothing', {})[0], 404)

    def test_bad_requests(self):
        self.assertEqual(self.request('/api/upload', {'code': ' '})[0], 400)
        self.assertEqual(self.request('/api/evidence', {})[0], 400)
        self.assertEqual(self.request('/api/serial/write', {'port': 'x'})[0], 400)


class AI(Running, unittest.TestCase):
    def test_missing_key(self):
        status, body, _ = self.request('/api/ai', {'model': 'gemini-3.8-flash', 'prompt': 'hi'})
        self.assertEqual(status, 400)
        self.assertFalse(json.loads(body)['retry'])

    def test_bad_model_name(self):
        self.assertEqual(self.request('/api/ai', {'apiKey': 'k', 'model': 'a/../b', 'prompt': 'hi'})[0], 400)

    def test_thinking_table(self):
        self.assertEqual(gemini.thinking_config('gemini-2.5-flash'), {'thinkingBudget': 0})
        self.assertEqual(gemini.thinking_config('gemini-3-flash'), {'thinkingLevel': 'minimal'})
        self.assertEqual(gemini.thinking_config('gemini-3.8-flash'), {'thinkingLevel': 'low'})
        self.assertIsNone(gemini.thinking_config('gemini-3.8-pro'))

    def test_key_in_header_not_url(self):
        request, _, _ = gemini.build_request({'apiKey': 'SECRET', 'model': 'gemini-3.8-flash', 'prompt': 'x'}, stream=False)
        self.assertNotIn('SECRET', request.full_url)
        self.assertEqual(request.get_header('X-goog-api-key'), 'SECRET')

    def test_generate_parses_fenced_json(self):
        answer = {'candidates': [{'content': {'parts': [{'text': 'x', 'thought': True}, {'text': '```json\n{"a": 1}\n```'}]}}]}
        with mock.patch.object(gemini, '_open', return_value=io.BytesIO(json.dumps(answer).encode())):
            status, body, _ = self.request('/api/ai', {'apiKey': 'k', 'model': 'gemini-3.8-flash', 'prompt': 'x'})
        self.assertEqual((status, json.loads(body)['result']), (200, {'a': 1}))

    def test_stream_ndjson(self):
        lines = [b'data: ' + json.dumps({'candidates': [{'content': {'parts': [{'text': t}]}}]}).encode() + b'\n' for t in ('안녕', '하세요')]
        with mock.patch.object(gemini, '_open', return_value=io.BytesIO(b''.join(lines))):
            status, body, headers = self.request('/api/ai/stream', {'apiKey': 'k', 'model': 'gemini-3.8-flash', 'prompt': 'x',
                                                                    'responseMode': 'text'})
        events = [json.loads(l) for l in body.decode().splitlines()]
        self.assertEqual(headers['Content-Type'].split(';')[0], 'application/x-ndjson')
        self.assertEqual(events[0], {'status': 'connecting'})
        self.assertEqual(events[-1], {'done': True, 'result': {'message': '안녕하세요'}})

    def test_http_error_is_redacted(self):
        error = urllib.error.HTTPError('u', 400, 'bad', {}, io.BytesIO(b'key SECRET is invalid'))
        with mock.patch.object(gemini, '_open', side_effect=error):
            status, body, _ = self.request('/api/ai', {'apiKey': 'SECRET', 'model': 'gemini-3.8-flash', 'prompt': 'x'})
        data = json.loads(body)
        self.assertEqual(status, 502)
        self.assertNotIn('SECRET', data['detail'])
        self.assertIn('설정', data['error'])


class Phone(Running, unittest.TestCase):
    def test_link_state(self):
        token = phone.link.new_token()
        self.assertTrue(phone.link.valid(token))
        self.assertFalse(phone.link.valid('x' * len(token)))
        phone.link.put_image('frame', b'jpeg')
        self.assertEqual(phone.link.wait_for('frame', 0, 0.1)[1], b'jpeg')
        self.assertIsNone(phone.link.wait_for('photo', 0, 0.05))
        self.assertTrue(phone.link.set_track({'sig': 's1', 'data': {'boxes': []}}))
        self.assertFalse(phone.link.set_track({'sig': '', 'data': 1}))
        status, body, _ = self.request('/api/phone/state')
        self.assertEqual(json.loads(body)['trackSig'], 's1')
        phone.link.end()
        self.assertFalse(phone.link.valid(token))


class FakeSession(serial_link.Session):
    """A session with no port: lines are fed by the test."""

    def __init__(self):
        self.port, self.baud, self.active_port, self.error = 'fake', config.SERIAL_BAUD, 'fake', ''
        self.events, self.cursor, self._buffer = [], 0, ''
        self._cond = threading.Condition()
        self._thread = threading.Thread(target=lambda: None)
        self._stop = threading.Event()

    def alive(self):
        return True


class Serial(unittest.TestCase):
    def test_lines_and_cursor(self):
        s = FakeSession()
        s._add_text('C|led1|1\r\nC|sw1|0\nhalf')
        events, cursor = s.events_after(0)
        self.assertEqual([e['line'] for e in events], ['C|led1|1', 'C|sw1|0'])
        self.assertEqual(cursor, 2)
        s._add_text(' line\n')
        self.assertEqual(s.events_after(2)[0][0]['line'], 'half line')

    def test_long_poll_wakes(self):
        s = FakeSession()
        threading.Timer(0.1, lambda: s._add_text('C|x|1\n')).start()
        events, _ = s.events_after(0, wait=2)
        self.assertEqual(len(events), 1)

    def test_port_twins(self):
        self.assertEqual(serial_link.port_candidates('/dev/cu.usbmodem1'), ['/dev/cu.usbmodem1', '/dev/tty.usbmodem1'])


@unittest.skipUnless(arduino.find_cli(), 'arduino-cli not found')
class Compile(unittest.TestCase):
    def test_boards_compile(self):
        for fqbn in sorted(config.FQBNS):
            with self.subTest(fqbn=fqbn):
                arduino.compile_sketch(BLINK, fqbn)

    def test_compile_error_code(self):
        with self.assertRaises(arduino.ArduinoError) as caught:
            arduino.compile_sketch('void setup(){ nope(); }\nvoid loop(){}', 'arduino:avr:uno')
        self.assertEqual(caught.exception.code, 'compile_error')

    def test_other_boards_refused(self):
        with self.assertRaises(arduino.ArduinoError) as caught:
            arduino.compile_sketch(BLINK, 'esp32:esp32:esp32')
        self.assertEqual(caught.exception.code, 'board_unsupported')


if __name__ == '__main__':
    unittest.main()
