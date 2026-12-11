"""A development server that answers AI requests with fixed data, for checking the UI without an API key.

    python3 -B tests/ui_fixture_server.py [--port 8096]

It never calls Gemini and refuses uploads. Planning: a request without card answers
gets choice cards; one with answers (they contain '→') gets the circuit in
tests/fixtures/example-circuit.json. Step tips and scans get answers built from the prompt.
"""
import argparse
import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from circuit_prompter import arduino, gemini, server  # noqa: E402

CIRCUIT = json.loads((ROOT / 'tests' / 'fixtures' / 'example-circuit.json').read_text(encoding='utf-8'))


def planning(prompt):
    answered = '→' in prompt
    result = {
        'message': '좋습니다. 버튼과 센서로 LED를 제어하는 회로를 함께 만들겠습니다. 아래에서 부품과 동작을 확인해 주세요.' if answered
        else '버튼과 센서로 LED를 제어하는 회로를 함께 만들겠습니다. 필요한 항목은 아래에서 선택해 주세요.',
        'questions': [],
        'choices': [] if answered else [
            {'question': '사용할 아두이노 보드', 'subtitle': '보드에 적힌 이름을 확인해 주세요.',
             'options': [{'id': 'r3', 'label': 'Uno R3', 'description': '큰 사각형 USB 단자가 있는 보드입니다.'},
                         {'id': 'r4', 'label': 'Uno R4 WiFi', 'description': 'USB-C 단자와 LED 매트릭스가 있습니다.'}]}],
        'readyForApproval': answered,
    }
    if answered:
        result['circuit'] = CIRCUIT
    return result


def step_tips(prompt):
    steps = json.loads(prompt.split('Steps: ', 1)[1])
    return {'steps': [{'id': s['id'], 'messages': ['부품을 파란 점선 줄에 꽂습니다.']} for s in steps]}


def answer(body):
    prompt = str(body.get('prompt', ''))
    if prompt.startswith('You write the step messages'):
        return step_tips(prompt)
    if body.get('frames'):
        return {'box': [100, 100, 900, 900], 'confidence': 0.9} if 'box' in prompt.lower()[:400] else []
    if body.get('responseMode') == 'text':
        return {'message': '회로를 함께 만들겠습니다.'}
    return planning(prompt)


def generate(body):
    time.sleep(1.0)
    return answer(body)


def stream(body):
    result = answer(body)
    raw = result['message'] if body.get('responseMode') == 'text' else json.dumps(result, ensure_ascii=False)

    def events():
        yield {'status': 'connecting'}
        time.sleep(0.6)
        yield {'status': 'generating'}
        for n in range(0, len(raw), 24):
            time.sleep(0.05)
            yield {'delta': raw[n:n + 24]}
        yield {'done': True, 'result': result}
    return events()


def refuse(*_args, **_kwargs):
    raise arduino.ArduinoError('port_busy', '시험용 서버는 보드에 업로드하지 않습니다.')


gemini.generate, gemini.stream = generate, stream
arduino.upload = refuse

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=8096)
    port = parser.parse_args().port
    with server.Server(('127.0.0.1', port), server.Handler) as httpd:
        print(f'UI fixture: http://127.0.0.1:{port}/', flush=True)
        httpd.serve_forever()
