// AI requests through the local server, with the key and model from settings.
import {request} from '../domain/api.mjs';
import {streamRequest} from '../domain/stream.mjs';

export function createAi(app) {
  // quiet: a background request; a missing key just fails and the settings stay closed.
  const settings = quiet => {
    if (!quiet) return app.requireKey();
    const cfg = app.settings();
    if (!cfg.apiKey) throw Object.assign(new Error('설정에서 Gemini API 키와 모델명을 입력해 주세요.'), {retry: false});
    return cfg;
  };

  // A JSON answer for `schema`; stream:true streams it (the message part is shown as it comes).
  async function ai(prompt, schema, frames = [], signal, {stream = false, quiet = false, thinking} = {}) {
    const {apiKey, model} = settings(quiet);
    const body = {apiKey, model, prompt, schema, frames, ...(thinking ? {thinking} : {})};
    if (stream) return streamRequest(body, {signal, timeout: 120000});
    // A little longer than the server's own 150 s limit.
    return (await request('/api/ai', body, {signal, timeout: 160000})).result;
  }

  // A plain-text answer streamed into `onText`; resolves to {message}.
  function askText(prompt, onText, {signal} = {}) {
    const {apiKey, model} = settings(false);
    return streamRequest({apiKey, model, responseMode: 'text', prompt}, {signal, onText});
  }

  return {ai, askText};
}
