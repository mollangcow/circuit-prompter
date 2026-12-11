// The panel under the camera in 프로그래밍: 동작 진단 while a diagnosis runs
// (or its upload failed, and 2 s after it ends), 모니터링 while the circuit's
// code runs, otherwise hidden (the camera grows). One card per input/output
// device, outputs first: picture, name and pins, link state, status chip, the
// question row and a live graph. Also the marks on the camera's part boxes
// (passed, busy, focus, value), the focus tooltip, and the dock's 진단 button.
import {deviceTests, REPORT_MS} from '../domain/device-test.mjs';
import {catalogById} from '../domain/catalog.mjs';
import {displayName, josa} from '../domain/assembly-stages.mjs';
import {partColor} from '../domain/part-colors.mjs';
import {labelColor} from '../domain/diagram-colors.mjs';
import {graphSpec, devicePins} from '../domain/assembly-state.mjs';
import {esc, reducedMotion} from '../ui/dom.js';
import {partArt} from './step-art.js';
import {SYMBOL} from './symbols.js';
import {TEST_LABELS, howOf} from './copy.js';

// The graph keeps the last 6 s.
const GRAPH_N = 6000 / REPORT_MS;
// One lane per colour in the 40-unit graph: [top, bottom] of lane k.
const laneBand = (k, n) => { const h = 36 / n; return [2 + h * k + 1.5, 2 + h * (k + 1) - 1.5]; };
const symbolOf = dt => `<span class="cp22-test-empty">${dt.role === 'input' ? SYMBOL.input : SYMBOL.output}</span>`;

// The middle of a device card: inputs and outputs share one graph, the last
// 6 s with the newest value at the right end; right of it the labels of the
// graph's ends and the value chip, which moves with the line's end.
function testVisual(dt, plan) {
  const g = dt.kind && graphSpec(dt, plan);
  if (!g) return symbolOf(dt);
  if (g.lanes) {
    const n = g.lanes.length, mid = k => { const [a, b] = laneBand(k, n); return (a + b) / 2; };
    const rules = g.lanes.map((_, k) => `<line x1="0" y1="${laneBand(k, n)[1]}" x2="100" y2="${laneBand(k, n)[1]}"/>`).join('');
    return symbolOf(dt) + `<svg class="cp22-graph is-empty cp22-graph-lanes" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">${rules}${g.lanes.map((l, k) => `<polyline class="cp22-graph-lane" data-lane="${k}" points="" style="stroke:${l.color}"/>`).join('')}<polyline class="cp22-graph-line" points="" hidden/></svg><span class="cp22-graph-rail cp22-lane-rail">${g.lanes.map((l, k) => `<i data-lane="${k}" style="top:${mid(k) / 40 * 100}%;--lane:${l.color}">${esc(l.name)}</i>`).join('')}<span class="cp22-test-reading" hidden></span></span>`;
  }
  const n = g.labels.length, rules = g.labels.map((l, k) => { const y = 2 + 36 * k / (n - 1); return `<line x1="0" y1="${y}" x2="100" y2="${y}"/>`; }).join('');
  return symbolOf(dt) + `<svg class="cp22-graph is-empty" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">${rules}<polyline class="cp22-graph-line" points=""/></svg><span class="cp22-graph-rail">${g.labels.map((l, k) => `<i style="top:${(2 + 36 * k / (n - 1)) / 40 * 100}%">${esc(l)}</i>`).join('')}<span class="cp22-test-reading"></span></span>`;
}

export function installTestPanel(v) {
  const {app} = v;

  // The dock's 진단 button: its words and look follow where the diagnosis
  // stands; off until a current photo the camera can follow is there (or the
  // circuit is being tracked live). While the test sketch uploads its label
  // gives way to a progress bar that fills when the upload went through.
  function syncDockTest() {
    const b = document.querySelector('#cp22-dock .cp22-dock-test');
    if (!b) return;
    const t = v.test, run = t?.status === 'running' && t.mode !== 'run', vf = document.getElementById('viewfinder-container');
    const shot = !!vf && (vf.classList.contains('cp22-has-shot') || vf.classList.contains('cp22-tracking')) && !vf.classList.contains('cp22-shot-stale') && !vf.classList.contains('cp22-shot-shape');
    const mode = v.testMode(), reset = mode === 'reset', up = t?.status === 'uploading' && t.mode !== 'run', held = t?.status === 'uploading' || v.runActive;
    if (up !== (b.dataset.up === '1')) {
      clearTimeout(b._upSwap);
      if (up) {
        b.dataset.up = '1';
        b.classList.add('is-uploading');
        b.setAttribute('aria-busy', 'true');
        b.innerHTML = '<span class="cp22-run-bar" role="progressbar" aria-label="진단 코드 업로드"><span class="cp22-run-fill"></span></span>';
        const t0 = t.barStart ??= performance.now();
        b.querySelector('.cp22-run-fill').style.animationDelay = `${-Math.round(performance.now() - t0)}ms`;
      } else {
        delete b.dataset.up;
        const fill = b.querySelector('.cp22-run-fill'), paint = () => { if (b.dataset.up) return; b.classList.remove('is-uploading'); b.removeAttribute('aria-busy'); b.innerHTML = `<span>${TEST_LABELS[v.testMode()]}</span>`; v.syncDockTest(); };
        if (fill && run && !reducedMotion()) { fill.classList.add('is-full'); b._upSwap = setTimeout(paint, 320); } else paint();
      }
    }
    if (b.dataset.up || b._upSwap && b.querySelector('.cp22-run-fill.is-full')) { b.disabled = false; b.classList.add('btn-primary'); b.classList.remove('is-stop', 'is-reset'); delete b.dataset.buttonVariant; return; }
    b.disabled = run ? false : reset || mode === 'restart' ? held : (!shot || !v.cameraReady() || held);
    const label = b.querySelector(':scope>span:not(.cp22-run-bar)'), text = TEST_LABELS[mode];
    if (label && label.textContent !== text) label.textContent = text;
    b.classList.toggle('is-stop', run);
    b.classList.toggle('is-reset', reset);
    b.classList.toggle('btn-primary', !reset);
    // 진단 초기화 in Danger red.
    if (reset) b.dataset.buttonVariant = 'danger'; else delete b.dataset.buttonVariant;
  }

  // Which panel shows under the camera: 'diag', 'monitor' or ''.
  function panelView() {
    const t = v.test;
    if (t) v.holdDiag = false;
    if (!t && v.holdDiag) return 'diag';
    return t && ['uploading', 'running', 'failed'].includes(t.status) ? (t.mode === 'run' ? 'monitor' : 'diag') : '';
  }
  // The panel rises from below as the camera eases to 2:1, and a copy of it
  // goes down as the camera grows back; in the right column it only fades.
  function panelEnter(pane) {
    if (reducedMotion()) return;
    const host = pane.parentElement;
    host?.classList.add('cp22-sliding');
    const a = pane.animate([{transform: 'translateY(calc(100% + 24px))', opacity: 0}, {transform: 'none', opacity: 1}], {duration: 440, easing: 'cubic-bezier(.22,.8,.24,1)'});
    const done = () => host?.classList.remove('cp22-sliding');
    a.finished.then(done, done);
  }
  function panelFade(pane) { if (!reducedMotion()) pane.animate([{opacity: 0}, {opacity: 1}], {duration: 200, easing: 'ease-out'}); }
  function panelLeave(pane) {
    if (reducedMotion()) return;
    const host = pane.parentElement;
    if (!host) return;
    // The copy is data-leaving, not data-view: the camera's 2:1 rule looks for a pane with data-view.
    const g = pane.cloneNode(true);
    for (const el of g.querySelectorAll('[id]')) el.removeAttribute('id');
    g.inert = true;
    g.setAttribute('aria-hidden', 'true');
    g.dataset.leaving = g.dataset.view || '';
    delete g.dataset.view;
    Object.assign(g.style, {position: 'absolute', left: pane.offsetLeft + 'px', top: pane.offsetTop + 'px', width: pane.offsetWidth + 'px', height: pane.offsetHeight + 'px', margin: '0', pointerEvents: 'none'});
    host.append(g);
    host.classList.add('cp22-sliding');
    const a = g.animate([{transform: 'none', opacity: 1}, {transform: 'translateY(calc(100% + 24px))', opacity: 0}], {duration: 360, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards'});
    const done = () => { g.remove(); if (!host.querySelector(':scope>.cp22-test-pane[aria-hidden="true"]')) host.classList.remove('cp22-sliding'); };
    a.finished.then(done, done);
    setTimeout(done, 700);
  }

  // An upload with no dock button to carry its bar: a popup with a spinner
  // (diagnosis sketch) or a progress bar (circuit's code) over the app.
  function uploadPopup(on, bar = false) {
    let pop = v.uploadPop;
    if (on && !pop?.isConnected) {
      pop = v.uploadPop = document.createElement('div');
      pop.className = 'cp22-upload-pop';
      pop.setAttribute('role', 'alertdialog');
      pop.setAttribute('aria-live', 'polite');
      pop.innerHTML = bar ? '<div class="cp22-upload-card is-bar"><div class="cp22-upload-bar" role="progressbar" aria-label="동작 코드 업로드"><i></i></div></div>' : '<div class="cp22-upload-card"><span class="cp22-upload-spin" aria-hidden="true"></span><p>진단 코드를 올리고 있습니다…</p><small>진단 코드가 적용될 때까지 촬영 방향을 유지해 주세요.</small></div>';
      document.body.append(pop);
      if (!reducedMotion()) pop.animate([{opacity: 0}, {opacity: 1}], {duration: 180, easing: 'ease-out'});
    } else if (!on && pop?.isConnected && !pop.dataset.closing) {
      pop.dataset.closing = '1';
      const done = () => pop.remove();
      // The bar fills first when the upload went through.
      const fill = pop.querySelector('.cp22-upload-bar>i'), full = !!fill && v.test?.mode === 'run' && v.test.status === 'running';
      if (full) fill.classList.add('is-full');
      if (reducedMotion()) done(); else pop.animate([{opacity: 1}, {opacity: 0}], {duration: 180, delay: full ? 260 : 0, easing: 'ease-in', fill: 'forwards'}).finished.then(done, done);
      v.uploadPop = null;
    }
  }

  // A note that keeps its line when empty and changes with a short fade.
  function setNote(el, text) {
    if (!el || el.dataset.text === text) return;
    el.dataset.text = text;
    for (const an of el.getAnimations()) an.cancel();
    const reduce = reducedMotion(), show = () => { el.textContent = text; if (text && !reduce) el.animate([{opacity: 0, transform: 'translateY(-3px)'}, {opacity: 1, transform: 'none'}], {duration: 200, easing: 'cubic-bezier(.2,.8,.2,1)'}); };
    if (!el.textContent || reduce) return show();
    el.animate([{opacity: 1}, {opacity: 0}], {duration: 120, easing: 'ease-in', fill: 'forwards'});
    clearTimeout(v.noteTimer);
    v.noteTimer = setTimeout(() => { if (el.dataset.text !== text) return; for (const an of el.getAnimations()) an.cancel(); show(); }, 120);
  }

  // The line's newest end and the value chip move to a new value together:
  // one ease-in-out tween, as long as the gap between reports, sets both.
  function glide(row, line, chip, head, target) {
    cancelAnimationFrame(row._raf);
    const from = row._y ?? target, t0 = performance.now(), still = document.hidden || from === target || reducedMotion();
    const put = y => { row._y = y; line.setAttribute('points', (head ? head + ' ' : '') + `100,${+y.toFixed(2)}`); chip.style.top = (y / 40 * 100).toFixed(2) + '%'; };
    if (still) return put(target);
    const frame = now => { const p = Math.min(1, Math.max(0, (now - t0) / (REPORT_MS * 1.6))), e = p < .5 ? 2 * p * p : 1 - 2 * (1 - p) * (1 - p); put(from + (target - from) * e); if (p < 1) row._raf = requestAnimationFrame(frame); };
    frame(t0);
  }

  // The panel is moved under the camera (after `after`) once.
  function showTests(after) {
    if (!after) return;
    if (!v.root) v.build();
    const pane = v.testPane ||= v.root.querySelector('.cp22-test-pane');
    if (!pane) return;
    if (pane.previousElementSibling !== after) { after.after(pane); pane.classList.add('is-program'); }
    if (!v.portsAsked) { v.portsAsked = true; void app.hardware?.refreshPorts(app.hardware.port() || ''); }
    // After a reload: tried once the port list is known (a port change also tries).
    v.tryResumeRun();
    if (!pane._clicks) {
      pane._clicks = true;
      pane.addEventListener('click', e => { if (!pane.classList.contains('is-program')) return; const act = e.target.closest('[data-act]')?.dataset.act; if (act) v.action(act); });
    }
    // Draw the x-ray ahead, so going back to 조립 starts its cover at once.
    clearTimeout(v.xrayWarm);
    v.xrayWarm = setTimeout(() => v.xray(), 400);
    v.renderTest();
  }

  // The camera's part boxes are redrawn often: the lit one and the readings
  // are put back after every redraw (app.hooks.onBoxesDrawn).
  function markBoxes() {
    const overlay = document.getElementById('bbox-overlay');
    if (!overlay) return;
    const id = v.hotIbb || null;
    for (const el of overlay.querySelectorAll('.bounding-box')) el.classList.toggle('cp22-ibb-hot', !!id && el.dataset.part === id);
    v.renderSot();
  }
  // Pointing at a card lights that device on the board drawing and its camera box.
  function hotDevice(id) {
    v.hotIbb = id || null;
    v.markBoxes();
    const svg = v.root?.querySelector('.cp22-board-pane svg.cp2-board-drawing') || v.root?.querySelector('.cp22-board-pane svg');
    if (!svg || svg.dataset.hot === (id || '')) return;
    // The fade back also eases (is-cooling keeps the transition on for it).
    clearTimeout(v.hotTimer);
    svg.classList.add('is-cooling');
    if (!id) v.hotTimer = setTimeout(() => svg.classList.remove('is-cooling'), 260);
    svg.dataset.hot = id || '';
    for (const el of svg.querySelectorAll('.is-hot')) el.classList.remove('is-hot');
    // A device not on the board yet (a later step) dims nothing.
    const els = id ? [...svg.querySelectorAll(`[data-group="${CSS.escape(id)}"]`)] : [];
    for (const el of els) el.classList.add('is-hot');
    svg.classList.toggle('has-hot', els.length > 0);
  }

  // A device's current value as its graph's chip words it (눌림, 24.7℃, 512, 켜짐).
  function deviceValue(dt) {
    const t = v.test;
    if (t?.status !== 'running' || !dt.kind) return '';
    const g = graphSpec(dt, v.state().plan), value = (t.values[dt.id] || []).filter(Number.isFinite).at(-1);
    return g && value !== undefined ? g.text(value) : '';
  }

  // The camera's part boxes: a box whose part was only found is yellow, it
  // turns green once its diagnosis passed; an LED still observed carries a
  // loading mark. While a device is checked its box blinks, the others fade,
  // and a tooltip by the box says what to do (or asks about a pin mix-up).
  // While the check runs each box shows what its card reads.
  function renderSot() {
    const t = v.test, record = v.testRecord(), plan = v.state()?.plan;
    if (!plan) return;
    const running = t?.status === 'running';
    const focus = t && t.mode !== 'run' ? v.focusDevice(plan) : null, checking = !!focus;
    const busy = new Set((v.ledPending() || []).filter(id => !focus || id === focus.id));
    // The focused device's box: the one tied to it, else the only untied box named like it.
    const focusBox = (() => {
      if (!focus) return null;
      const overlay = document.getElementById('bbox-overlay'), tied = overlay?.querySelector(`:scope>.bounding-box[data-part="${CSS.escape(focus.id)}"]:not(.cp22-box-ghost)`);
      if (tied) return tied;
      const c = plan.components.find(x => x.id === focus.id), names = [c && displayName(c), catalogById[focus.type]?.name].filter(Boolean);
      const loose = [...overlay?.querySelectorAll(':scope>.bounding-box:not([data-part]):not(.cp22-box-ghost)') || []].filter(b => { const n = (b.querySelector('.box-label-text')?.textContent || '').split(' · ')[0].trim(); return names.includes(n); });
      return loose.length === 1 ? loose[0] : null;
    })();
    for (const box of document.querySelectorAll('#bbox-overlay .bounding-box[data-part],#bbox-overlay .bounding-box:not([data-part])')) {
      const id = box.dataset.part || '', pass = !!id && record?.results?.[id] === 'pass', mine = box === focusBox || (!!id && !!focus && id === focus.id);
      box.classList.toggle('cp22-box-pass', pass);
      box.classList.toggle('cp22-box-busy', !!id && busy.has(id));
      box.classList.toggle('cp22-box-focus', checking && mine);
      box.classList.toggle('cp22-box-dim', checking && !mine);
      box.classList.toggle('cp22-box-done', pass && t?.mode !== 'run');
    }
    // The device's card blinks with its box.
    for (const row of document.querySelectorAll('.cp22-test-row[data-dev]')) row.classList.toggle('cp22-row-focus', checking && row.dataset.dev === focus.id);
    // The tooltip lies on top of everything: the page's own layer, placed by
    // the box on screen and following it while it is shown.
    {
      const box = focusBox, how = focus ? howOf(focus) : '';
      let tip = document.getElementById('cp22-focus-tip');
      if (!box || !how) { if (tip) { cancelAnimationFrame(tip._raf); tip.remove(); } }
      else {
        if (!tip) { tip = document.createElement('div'); tip.id = 'cp22-focus-tip'; tip.className = 'cp22-focus-tip'; tip.setAttribute('role', 'status'); document.body.append(tip); }
        tip._box = box;
        const ask = t?.pinAsk?.id === focus.id ? t.pinAsk : null, askKey = ask ? ask.id + ask.found : '';
        if (ask) {
          if (tip.dataset.ask !== askKey) {
            tip.dataset.ask = askKey;
            const name = displayName(plan.components.find(x => x.id === ask.id) || {id: ask.id});
            tip.innerHTML = `<p>회로도에서는 ${esc(ask.expected)}인데 ${esc(josa(name, ['이', '가']))} 지금 ${esc(ask.found)}에 꽂힌 것 같습니다. 지금 꽂힌 위치대로 회로도와 코드를 수정할까요?</p><div class="cp22-tip-actions"><button class="btn" type="button" data-pin-no data-button-size="s">아니요</button><button class="btn btn-primary" type="button" data-pin-yes data-button-size="s">예</button></div>`;
            tip.querySelector('[data-pin-yes]').onclick = () => v.answerPin(true);
            tip.querySelector('[data-pin-no]').onclick = () => v.answerPin(false);
            // The question comes in with a short pop, from its tail's side.
            tip.classList.remove('is-pop');
            void tip.offsetWidth;
            tip.classList.add('is-pop');
          }
          tip.classList.add('is-ask');
          tip.setAttribute('role', 'alertdialog');
        } else {
          if (tip.dataset.ask) { delete tip.dataset.ask; tip.classList.remove('is-ask'); tip.setAttribute('role', 'status'); tip.textContent = ''; }
          if (tip.textContent !== how) tip.textContent = how;
        }
        // Below the box, or above it when the box is low in the picture; kept inside the window.
        const place = () => {
          const b = tip._box;
          if (!tip.isConnected) return;
          const r = b?.isConnected ? b.getBoundingClientRect() : null, frame = document.getElementById('viewfinder-container')?.getBoundingClientRect();
          if (!r || !r.width || !frame?.width) tip.style.visibility = 'hidden';
          else {
            tip.style.visibility = '';
            const below = (r.bottom - frame.top) / frame.height < .72, half = tip.offsetWidth / 2 + 8, cx = r.left + r.width / 2, x = Math.min(Math.max(cx, half), innerWidth - half);
            Object.assign(tip.style, {left: x + 'px', top: (below ? r.bottom : r.top) + 'px'});
            tip.classList.toggle('is-above', !below);
            // The tail points at the box's middle, also when the tip is kept inside the window.
            tip.style.setProperty('--tail-dx', Math.max(-(half - 22), Math.min(half - 22, cx - x)).toFixed(1) + 'px');
          }
          tip._raf = requestAnimationFrame(place);
        };
        if (!tip._raf) place();
      }
    }
    for (const dt of deviceTests(plan)) for (const box of document.querySelectorAll(`#bbox-overlay .bounding-box[data-part="${CSS.escape(dt.id)}"]`)) {
      // While the circuit's code runs, only the value: nothing is judged then.
      const text = running ? v.deviceValue(dt) || (t.mode === 'run' ? '' : record?.results?.[dt.id] === 'pass' ? '작동' : record?.results?.[dt.id] === 'fail' ? '작동오류' : '') : '';
      let tag = box.querySelector(':scope>.cp22-box-value');
      if (!text) { tag?.remove(); continue; }
      if (!tag) { tag = document.createElement('b'); tag.className = 'cp22-box-value'; box.append(tag); }
      if (tag.textContent !== text) tag.textContent = text;
    }
  }

  // The card list is built once per plan and updated in place on every reading.
  function renderTest() {
    const s = v.state(), a = v.assembly(), pane = v.testPane || v.root?.querySelector('.cp22-test-pane');
    if (!pane || !s?.plan) return;
    const t = v.test, record = v.testRecord(), results = record?.results || {}, {stages} = v.steps(), ready = !!a && v.reachedEnd(a, stages);
    v.syncHwPopup();
    v.syncDockTest();
    // The dock's button carries the upload bar; the popup only without it.
    v.uploadPopup(t?.status === 'uploading' && !document.querySelector(t.mode === 'run' ? '#cp22-dock .cp22-dock-run' : '#cp22-dock .cp22-dock-test'), t?.mode === 'run');
    const note = v.testNote || (t || ready ? '' : v.testHint(false));
    v.setNote(pane.querySelector('.cp22-test-note-text'), note);
    const help = pane.querySelector('[data-act="test-help"]'), kind = note === v.testNote ? v.testHelp : '';
    help.hidden = !kind || (kind === 'ai' && !v.onAskFailure);
    help.textContent = kind === 'ai' ? 'AI에게 요청' : '해결 방법';
    const view = v.panelView();
    if ((pane.dataset.view || '') !== view) {
      const was = pane.dataset.view || '', shown = pane.classList.contains('is-program') && !!pane.offsetParent;
      // In the right column (wide window) the panel has its own column: it does not slide.
      const side = () => !!pane.closest('.workspace-section.cp22-side');
      if (shown && was && !view && !side()) panelLeave(pane);
      if (view) pane.dataset.view = view; else delete pane.dataset.view;
      app.emit('test-panel', view);
      const title = view === 'monitor' ? '모니터링' : '동작 진단';
      pane.querySelector('.cp22-test-head>strong').textContent = title;
      pane.setAttribute('aria-label', title);
      if (!was && view && pane.classList.contains('is-program') && pane.offsetParent) side() ? panelFade(pane) : panelEnter(pane);
      if (!!was !== !!view) v.refitCamera();
    }
    const plan = s.plan, running = t?.status === 'running', tests = deviceTests(plan), list = pane.querySelector('.cp22-test-list'), port = v.selectedPort();
    const key = plan.id + ':' + plan.revision + ':' + tests.map(x => x.id).join(',');
    if (list.dataset.key !== key) {
      list.dataset.key = key;
      list.innerHTML = [...tests.filter(x => x.role === 'output'), ...tests.filter(x => x.role !== 'output')].map(dt => {
        const c = plan.components.find(x => x.id === dt.id);
        // Same parts are told apart by their board pin, in the device colour the board drawing uses.
        const color = partColor(c, plan.components), pins = devicePins(plan, dt.id).map(p => `<span class="cp22-test-pin" style="background:${esc(color)};color:${esc(labelColor(color))}">${esc(p)}</span>`).join('');
        return `<li class="cp22-test-row" data-dev="${esc(dt.id)}"><div class="cp22-test-top"><span class="cp22-test-art">${partArt(dt.type)}</span><div class="cp22-test-body"><span class="cp22-test-kind">${dt.role === 'input' ? '입력장치' : '출력장치'}</span><div class="cp22-test-name"><b>${esc(displayName(c))}</b>${pins}</div></div><div class="cp22-test-corner">${dt.kind ? `<span class="cp22-test-link">${dt.role === 'input' ? SYMBOL.receive : SYMBOL.send}<span></span></span>` : ''}<span class="cp22-test-chip"></span></div></div>${dt.kind ? `<div class="cp22-test-state" hidden><span></span><div class="cp22-test-actions"></div></div>` : ''}<div class="cp22-test-visual is-empty">${testVisual(dt, plan)}</div></li>`;
      }).join('');
      list.onclick = e => { const b = e.target.closest('button'); if (b?.dataset.testMark) v.markDevice(b.dataset.id, b.dataset.testMark); };
      list.onpointerover = e => v.hotDevice(e.target.closest('.cp22-test-row')?.dataset.dev || null);
      list.onpointerleave = () => v.hotDevice(null);
    }
    for (const dt of tests) {
      const row = list.querySelector(`[data-dev="${CSS.escape(dt.id)}"]`);
      if (!row) continue;
      const auto = dt.kind === 'led' || dt.kind === 'rgb', res = results[dt.id], status = !dt.kind || (auto && !res && t?.camUnsure?.[dt.id]) ? 'skip' : res || 'waiting', got = (t?.values?.[dt.id] || []).length > 0;
      row.className = `cp22-test-row is-${status}`;
      // During a diagnosis a passed card folds away; it comes back when its result is cleared.
      {
        const gone = status === 'pass' && !!t && t.mode !== 'run';
        if (gone && !row.dataset.gone) {
          row.dataset.gone = '1';
          const hide = () => { if (row.dataset.gone) row.style.display = 'none'; };
          if (reducedMotion() || !row.offsetParent) hide();
          else {
            // In the right column the cards stand one under the other: the
            // passed card folds by its height and the others keep their size.
            const column = getComputedStyle(row.parentElement).flexDirection === 'column';
            row.style.overflow = 'hidden';
            const from = column ? {opacity: 1, transform: 'none', flexBasis: row.offsetHeight + 'px', minHeight: '0px'} : {opacity: 1, transform: 'none', flexBasis: row.offsetWidth + 'px'};
            const to = column ? {opacity: 0, transform: 'scale(.92)', flexBasis: '0px', minHeight: '0px', paddingTop: '0px', paddingBottom: '0px', marginBottom: '-8px'} : {opacity: 0, transform: 'scale(.92)', flexBasis: '0px', paddingLeft: '0px', paddingRight: '0px', marginRight: '-8px'};
            for (const other of row.parentElement.children) if (other !== row && other.offsetParent && column) other.style.flex = `0 0 ${other.offsetHeight}px`;
            const settle = () => { hide(); row.style.overflow = ''; if (column) for (const other of row.parentElement?.children || []) if (other !== row) other.style.flex = ''; };
            row.animate([from, to], {duration: 380, delay: 500, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards'}).finished.then(settle, settle);
          }
        } else if (!gone && row.dataset.gone) { delete row.dataset.gone; row.style.display = ''; row.style.overflow = ''; row.getAnimations().forEach(x => x.cancel()); }
      }
      row.querySelector('.cp22-test-chip').textContent = {pass: '정상', fail: '실패', waiting: '미점검', skip: '확인 필요'}[status];
      // What the link to this device is doing now, at the card's top right.
      const link = row.querySelector('.cp22-test-link'), state = row.querySelector('.cp22-test-state');
      if (link) {
        const input = dt.role === 'input';
        const [text, tone] = t?.status === 'failed' ? ['연결 실패', 'error']
          : running ? (input ? (got ? ['수신 중', 'on'] : ['수신 대기', '']) : got ? ['송신 중', 'on'] : ['송신 대기', ''])
          : !port ? ['보드 미연결', ''] : input ? ['수신 대기', ''] : res ? ['송신 완료', 'done'] : ['송신 대기', ''];
        link.className = 'cp22-test-link' + (tone ? ' is-' + tone : '');
        link.querySelector(':scope>span').textContent = text;
      }
      // The user's answer is asked as a question: an output asks 동작하나요?
      // with 예 / 아니요 while the board drives it (after 아니요 only 예
      // stays); an input offers 반응이 없나요?.
      const id = esc(dt.id), asking = running && dt.kind && res !== 'pass' && dt.role === 'output' && got;
      const actions = auto || !running || !dt.kind || res === 'pass' || (res === 'fail' && !asking) ? ''
        : dt.role === 'output' ? (asking ? `<button class="btn" type="button" data-button-size="s" data-test-mark="pass" data-id="${id}">예</button>${res === 'fail' ? '' : `<button class="btn" type="button" data-button-size="s" data-test-mark="fail" data-id="${id}">아니요</button>`}` : '')
        : `<button class="cp22-test-link" type="button" data-test-mark="fail" data-id="${id}">반응이 없나요?</button>`;
      // An LED is judged by the camera alone: 밝기 확인 중 n/m while it takes the photos.
      const cam = auto && running && !res ? t?.cam?.[dt.id] : null;
      const ask = state && cam ? `밝기 확인 중 ${cam.got}/${cam.need}` : asking && state && !auto ? '동작하나요?' : '';
      if (state) { state.className = 'cp22-test-state' + (ask ? ' is-asking' : ''); state.querySelector(':scope>span').textContent = ask; }
      const box = row.querySelector('.cp22-test-actions');
      if (box && box.dataset.html !== actions) { box.dataset.html = actions; box.innerHTML = actions; }
      if (state) state.hidden = !ask && !actions;
      v.tuneOverlay(row, dt, plan);
      const line = row.querySelector('.cp22-graph-line'), g = line && graphSpec(dt, plan);
      // RGB: one stepped line per colour lane, and the lit colours' labels filled.
      if (g?.lanes && row.querySelector('.cp22-graph-lane')) {
        const values = (t?.values?.[dt.id] || []).filter(Number.isFinite).slice(-GRAPH_N), n = values.length, L = g.lanes.length;
        g.lanes.forEach((_, k) => {
          const [hi, lo] = laneBand(k, L), y = x => +(lo - (g.laneLevel ? g.laneLevel(x, k) : g.laneOn(x, k) ? 1 : 0) * (lo - hi)).toFixed(2), pts = [];
          values.forEach((x, i) => { const px = +(100 - (n - 1 - i) / (GRAPH_N - 1) * 100).toFixed(2); if (i) pts.push(`${px},${y(values[i - 1])}`); pts.push(`${px},${y(x)}`); });
          if (n) pts.push(`100,${y(values[n - 1])}`);
          const pl = row.querySelector(`.cp22-graph-lane[data-lane="${k}"]`), p = pts.join(' ');
          if (pl.getAttribute('points') !== p) pl.setAttribute('points', p);
          const tag = row.querySelector(`.cp22-lane-rail i[data-lane="${k}"]`);
          if (tag) { tag.classList.toggle('is-on', !!n && g.laneOn(values[n - 1], k)); const text = n && g.laneText ? g.laneText(values[n - 1], k) : g.lanes[k].name; if (tag.textContent !== text) tag.textContent = text; }
        });
        row.querySelector('.cp22-test-visual').classList.toggle('is-empty', n < 2);
        line.closest('.cp22-graph').classList.toggle('is-empty', n < 2);
      } else if (g) {
        const values = (t?.values?.[dt.id] || []).filter(Number.isFinite).slice(-GRAPH_N), n = values.length, y = x => 38 - Math.max(0, Math.min(1, g.norm(x))) * 36, pts = [];
        values.slice(0, -1).forEach((x, k) => { const px = +(100 - (n - 1 - k) / (GRAPH_N - 1) * 100).toFixed(2); if (g.step && k) pts.push(`${px},${y(values[k - 1])}`); pts.push(`${px},${+y(x).toFixed(2)}`); });
        if (g.step && n > 1) pts.push(`100,${y(values[n - 2])}`);
        const chip = row.querySelector('.cp22-test-reading'), text = n ? g.text(values[n - 1]) : '';
        if (chip.textContent !== text) chip.textContent = text;
        if (n) glide(row, line, chip, pts.join(' '), y(values[n - 1]));
        else { cancelAnimationFrame(row._raf); row._y = undefined; line.setAttribute('points', ''); }
        // Empty view: until values come, the symbol stands in for the graph.
        row.querySelector('.cp22-test-visual').classList.toggle('is-empty', n < 2);
        line.closest('.cp22-graph').classList.toggle('is-empty', n < 2);
      }
    }
    v.markBoxes();
  }

  Object.assign(v, {syncDockTest, panelView, uploadPopup, setNote, showTests, markBoxes, hotDevice, deviceValue, renderSot, renderTest});
}
