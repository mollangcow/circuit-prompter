// Pin mix-up during the diagnosis (pin-mixup.mjs): an input silent on its own
// pin while another pin does what it would (or an LED lit by a spare pin,
// led-check.js scanLedPins) is asked about once. With the device's box on the
// camera, the box's tooltip asks whether to change the diagram and code to the
// pin it is plugged into (예: onPinFound; 아니요: onPinDecline says where to
// move the wire). Without the box, a toast asks whether to explain how to move
// it (예: an AI explanation in the chat, watchPrompt).
import {scaleOf} from '../domain/device-test.mjs';
import {inputMixups} from '../domain/pin-mixup.mjs';
import {watchText, watchPrompt} from '../domain/io-watch.mjs';
import {failureReport, failureIntro} from '../domain/device-failure.mjs';
import {displayName} from '../domain/assembly-stages.mjs';
import {devicePins} from '../domain/assembly-state.mjs';
import {reducedMotion} from '../ui/dom.js';

// The same pin has to be found this long (three checks) before it is asked.
const PIN_HOLD_MS = 1500;

export function installPinWatch(v) {
  const {app} = v;

  // Twice a second, for the focused input.
  function watchPins(plan) {
    const t = v.test;
    if (!t || t.mode === 'run' || t.status !== 'running') return;
    const now = Date.now();
    if (now - (t.pinAt || 0) < 500) return;
    t.pinAt = now;
    const f = v.focusDevice(plan);
    if (f?.role !== 'input') return;
    const results = v.testRecord()?.results || {}, done = Object.keys(results).filter(id => results[id] === 'pass');
    const found = inputMixups({plan, values: v.focusValues(), scale: scaleOf(plan), focusId: f.id, done}), seen = t.pinSeen ||= {};
    for (const id of Object.keys(seen)) if (!found.some(m => m.id === id)) delete seen[id];
    for (const m of found) {
      if (v.test !== t) break;
      const was = seen[m.id];
      if (!was || was.found !== m.found) { seen[m.id] = {found: m.found, since: now}; continue; }
      if (now - was.since < PIN_HOLD_MS) continue;
      v.tellPin(plan, {...m, how: 'input'});
    }
  }

  function tellPin(plan, m) {
    const t = v.test;
    if (!t) return;
    const asked = t.ioAsked ||= new Set(), key = 'pin:' + m.id;
    if (asked.has(key)) return;
    asked.add(key);
    const name = id => { const c = plan.components.find(x => x.id === id); return c ? displayName(c) : id; };
    (t.pinMixups ||= {})[m.id] = {expected: m.expected, found: m.found, how: m.how};
    const f = {kind: 'pin', id: m.id, expected: m.expected, found: m.found};
    const report = {mode: 'test', finding: {kind: 'pin', device: name(m.id), expected: m.expected, found: m.found, how: m.how},
      ...failureReport({plan, record: v.testRecord(), test: t, id: m.id, name: displayName, pins: pid => devicePins(plan, pid)})};
    if (v.onPinFound && v.focusDevice(plan)?.id === m.id && document.querySelector(`#bbox-overlay>.bounding-box[data-part="${CSS.escape(m.id)}"]`)) {
      t.pinAsk = {id: m.id, expected: m.expected, found: m.found, how: m.how};
      v.renderSot();
      return;
    }
    watchToast({text: watchText(f, name), key, finding: {...f, name: name(m.id)}, report, code: ''});
  }

  // The tooltip's 예 / 아니요.
  function answerPin(yes) {
    const t = v.test, a = t?.pinAsk;
    if (!a) return;
    t.pinAsk = null;
    if (yes) { if (!v.onPinFound?.(a)) v.renderSot(); }
    else { v.onPinDecline?.(a); v.renderSot(); }
  }

  // The toast: 예 (the AI explains in the chat) and 닫기; it stays until one is pressed.
  function watchToast({text, key, finding, report, code}) {
    let box = document.querySelector('.cp22-watch-toasts');
    if (!box) {
      box = document.createElement('div');
      box.className = 'cp22-watch-toasts';
      box.setAttribute('role', 'region');
      box.setAttribute('aria-label', '감지 알림');
      document.body.append(box);
    }
    if (box.querySelector(`[data-key="${CSS.escape(key)}"]`)) return;
    const el = document.createElement('div');
    el.className = 'cp22-watch-toast';
    el.dataset.key = key;
    el.setAttribute('role', 'alert');
    el.innerHTML = `<span class="app-toast-icon" aria-hidden="true">!</span><span class="cp22-watch-text"></span><button class="btn" type="button" data-button-size="s" data-watch="yes">예</button><button class="app-toast-close" type="button" data-watch="close" aria-label="닫기"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button>`;
    el.querySelector('.cp22-watch-text').textContent = text;
    const still = reducedMotion();
    const gone = () => {
      if (still || !el.isConnected) { el.remove(); return; }
      el.inert = true;
      el.animate([{opacity: 1, transform: 'none'}, {opacity: 0, transform: 'translateY(-12px)'}], {duration: 180, easing: 'ease-in', fill: 'forwards'}).finished.then(() => el.remove(), () => el.remove());
    };
    el.addEventListener('click', e => {
      const act = e.target.closest('[data-watch]')?.dataset.watch;
      if (!act) return;
      gone();
      if (act === 'yes') void explainWatch(finding, report, code);
    });
    box.append(el);
    if (!still) el.animate([{opacity: 0, transform: 'translateY(-16px)'}, {opacity: 1, transform: 'none'}], {duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)'});
  }

  async function explainWatch(finding, report, code) {
    if (!v.askText) return;
    app.chat?.say?.('assistant', failureIntro(finding.name));
    const reply = app.chat?.beginReply?.();
    let streamed = '';
    try {
      const out = await v.askText(watchPrompt({finding, report, code}), text => { streamed = text; reply?.update(text); });
      const text = String(out?.message || streamed || '').trim();
      if (!text) throw Error('답변이 비어 있습니다. 다시 요청해 주세요.');
      if (reply) reply.finish(text); else app.chat?.say?.('assistant', text);
    } catch (e) {
      const why = e?.name === 'AbortError' ? '답변 생성이 중단됐습니다. 다시 보내 주세요.' : String(e?.message || e);
      if (reply) reply.finish(streamed || why); else app.chat?.say?.('assistant', streamed || why);
    }
  }

  Object.assign(v, {watchPins, tellPin, answerPin});
}
