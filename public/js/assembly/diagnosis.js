// The diagnosis (동작 진단): the test sketch goes up (or the board is told to
// go on when it still holds it), its reports are read, and one device at a
// time is judged: outputs first (LEDs by the camera, see led-check.js; buzzer
// and servo by the user's 예 / 아니요), then inputs from the readings.
import {deviceTests, testSketch, outputMask, parseReport, judgeInput, scaleOf, reportIds, ledCycleMs, fqbnOf, spareIds} from '../domain/device-test.mjs';
import {diagnosisPassed} from '../domain/run-code.mjs';
import {followers} from '../domain/pin-mixup.mjs';
import {pendingLeds, ledPhaseOf} from '../domain/led-vision.mjs';
import {boardRun, codeStamp, testStanding, uploadFailure} from '../domain/assembly-state.mjs';
import * as serial from './serial.js';
import {TEST_LABELS, TEST_DONE_TOAST, OUTPUTS_DONE_TOAST, TEST_VIEW_NOTE, RESET_CONFIRM} from './copy.js';

// How long a board asked to go on may take to send its first report (an Uno R3 restarts when its port opens).
export const RESUME_WAIT_MS = 3500;
// After the last device passed, the panel stays up with its results this long.
const DONE_HOLD_MS = 2000;
// An LED whose circuit was out of view this long while it waited fails at once.
const OUT_OF_VIEW_MS = 60000;
// Readings kept per pin.
const KEEP_VALUES = 400;

export function installDiagnosis(v) {
  const {app} = v;
  const vfClass = () => document.getElementById('viewfinder-container')?.classList;

  // Results are kept on the assembly for this plan revision.
  function testRecord() {
    const s = v.state(), a = s?.assembly;
    if (!a) return null;
    if (a.deviceTest?.planId !== s.plan.id || a.deviceTest?.revision !== s.plan.revision) a.deviceTest = {planId: s.plan.id, revision: s.plan.revision, results: {}};
    return a.deviceTest;
  }
  const testMode = () => { const t = v.test; return t?.status === 'running' && t.mode !== 'run' ? 'stop' : testStanding(v.state()); };

  // The dock's 진단 button: stop while running; 진단 초기화 asks first; a new
  // run needs a current photo the camera can follow and a camera to go live
  // with (not for 진단 재시작: only inputs are left, worked at the computer).
  function runTest(by = 'pane') {
    const t = v.test;
    if (t?.status === 'uploading' || v.runActive) return;
    if (t?.status === 'running') { v.stopTest(); v.testNote = ''; return void v.renderTest(); }
    // Every device passed: the button clears the results (at the computer; the phone asks there first).
    if (v.testMode() === 'reset') { if (by !== 'phone') void v.askReset(by); return; }
    if (v.testMode() !== 'restart') {
      const c = vfClass();
      if (c && (c.contains('cp22-shot-shape') || by === 'dock' && c.contains('cp22-shot-stale'))) return;
      if (!v.cameraReady()) return;
    }
    if (v.hwOk()) return void v.startTest();
    v.hwPopup(true);
  }

  // 진단 초기화 asks first; 초기화 (solid red) clears the results, 취소 leaves them.
  async function askReset(by = 'dock') {
    if (v.resetAsking) return;
    v.resetAsking = true;
    try {
      const ok = await v.confirmDialog({anchor: by === 'dock', body: `<p>${RESET_CONFIRM.join('<br>')}</p>`, cancel: '취소', accept: '초기화', danger: true});
      if (ok && v.testMode() === 'reset') v.resetTest(by);
    } finally { v.resetAsking = false; }
  }

  // Of the given devices, those the diagnosis has judged can be judged again
  // (from a box's radial or selection menu). Offered only when a diagnosis
  // could start now: the camera on, no upload, no program running.
  function retestable(ids = []) {
    const s = v.state(), record = s?.plan && v.testRecord(), t = v.test;
    if (!record || v.runActive || t?.status === 'uploading' || !v.cameraReady()) return [];
    if (vfClass()?.contains('cp22-shot-shape')) return [];
    const tests = new Set(deviceTests(s.plan).map(d => d.id));
    return [...new Set(ids)].filter(id => tests.has(id) && record.results?.[id]);
  }
  // Only the chosen devices run (the others stay dark and keep their results).
  // It ends by itself once each of them has a result; stopped before that,
  // they get their earlier results back.
  function retest(ids = [], by = 'ibb') {
    const list = v.retestable(ids);
    if (!list.length) return false;
    // A diagnosis under way is stopped first (the board keeps its sketch: no upload).
    if (v.test?.status === 'running') v.stopTest();
    const record = v.testRecord(), before = Object.fromEntries(list.map(id => [id, record.results[id]]));
    for (const id of list) delete record.results[id];
    v.save();
    v.retestOnly = {ids: list, before};
    v.testNote = '';
    v.renderTest();
    v.runTest(by);
    // Not started after all (no port, the popup asks): nothing has changed yet.
    if (!v.test && !v.hwPop?.isConnected) v.restoreRetest();
    return true;
  }
  function restoreRetest() {
    const r = v.retestOnly;
    if (!r) return;
    v.retestOnly = null;
    const record = v.testRecord();
    if (!record) return;
    let back = 0;
    for (const id of r.ids) if (record.results[id] == null && r.before[id]) { record.results[id] = r.before[id]; back++; }
    if (back) v.save();
  }
  function resetTest() {
    const record = v.testRecord();
    if (!record) return;
    record.results = {};
    v.failPopup(false);
    v.save();
    v.testNote = '';
    v.renderTest();
  }

  // Every device passed (or every device of a retest has a result): the
  // diagnosis ends by itself, says so, and the panel stays a moment.
  function finishIfDone() {
    const t = v.test;
    if (!t || t.mode === 'run' || t.status !== 'running') return false;
    const only = v.retestOnly, record = v.testRecord();
    if (only ? only.ids.some(id => !record?.results?.[id]) : !diagnosisPassed(v.state())) return false;
    // A retest that ends in 작동오류 keeps its failure popup open.
    v.retestOnly = null;
    app.toast(TEST_DONE_TOAST);
    v.stopTest({keepPopup: !!only && only.ids.some(id => record.results[id] === 'fail')});
    clearTimeout(v.doneHold);
    v.holdDiag = true;
    v.doneHold = setTimeout(() => { v.holdDiag = false; v.renderTest(); }, DONE_HOLD_MS);
    v.testNote = '';
    v.renderTest();
    return true;
  }

  async function startTest() {
    const s = v.state(), a = v.assembly(), port = v.selectedPort();
    if (!s?.plan || !a) return;
    if (!port) { v.testNote = 'USB를 연결하고 포트를 골라 주세요.'; v.testHelp = false; return v.renderTest(); }
    { const keep = v.retestOnly; v.retestOnly = null; v.stopTest(); v.retestOnly = keep; }
    v.failPopup(false);
    const record = v.testRecord();
    // The devices that passed stay passed (only 진단 초기화 clears them); the
    // others are judged anew. When the board still holds this circuit's
    // sketch it is only told to go on ('R'): no upload. If no report comes
    // back (the board was given another sketch meanwhile), it goes up after all.
    const only = v.retestOnly;
    if (!only) for (const id of Object.keys(record.results)) if (record.results[id] !== 'pass') delete record.results[id];
    const kept = boardRun(record, s.plan, port), runId = kept || 'run' + Date.now().toString(36), {code, outputs} = testSketch(s.plan, runId), controller = new AbortController(), signal = controller.signal;
    v.test = {runId, code, outputs, values: {}, logs: {}, controller, port, status: kept ? 'running' : 'uploading'};
    v.save();
    v.testNote = '';
    v.testHelp = false;
    v.renderTest();
    const upload = async () => {
      v.test.status = 'uploading';
      v.renderTest();
      delete record.board;
      if (record.runBoard) { delete record.runBoard; v.save(); }
      await serial.upload(code, port, fqbnOf(s.plan), {signal});
      record.board = {runId, port, stamp: codeStamp(code)};
      v.save();
      v.test.status = 'running';
    };
    try {
      let cursor = 0, deadline = 0;
      if (kept) {
        try { cursor = await serial.latestCursor(port, {signal}); await serial.write(port, 'R', {signal}); deadline = Date.now() + (v.resumeWait ?? RESUME_WAIT_MS); }
        catch { if (signal.aborted) return; cursor = 0; await upload(); }
      } else await upload();
      // The camera goes live for the LEDs it still has to judge; with every LED already judged it is left as it is.
      const live = () => { const left = v.ledPending(); if (!left || left.length) v.testLive(true); };
      v.testNote = '';
      live();
      v.renderTest();
      // The test sketch also reports the spare pins (for finding a pin mix-up).
      const ids = [...reportIds(s.plan), ...spareIds(s.plan)];
      while (!signal.aborted) {
        const data = await serial.readOn(port, cursor, {signal});
        if (data.cursor < cursor) cursor = 0; else cursor = data.cursor;
        let got = false;
        for (const e of data.events || []) {
          const r = parseReport(e.line, runId, ids);
          if (!r) continue;
          got = true;
          v.test.lastReportAt = Date.now();
          for (const [id, value] of Object.entries(r.values)) { (v.test.values[id] ||= []).push(+value); v.logLine(id, String(value), e.receivedAt); }
        }
        if (got) v.test.reported = true;
        stepFocus(s.plan, port, signal, outputs);
        if (deadline) {
          if (got) deadline = 0;
          else if (Date.now() > deadline) { deadline = 0; await upload(); cursor = 0; live(); v.renderTest(); continue; }
        }
        v.trimValues();
        v.judgeInputs();
        v.ledWatch(s.plan);
        void v.cameraCheck(s.plan);
        ledDeadline(s.plan);
        v.ledHandoff();
        if (v.finishIfDone()) return;
        v.watchPins(s.plan);
        v.renderTest();
      }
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

  function stopTest({keepPopup = false} = {}) {
    const t = v.test;
    v.restoreRetest();
    if (!t) return;
    if (t.mode === 'run') { const record = v.testRecord(); if (record?.runBoard) { delete record.runBoard; v.save(); } }
    t.controller.abort();
    if (t.status === 'running') void serial.write(t.port, 'S').catch(() => {});
    v.test = null;
    v.testLive(false);
    if (!keepPopup) v.failPopup(false);
  }

  // The live video while the camera panel shows it, else null.
  function liveVideo() {
    const vf = document.getElementById('viewfinder-container'), video = app.camera?.video();
    return vf?.classList.contains('cp22-live') && video?.videoWidth ? video : null;
  }
  // When the test starts on the photo, the camera goes live (the phone's, or
  // the computer's while its switch is on); while it runs a line over the
  // camera asks to keep the whole circuit in view.
  function testLive(on) {
    const vf = document.getElementById('viewfinder-container');
    if (!vf) return;
    let note = vf.querySelector(':scope>.cp22-test-note');
    if (on && !note) {
      note = document.createElement('p');
      note.className = 'cp22-test-note';
      note.setAttribute('role', 'status');
      note.textContent = TEST_VIEW_NOTE;
      vf.append(note);
    }
    if (!on) note?.remove();
    if (on) {
      if (vf.classList.contains('cp22-live') || !vf.classList.contains('cp22-has-shot')) return;
      if (vf.classList.contains('cp22-phone-linked')) void v.side?.liveFromPhoto?.();
      else if (v.cameraReady() && app.camera) void Promise.resolve(app.camera.goLive()).catch(() => {});
      else return;
      v.madeLive = true;
      return;
    }
    v.madeLive = false;
  }

  // The LEDs the camera still has to judge in this diagnosis, null when it drives none.
  function ledPending() {
    const t = v.test, plan = v.state()?.plan;
    if (!t || t.mode === 'run' || !plan || !['uploading', 'running'].includes(t.status)) return null;
    return pendingLeds(deviceTests(plan), t.outputs, v.testRecord()?.results, t.camUnsure);
  }
  const ledPhase = () => ledPhaseOf(v.ledPending());

  // The device being checked now: the outputs first, then the inputs, each in
  // turn, the first without a result (of a retest, only its devices).
  function focusDevice(plan = v.state()?.plan) {
    const t = v.test, record = v.testRecord();
    if (!t || t.mode === 'run' || !plan || !['uploading', 'running'].includes(t.status) || !record) return null;
    const tests = deviceTests(plan).filter(x => x.kind && (!v.retestOnly || v.retestOnly.ids.includes(x.id))), order = [...tests.filter(x => x.role === 'output'), ...tests.filter(x => x.role === 'input')];
    return order.find(x => (x.role === 'input' || t.outputs.includes(x.id)) && !record.results[x.id] && !t.camUnsure?.[x.id]) || null;
  }
  // The focus moving on: from then on its readings count and its LED's time
  // in view is measured; the board drives only the focused output ('M'); once
  // the outputs are done the user is told to work the inputs.
  function stepFocus(plan, port, signal, outputs) {
    const t = v.test, f = v.focusDevice(plan), id = f?.id || '';
    if (!t) return;
    if (t.focusId !== id) {
      const was = t.focusId ? deviceTests(plan).find(x => x.id === t.focusId) : null;
      t.focusId = id;
      t.focusAt = Date.now();
      t.focusViewMs0 = t.view?.ms || 0;
      // Readings count for the focused device from here on: where each list stands now.
      t.focusMark = Object.fromEntries(Object.entries(t.values || {}).map(([k, list]) => [k, list.length]));
      if (was?.role === 'output' && f?.role === 'input' && !t.outputsTold) { t.outputsTold = true; app.toast(OUTPUTS_DONE_TOAST, 6000); }
    }
    if (!outputs.length || !t.reported) return;
    const want = f?.role === 'output' ? [f.id] : [], key = want.join(',');
    if (t.maskKey !== key) { t.maskKey = key; void serial.write(port, outputMask(outputs, want), {signal}).catch(() => { if (t.maskKey === key) t.maskKey = null; }); }
  }

  // Once the camera has judged every LED with the phone as camera, the live
  // view ends (the phone pauses on its photo) and the inputs are worked at the
  // computer. Once per diagnosis; the computer's own camera stays live.
  function ledHandoff() {
    const t = v.test;
    if (!t || t.handoff || t.status !== 'running' || v.ledPhase() !== 'done') return;
    t.handoff = true;
    const vf = document.getElementById('viewfinder-container');
    if (!vf?.classList.contains('cp22-phone-live')) return;
    vf.querySelector(':scope>.cp22-test-note')?.remove();
    v.side?.cancelLive?.();
  }

  // An LED still not judged after two whole rounds of blinking in view (or
  // three minutes in all) fails, after a look for the pin it is really in;
  // out of view for a minute it fails at once. The failure popup asks why.
  function ledDeadline(plan) {
    const t = v.test, record = v.testRecord();
    if (!t || t.mode === 'run' || t.status !== 'running' || !record) return;
    const now = Date.now();
    t.runAt ||= now;
    const f = v.focusDevice(plan);
    if (!f || !(f.kind === 'led' || f.kind === 'rgb')) return;
    // One LED at a time: its own time in view since it became the focus.
    const n = deviceTests(plan).filter(x => (x.kind === 'led' || x.kind === 'rgb') && t.outputs.includes(x.id)).length, inView = (t.view?.ms || 0) - (t.focusViewMs0 || 0), since = now - (t.focusAt || now);
    const away = now - Math.max(t.inViewAt || 0, t.focusAt || now) >= OUT_OF_VIEW_MS;
    if (away) {
      t.visionTries = 3;
      record.results[f.id] = 'fail';
      v.logLine(f.id, '작동오류');
      delete t.cam?.[f.id];
      v.save();
      v.failPopup(true, [f.id]);
      return;
    }
    if (inView < 2 * ledCycleMs(n) + 10000 && since < Math.max(180000, 3 * ledCycleMs(n) + 60000)) return;
    const failed = [f.id];
    // Before an LED is called 실패, look for the pin it is really plugged into.
    if (!(t.pinScanned ||= {})[f.id]) {
      if (!t.pinScanning) { t.pinScanning = true; void v.scanLedPins(plan, failed).catch(() => {}).finally(() => { t.pinScanned[f.id] = true; t.pinScanning = false; }); }
      return;
    }
    t.visionTries = 3;
    for (const id of failed) { record.results[id] = 'fail'; v.logLine(id, '작동오류'); delete t.cam?.[id]; }
    v.save();
    v.failPopup(true, failed);
  }

  // The newest readings per pin; the focus marks move with what is cut off.
  function trimValues() {
    const t = v.test;
    if (!t) return;
    for (const [k, list] of Object.entries(t.values || {})) {
      const cut = list.length - KEEP_VALUES;
      if (cut <= 0) continue;
      list.splice(0, cut);
      if (t.focusMark?.[k]) t.focusMark[k] = Math.max(0, t.focusMark[k] - cut);
      if (t.failFrom?.[k]) t.failFrom[k] = Math.max(0, t.failFrom[k] - cut);
    }
  }
  // The readings of every pin since the focused device became the one.
  function focusValues() {
    const t = v.test;
    if (!t) return {};
    const mark = t.focusMark || {};
    return Object.fromEntries(Object.entries(t.values || {}).map(([k, list]) => [k, list.slice(mark[k] || 0)]));
  }
  // Only the focused input is judged, from its readings since it became the
  // one (and since a 작동오류 mark); an analog pin that only copies its
  // neighbour (nothing on it) does not pass.
  function judgeInputs() {
    const s = v.state(), record = v.testRecord(), t = v.test;
    if (!record || !t) return;
    const dt = v.focusDevice(s.plan);
    if (dt?.role !== 'input' || !dt.kind) return;
    const res = record.results[dt.id];
    if (res === 'pass') return;
    const from = Math.max(t.focusMark?.[dt.id] || 0, res === 'fail' ? t.failFrom?.[dt.id] || 0 : 0);
    const r = judgeInput(dt, (t.values[dt.id] || []).slice(from), s.plan);
    if (r.status !== 'pass') return;
    if (dt.analog && followers(s.plan, v.focusValues(), scaleOf(s.plan)).has(dt.id)) return;
    v.recovered(dt.id);
  }
  function recovered(id) {
    const record = v.testRecord();
    if (!record) return;
    const was = record.results[id];
    record.results[id] = 'pass';
    if (was === 'fail') { v.logLine(id, '정상'); v.test?.explained?.delete(id); v.explained?.delete(id); }
    v.save();
  }
  // The user's answer on a card: 예 passes, 아니요 (or 반응이 없나요?) marks
  // 작동오류, which is not final (an input is judged again from its next
  // readings; an output keeps its 예 button) and asks the AI why.
  function markDevice(id, result) {
    const record = v.testRecord();
    if (!record) return;
    if (result === 'pass' && record.results[id] === 'fail') { v.recovered(id); if (!v.finishIfDone()) v.renderTest(); return; }
    record.results[id] = result;
    v.logLine(id, result === 'pass' ? '작동' : '작동오류');
    v.save();
    if (result === 'fail' && v.test) (v.test.failFrom ||= {})[id] = (v.test.values[id] || []).length;
    if (v.finishIfDone()) return;
    v.renderTest();
    if (result === 'fail') void v.explainFailure(id);
  }
  // A device's monitor keeps its last few lines.
  function logLine(id, text, at = Date.now()) {
    const t = v.test;
    if (!t) return;
    const list = t.logs[id] ||= [];
    list.push({at, text});
    if (list.length > 8) list.splice(0, list.length - 8);
  }

  Object.assign(v, {
    testRecord, testMode, runTest, askReset, retestable, retest, restoreRetest, resetTest, finishIfDone, startTest, stopTest,
    liveVideo, testLive, ledPending, ledPhase, focusDevice, ledHandoff, trimValues, focusValues, judgeInputs, recovered, markDevice, logLine,
  });
  v.TEST_LABELS = TEST_LABELS;
}
