// Failures in the diagnosis.
// - The LED failure popup: one row per LED the camera could not find
//   blinking. The vision model reads the close-ups, the brightness, the code
//   and the drawing (test-failure.mjs) and offers the likely causes; without an
//   answer the row asks what the LED really did. The diagnosis goes on behind
//   it; it closes when every row is answered, or with the diagnosis.
// - explainFailure (device-failure.mjs): the AI says in the chat, from this
//   device's readings and the others', what to try. Triggered by 반응이
//   없나요? on an input card, 아니요 on a buzzer or servo card, and a
//   non-working cause (or 잘 모르겠음 / 깜빡이지 않음) picked in the LED
//   failure popup. Once per device in one diagnosis. (Known not to have
//   worked well in practice; kept as it was.)
import {deviceTests} from '../domain/device-test.mjs';
import {FAIL_CAUSE_COPY, causeReport, causeSchema, causePrompt, normalizeCauses} from '../domain/test-failure.mjs';
import {failureReport, failurePrompt, failureIntro} from '../domain/device-failure.mjs';
import {displayName} from '../domain/assembly-stages.mjs';
import {devicePins} from '../domain/assembly-state.mjs';
import {partColor} from '../domain/part-colors.mjs';
import {labelColor} from '../domain/diagram-colors.mjs';
import {esc, reducedMotion} from '../ui/dom.js';
import {partArt} from './step-art.js';
import {anchorToDock} from './dock-anchor.js';
import {LED_FAIL_COPY} from './copy.js';

export function installFailure(v) {
  const {app} = v;

  function failPopup(on, ids = []) {
    let pop = v.failPop;
    if (!on) {
      v.failAsk = null;
      v.failAbort?.abort();
      v.failAbort = null;
      if (!pop) return;
      v.failPop = null;
      const done = () => pop.remove();
      if (!pop.isConnected || reducedMotion()) return done();
      pop.inert = true;
      pop.animate([{opacity: 1}, {opacity: 0}], {duration: 160, easing: 'ease-in', fill: 'forwards'}).finished.then(done, done);
      setTimeout(done, 300);
      return;
    }
    const plan = v.state()?.plan, still = reducedMotion();
    if (!plan || !ids.length) return;
    const fresh = ids.filter(id => !v.failAsk?.has(id));
    v.failAsk = new Set([...(v.failAsk || []), ...ids]);
    if (!pop?.isConnected) {
      pop = v.failPop = document.createElement('div');
      pop.className = 'cp22-hw-pop cp22-fail-pop';
      v.failAbort = new AbortController();
      pop.innerHTML = `<div class="cp22-hw-card cp22-fail-card" role="dialog" aria-modal="true" aria-labelledby="cp22-fail-title"><h2 id="cp22-fail-title">${FAIL_CAUSE_COPY.title}</h2><ul class="cp22-fail-list"></ul></div>`;
      pop.addEventListener('click', e => { const b = e.target.closest('[data-fail]'); if (b) v.failChoice(b.dataset.id, b.dataset.fail, b.dataset.label || ''); });
      document.body.append(pop);
      anchorToDock(pop, pop.firstElementChild);
      if (!still) {
        pop.animate([{opacity: 0}, {opacity: 1}], {duration: 200, easing: 'ease-out', fill: 'both'});
        pop.firstElementChild.animate([{opacity: 0, transform: 'translateY(10px) scale(.96)'}, {opacity: 1, transform: 'none'}], {duration: 240, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both'});
      }
    }
    const list = pop.querySelector('.cp22-fail-list');
    for (const dt of deviceTests(plan).filter(d => fresh.includes(d.id))) {
      const c = plan.components.find(x => x.id === dt.id), color = partColor(c, plan.components), id = esc(dt.id);
      const pins = devicePins(plan, dt.id).map(p => `<span class="cp22-test-pin" style="background:${esc(color)};color:${esc(labelColor(color))}">${esc(p)}</span>`).join('');
      list.insertAdjacentHTML('beforeend', `<li data-dev="${id}"><div class="cp22-fail-head"><span class="cp22-test-art">${partArt(dt.type)}</span><div class="cp22-fail-name"><b>${esc(displayName(c))}</b>${pins}</div></div><p class="cp22-fail-why" role="status"><span>${esc(FAIL_CAUSE_COPY.lead(displayName(c)))}</span> <span class="cp22-fail-wait"><i aria-hidden="true"></i>${esc(FAIL_CAUSE_COPY.loading)}</span></p><div class="cp22-fail-causes"></div></li>`);
      void inferCause(dt.id, plan);
    }
    list.querySelector('button')?.focus();
  }

  // Up to three frames: the LED's close-ups driven on and off, and the whole view now.
  async function inferCause(id, plan) {
    const t = v.test, s = v.state(), signal = v.failAbort?.signal, c = plan.components.find(x => x.id === id), name = c ? displayName(c) : id;
    const snaps = t?.snaps?.[id] || {}, frames = [], what = [];
    if (snaps.on) { frames.push(snaps.on.data); what.push('close-up while the sketch drove the LED on (the camera may lag the drive by up to a second)'); }
    if (snaps.off) { frames.push(snaps.off.data); what.push('close-up while the sketch drove the LED off'); }
    {
      const video = v.liveVideo();
      if (video) try {
        const k = Math.min(1, 960 / video.videoWidth), cv = document.createElement('canvas');
        cv.width = Math.round(video.videoWidth * k);
        cv.height = Math.round(video.videoHeight * k);
        cv.getContext('2d').drawImage(video, 0, 0, cv.width, cv.height);
        frames.push(cv.toDataURL('image/jpeg', .82).split(',')[1]);
        what.push('the whole camera view now');
      } catch {}
    }
    const report = causeReport({plan, record: v.testRecord(), test: t, id, name: displayName, pins: pid => devicePins(plan, pid), moves: s?.pinMoves || [], watch: t?.watch?.[id] || [], view: t?.view || {}, verdict: t?.verdicts?.[id] || '', code: t?.code || ''});
    const row = () => v.failPop?.querySelector(`li[data-dev="${CSS.escape(id)}"]`);
    let found = null;
    try { const raw = await v.ai(causePrompt(report, what), causeSchema, frames, signal, {quiet: true}); found = normalizeCauses(raw); }
    catch { if (signal?.aborted) return; }
    const li = row();
    if (!li) return;
    const why = li.querySelector('.cp22-fail-why'), box = li.querySelector('.cp22-fail-causes');
    const btn = (kind, label, extra = '') => `<button class="btn" type="button" data-button-size="m" data-fail="${kind}" data-id="${esc(id)}" data-label="${esc(label)}">${extra}<span>${esc(label)}</span></button>`;
    if (found) {
      why.innerHTML = `${esc(FAIL_CAUSE_COPY.lead(name))} ${esc(found.summary)}<br><span class="cp22-fail-ask">${esc(FAIL_CAUSE_COPY.ask)}</span>`;
      box.innerHTML = found.causes.map((x, i) => btn(x.works ? 'pass' : 'fail', x.label, i === 0 ? `<em class="cp22-fail-likely">${esc(FAIL_CAUSE_COPY.likely)}</em>` : '')).join('') + btn('unsure', FAIL_CAUSE_COPY.unsure);
    } else {
      why.innerHTML = `${esc(FAIL_CAUSE_COPY.lead(name))}<br><span class="cp22-fail-ask">${esc(LED_FAIL_COPY.text[1])}</span>`;
      box.innerHTML = btn('fail', LED_FAIL_COPY.fail) + btn('pass', LED_FAIL_COPY.pass);
    }
    box.classList.add('is-in');
    if (!li.parentElement.querySelector('button:focus')) box.querySelector('button')?.focus();
  }

  // A cause that works (or 깜빡임) makes the LED 정상; any other answer asks
  // the AI how to fix it, starting from the cause picked.
  function failChoice(id, choice, label = '') {
    if (!v.failAsk?.has(id)) return;
    v.failAsk.delete(id);
    if (choice === 'pass') v.recovered(id);
    else void v.explainFailure(id, choice === 'fail' && label !== LED_FAIL_COPY.fail ? label : '');
    v.failPop?.querySelector(`li[data-dev="${CSS.escape(id)}"]`)?.remove();
    if (!v.failAsk.size) v.failPopup(false);
    if (!v.finishIfDone()) v.renderTest();
  }

  async function explainFailure(id, cause = '') {
    const s = v.state(), plan = s?.plan, t = v.test;
    if (!plan || !v.askText) return;
    const asked = (t || v).explained ||= new Set();
    if (asked.has(id)) return;
    asked.add(id);
    const c = plan.components.find(x => x.id === id), report = failureReport({plan, record: v.testRecord(), test: t, id, name: displayName, pins: pid => devicePins(plan, pid)});
    // What is being looked into, then the answer streaming in under it.
    app.chat?.say?.('assistant', failureIntro(c ? displayName(c) : id));
    const reply = app.chat?.beginReply?.();
    let streamed = '';
    // A cause the user picked in the failure popup: the answer is about fixing that.
    const ask = failurePrompt(report) + (cause ? `\nThe user checked the circuit and found this cause: "${cause}". Start from it: say in one sentence that this explains the fault, then give the steps to fix it.` : '');
    try {
      const out = await v.askText(ask, text => { streamed = text; reply?.update(text); });
      const text = String(out?.message || streamed || '').trim();
      if (!text) throw Error('답변이 비어 있습니다. 다시 요청해 주세요.');
      if (reply) reply.finish(text); else app.chat?.say?.('assistant', text);
    } catch (e) {
      // Never a silent end: what went wrong stays in the chat where the answer was to come.
      const why = e?.name === 'AbortError' ? '답변 생성이 중단됐습니다. 다시 보내 주세요.' : String(e?.message || e);
      if (reply) reply.finish(streamed || why); else app.chat?.say?.('assistant', streamed || why);
      asked.delete(id);
    }
  }

  Object.assign(v, {failPopup, failChoice, explainFailure});
}
