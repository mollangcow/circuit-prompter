// 동작 코드 실행: the circuit's own program goes up with the report part
// added (runSketch). While it runs the cards' graphs and the boxes' values
// show what the board reads and drives, as in the diagnosis, but nothing is
// judged. A sensor with a range (CP_<id>_LO/HI in the code) carries it as two
// lines across its graph; dragging one sends the new range to the board at
// once and writes it into the saved code (the next upload has it too).
// After a reload a board still running this circuit's program is read again.
import {tunables, setTune, runSketch, parseReport, scaleOf, reportIds, fqbnOf} from '../domain/device-test.mjs';
import {codeStamp, uploadFailure} from '../domain/assembly-state.mjs';
import * as serial from './serial.js';
import {RESUME_WAIT_MS} from './diagnosis.js';
import {TUNE_HINT} from './copy.js';

// While waiting for a port after a reload: tries and the pause between them.
const RESUME_TRIES = 75, RESUME_TRY_MS = 800;

export function installRun(v) {
  Object.defineProperty(v, 'runActive', {
    get() { const t = v.test; return t?.mode === 'run' && (t.status === 'uploading' || t.status === 'running'); },
  });

  // 동작 실행 취소: the board gets 'S' and the run is no longer resumed.
  function stopRun() {
    if (!v.runActive) return;
    { const record = v.testRecord(); if (record?.runBoard) { delete record.runBoard; v.save(); } }
    v.stopTest();
    v.testNote = '';
    v.renderTest();
  }

  // The run sketch's reports, read until the run stops. deadline: a resumed
  // run that gives no report by then is not on the board any more.
  async function readRun(plan, runId, signal, cursor, deadline = 0) {
    const ids = reportIds(plan);
    while (!signal.aborted) {
      const data = await serial.readOn(v.test.port, cursor, {signal});
      if (data.cursor < cursor) cursor = 0; else cursor = data.cursor;
      let got = false;
      for (const e of data.events || []) {
        const r = parseReport(e.line, runId, ids);
        if (!r) continue;
        got = true;
        v.test.lastReportAt = Date.now();
        for (const [id, value] of Object.entries(r.values)) { (v.test.values[id] ||= []).push(+value); v.logLine(id, String(value), e.receivedAt); }
      }
      if (got && v.test.status === 'resuming') { v.test.status = 'running'; v.onRunState?.(); }
      if (deadline) {
        if (got) deadline = 0;
        else if (Date.now() > deadline) {
          const record = v.testRecord();
          if (record?.runBoard) { delete record.runBoard; v.save(); }
          v.test.status = 'done';
          v.test = null;
          v.testNote = '';
          v.renderTest();
          v.onRunState?.();
          return;
        }
      }
      v.trimValues();
      v.renderTest();
    }
  }

  // After a reload, when the board on the chosen port still runs this
  // circuit's program (record.runBoard), its readings are read again with no
  // upload. If no report comes within RESUME_WAIT_MS it runs something else.
  async function resumeRun() {
    const s = v.state(), record = s?.plan && v.testRecord(), rb = record?.runBoard, port = v.selectedPort();
    if (v.test || !rb || !port || rb.port !== port || typeof rb.code !== 'string' || rb.stamp !== codeStamp(rb.code)) return false;
    const controller = new AbortController(), signal = controller.signal;
    v.test = {mode: 'run', runId: rb.runId, code: rb.code, outputs: [], values: {}, logs: {}, controller, port, status: 'resuming', resumed: true, tune: tunables(rb.code, s.plan)};
    v.testNote = '';
    v.testHelp = false;
    v.renderTest();
    v.onRunState?.();
    try {
      const cursor = await serial.latestCursor(port, {signal});
      await v.readRun(s.plan, rb.runId, signal, cursor, Date.now() + (v.resumeWait ?? RESUME_WAIT_MS));
    } catch {
      if (signal.aborted) return true;
      if (v.test?.controller === controller) { v.test = null; v.renderTest(); v.onRunState?.(); }
    }
    return true;
  }
  // Waits for the port list (about a minute at most); a port change also tries.
  function tryResumeRun() {
    if (v.test || v.resumeTried) return;
    const rb = v.testRecord?.()?.runBoard;
    if (!rb) return;
    if (!v.selectedPort()) {
      if ((v.resumeWaits = (v.resumeWaits || 0) + 1) > RESUME_TRIES) return;
      clearTimeout(v.resumeTimer);
      v.resumeTimer = setTimeout(() => v.tryResumeRun(), RESUME_TRY_MS);
      return;
    }
    v.resumeTried = true;
    void v.resumeRun();
  }

  async function startRun(code, {onUploaded} = {}) {
    const s = v.state(), port = v.selectedPort();
    if (!s?.plan || !port || typeof code !== 'string') return;
    v.stopTest();
    const runId = 'run' + Date.now().toString(36), controller = new AbortController(), signal = controller.signal;
    v.test = {mode: 'run', runId, code, outputs: [], values: {}, logs: {}, controller, port, status: 'uploading', tune: tunables(code, s.plan)};
    v.testNote = '';
    v.testHelp = false;
    v.renderTest();
    try {
      // The diagnosis sketch is replaced.
      { const record = v.testRecord(); if (record?.board) { delete record.board; v.save(); } }
      await serial.upload(runSketch(code, s.plan, runId), port, fqbnOf(s.plan), {signal});
      v.test.status = 'running';
      // What the board now runs is kept, so a reload can read it again without another upload.
      { const record = v.testRecord(); if (record) { record.runBoard = {runId, port, code, stamp: codeStamp(code)}; v.save(); } }
      v.renderTest();
      onUploaded?.();
      await v.readRun(s.plan, runId, signal, 0);
    } catch (e) {
      if (signal.aborted) return;
      const why = uploadFailure(e);
      v.test.status = 'failed';
      v.testLive(false);
      v.testNote = why.note;
      v.testHelp = why.help;
      v.testRaw = String(e?.message || e);
      v.renderTest();
    }
  }

  // While the code runs, a light sensor's or knob's card carries its range as
  // two lines with handles (최소 312, 최대 780) over the graph.
  function tuneOverlay(row, dt, plan) {
    const t = v.test, k = t?.mode === 'run' && t.status === 'running' ? (t.tune || []).findIndex(x => x.id === dt.id) : -1, visual = row.querySelector('.cp22-test-visual'), svg = visual?.querySelector('.cp22-graph');
    let box = visual?.querySelector(':scope>.cp22-tune');
    if (k < 0 || !svg) { box?.remove(); return; }
    const full = scaleOf(plan), tune = t.tune[k], yOf = x => (38 - Math.max(0, Math.min(1, x / full)) * 36) / 40;
    if (!box) {
      box = document.createElement('div');
      box.className = 'cp22-tune';
      box.innerHTML = ['lo', 'hi'].map(end => `<div class="cp22-tune-line" data-end="${end}"><span class="cp22-tune-handle" role="slider" tabindex="0" data-end="${end}" aria-label="${end === 'lo' ? '최소' : '최대'}" aria-valuemin="0" aria-valuemax="${full}" aria-orientation="vertical"></span></div>`).join('');
      visual.append(box);
      for (const h of box.querySelectorAll('.cp22-tune-handle')) { h.onpointerdown = e => dragTune(e, row, dt, plan); h.onkeydown = e => keyTune(e, row, dt, plan); }
      tuneHint(box);
    }
    // Over the graph itself (not the label column), measured on screen.
    { const vr = visual.getBoundingClientRect(), sr = svg.getBoundingClientRect(); Object.assign(box.style, {left: (sr.left - vr.left) + 'px', top: (sr.top - vr.top) + 'px', width: sr.width + 'px', height: sr.height + 'px'}); }
    if (box.dataset.drag) return;
    for (const end of ['lo', 'hi']) {
      const value = end === 'lo' ? tune.lo : tune.hi, line = box.querySelector(`.cp22-tune-line[data-end="${end}"]`), text = `${end === 'lo' ? '최소' : '최대'} ${Math.round(value)}`;
      line.style.top = (yOf(value) * 100).toFixed(2) + '%';
      const h = line.querySelector('.cp22-tune-handle');
      if (h.textContent !== text) h.textContent = text;
      h.setAttribute('aria-valuenow', Math.round(value));
    }
  }
  // The first time a range shows in a project: a short line on the graph and a
  // pointer dragging a faint copy of the 최대 line up and down. It goes at the
  // first drag or key on a handle, or after 12 s.
  function tuneHint(box) {
    const s = v.state();
    if (!s || s.tuneHintSeen || document.querySelector('.cp22-tune-hint')) return;
    s.tuneHintSeen = true;
    v.save();
    const hint = document.createElement('div');
    hint.className = 'cp22-tune-hint';
    hint.setAttribute('role', 'note');
    hint.innerHTML = `<p>${TUNE_HINT.join('<br>')}</p>`;
    box.append(hint);
    const hand = document.createElement('span');
    hand.className = 'cp22-tune-hint-move';
    hand.setAttribute('aria-hidden', 'true');
    hand.innerHTML = '<i class="cp22-tune-hint-ghost"></i><svg viewBox="0 0 24 24"><path d="M6 3.5l13 7.2-5.6 1.5 3.3 5.9-2.6 1.4-3.3-5.9L6 17.8z" fill="#fff" stroke="#1C2433" stroke-width="1.5" stroke-linejoin="round"/></svg>';
    box.querySelector('.cp22-tune-line[data-end="hi"]')?.append(hand);
    const gone = () => { clearTimeout(v.tuneHintTimer); hint.remove(); hand.remove(); };
    v.tuneHintGone = gone;
    v.tuneHintTimer = setTimeout(gone, 12000);
  }
  function dragTune(e, row, dt, plan) {
    v.tuneHintGone?.();
    const t = v.test, k = (t?.tune || []).findIndex(x => x.id === dt.id), box = row.querySelector('.cp22-tune');
    if (k < 0 || !box) return;
    e.preventDefault();
    const end = e.currentTarget.dataset.end, full = scaleOf(plan), tune = t.tune[k], gap = Math.round(full * .02), h = e.currentTarget;
    h.setPointerCapture?.(e.pointerId);
    box.dataset.drag = end;
    const valueAt = y => { const r = box.getBoundingClientRect(); if (!(r.height > 0)) return null; const f = (y - r.top) / r.height; return Math.round(Math.max(0, Math.min(1, (38 - f * 40) / 36)) * full); };
    const move = ev => {
      let value = valueAt(ev.clientY);
      if (value === null) return;
      if (end === 'lo') value = Math.min(value, tune.hi - gap); else value = Math.max(value, tune.lo + gap);
      tune[end] = value;
      const line = box.querySelector(`.cp22-tune-line[data-end="${end}"]`);
      line.style.top = ((38 - value / full * 36) / 40 * 100).toFixed(2) + '%';
      h.textContent = `${end === 'lo' ? '최소' : '최대'} ${value}`;
    };
    const up = () => {
      h.removeEventListener('pointermove', move);
      h.removeEventListener('pointerup', up);
      h.removeEventListener('pointercancel', up);
      delete box.dataset.drag;
      applyTune(t, k, dt);
    };
    move(e);
    h.addEventListener('pointermove', move);
    h.addEventListener('pointerup', up);
    h.addEventListener('pointercancel', up);
  }
  // The board takes the range at once ('T<k>,<lo>,<hi>.'); the saved code
  // keeps it now; the dock's button turns into 동작 업데이트 (onRunState).
  function applyTune(t, k, dt) {
    const tune = t.tune[k];
    if (v.test !== t) return;
    void serial.write(t.port, `T${k},${tune.lo},${tune.hi}.`).catch(() => {});
    const s = v.state();
    if (s?.runCode?.code) { s.runCode = {...s.runCode, code: setTune(s.runCode.code, dt.id, tune.lo, tune.hi)}; v.save(); }
    t.tuneDirty = true;
    v.onRunState?.();
  }
  // Arrow keys move a handle 1 % of the range (10 % with Shift); applied 400 ms after the last key.
  function keyTune(e, row, dt, plan) {
    const t = v.test, k = (t?.tune || []).findIndex(x => x.id === dt.id);
    if (k < 0 || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    v.tuneHintGone?.();
    const full = scaleOf(plan), tune = t.tune[k], end = e.currentTarget.dataset.end, gap = Math.round(full * .02), step = Math.round(full * (e.shiftKey ? .1 : .01)) * (e.key === 'ArrowUp' ? 1 : -1);
    tune[end] = end === 'lo' ? Math.max(0, Math.min(tune.hi - gap, tune[end] + step)) : Math.min(full, Math.max(tune.lo + gap, tune[end] + step));
    v.tuneOverlay(row, dt, plan);
    clearTimeout(v._tuneKey);
    v._tuneKey = setTimeout(() => applyTune(t, k, dt), 400);
  }

  Object.assign(v, {stopRun, readRun, resumeRun, tryResumeRun, startRun, tuneOverlay});
}
