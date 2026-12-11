"""Gemini requests on behalf of the page. The key goes in a header, never in a URL.

One request: a text prompt, up to three JPEG frames, an optional JSON schema.
`generate` returns the parsed JSON answer; `stream` yields NDJSON events
({status}, {delta}, then {done, result}) for the page to show as it arrives.
"""
import json
import re
import time
import urllib.error
import urllib.request

API = 'https://generativelanguage.googleapis.com/v1beta/models/'
PROMPT_MAX = 90_000
FRAMES_MAX = 3
FRAME_MAX = 4_000_000
RETRY_STATUS = (429, 500, 502, 503, 504)
RETRY_WAIT = (2.0, 5.0)
STREAM_TIMEOUT = 90
# Code generation can take well over 45 s.
GENERATE_TIMEOUT = 150

MODEL_PATTERN = re.compile(r'[A-Za-z0-9._-]{1,100}')
FRAME_PATTERN = re.compile(r'[A-Za-z0-9+/=]+')
FENCE = re.compile(r'^```(?:json)?\s*|\s*```$')


class AIError(Exception):
    """A failed request: `message` for the page, `retry` whether asking again may help, `detail` for debugging."""

    def __init__(self, message, retry, detail='', status=502):
        super().__init__(message)
        self.retry, self.detail, self.status = retry, detail, status

    def payload(self):
        return {'ok': False, 'error': str(self), 'retry': self.retry, 'detail': self.detail}


def failure_message(status):
    if status == 429:
        return 'AI 사용량이 많아 응답하지 못했습니다. 잠시 후 다시 시도해 주세요.'
    if status in (500, 502, 503, 504):
        return 'AI 서버가 잠시 응답하지 않습니다. 잠시 후 다시 시도해 주세요.'
    if status == 0:
        return 'AI 서버에 연결하지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.'
    if status in (400, 401, 403, 404):
        return 'AI 요청이 거절되었습니다. 설정에서 API 키와 모델명을 확인해 주세요.'
    return 'AI 요청을 처리하지 못했습니다. 다시 시도해 주세요.'


def thinking_config(model):
    """The lowest reasoning each Flash model accepts (faster answers), or None for other models."""
    if re.fullmatch(r'gemini-2\.5-flash(?:-lite)?', model):
        return {'thinkingBudget': 0}
    if model in ('gemini-3-flash-preview', 'gemini-3-flash'):
        return {'thinkingLevel': 'minimal'}
    if re.fullmatch(r'gemini-3\.\d+-flash(?:-preview)?', model):
        # Later Gemini 3 Flash models refuse 'minimal'; 'low' is their lowest.
        return {'thinkingLevel': 'low'}
    return None


def build_request(body, stream):
    """The upstream request for a page request body: {apiKey, model, prompt, frames?, schema?, thinking?, responseMode?}."""
    key = str(body.get('apiKey') or '').strip()
    model = str(body.get('model') or '').strip()
    if not key or not MODEL_PATTERN.fullmatch(model):
        raise AIError('설정에서 Gemini API 키와 모델명을 입력해 주세요.', False, status=400)
    parts = [{'text': str(body.get('prompt', ''))[:PROMPT_MAX]}]
    for frame in (body.get('frames') or [])[:FRAMES_MAX]:
        if not isinstance(frame, str) or len(frame) > FRAME_MAX or not FRAME_PATTERN.fullmatch(frame):
            raise AIError('이미지를 읽지 못했습니다.', False, status=400)
        parts.append({'inline_data': {'mime_type': 'image/jpeg', 'data': frame}})
    text_mode = stream and body.get('responseMode') == 'text'
    config = {'temperature': 0.1}
    # Reduced reasoning for the plain-text chat reply and for requests that ask for it
    # (choice cards and circuit, action code). Visual checks keep the model default.
    if text_mode or body.get('thinking') == 'low':
        thinking = thinking_config(model)
        if thinking:
            config['thinkingConfig'] = thinking
    if text_mode:
        config['maxOutputTokens'] = 2048
    else:
        config['responseMimeType'] = 'application/json'
        if body.get('schema'):
            config['responseJsonSchema'] = body['schema']
    payload = {'contents': [{'role': 'user', 'parts': parts}], 'generationConfig': config}
    url = API + model + (':streamGenerateContent?alt=sse' if stream else ':generateContent')
    request = urllib.request.Request(url, data=json.dumps(payload).encode('utf-8'), method='POST',
                                     headers={'Content-Type': 'application/json', 'x-goog-api-key': key})
    return request, key, text_mode


def _open(request, timeout):
    """urlopen, retried after a busy answer or a failed connection (not after a slow answer)."""
    for wait in (*RETRY_WAIT, None):
        try:
            return urllib.request.urlopen(request, timeout=timeout)
        except urllib.error.HTTPError as error:
            if wait is None or error.code not in RETRY_STATUS:
                raise
            error.close()
        except urllib.error.URLError as error:
            if wait is None or isinstance(error.reason, TimeoutError):
                raise
        time.sleep(wait)


def _text(packet):
    candidates = packet.get('candidates') or [{}]
    return ''.join(p.get('text', '') for p in candidates[0].get('content', {}).get('parts', []) if not p.get('thought'))


def _parse(content):
    return json.loads(FENCE.sub('', content.strip()))


def _as_ai_error(error, key):
    if isinstance(error, urllib.error.HTTPError):
        detail = error.read().decode('utf-8', errors='replace').replace(key, '[redacted]')[:1000]
        return AIError(failure_message(error.code), error.code in RETRY_STATUS, f'Gemini {error.code}: {detail}')
    if isinstance(error, (urllib.error.URLError, TimeoutError, OSError)):
        return AIError(failure_message(0), True, str(error).replace(key, '[redacted]')[:300])
    return AIError('AI 답변을 읽지 못했습니다. 다시 요청해 주세요.', True, str(error).replace(key, '[redacted]')[:300])


def generate(body):
    """The parsed JSON answer; raises AIError."""
    request, key, _ = build_request(body, stream=False)
    try:
        with _open(request, GENERATE_TIMEOUT) as response:
            return _parse(_text(json.load(response)))
    except AIError:
        raise
    except (urllib.error.URLError, TimeoutError, OSError, ValueError, IndexError) as error:
        raise _as_ai_error(error, key)


def stream(body):
    """NDJSON events for a streamed answer. Validation errors raise AIError before the first event."""
    request, key, text_mode = build_request(body, stream=True)

    def events():
        yield {'status': 'connecting'}
        try:
            with _open(request, STREAM_TIMEOUT) as response:
                yield {'status': 'generating'}
                chunks = []
                for line in response:
                    if not line.startswith(b'data:'):
                        continue
                    data = line[5:].strip()
                    if not data or data == b'[DONE]':
                        continue
                    delta = _text(json.loads(data))
                    if delta:
                        chunks.append(delta)
                        yield {'delta': delta}
                content = ''.join(chunks).strip()
                if not content:
                    raise ValueError('모델이 답변을 반환하지 않았습니다.')
                yield {'done': True, 'result': {'message': content} if text_mode else _parse(content)}
        except (urllib.error.URLError, TimeoutError, OSError, ValueError, IndexError) as error:
            yield _as_ai_error(error, key).payload()

    return events()
