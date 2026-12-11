// The assembly view's diagnosis, LED hand-off, close, dock label, hardware
// check and run resume, driven without a DOM: createView with stubbed app,
// fetch and document; the methods that draw are replaced by no-ops.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createView} from '../../public/js/assembly/index.js';
import {TEST_LABELS, TEST_DONE_TOAST, LED_FAIL_COPY, RESET_CONFIRM, CAM_CHECK_LABEL, CAM_BACK_LABEL, RUNNING_LABEL} from '../../public/js/assembly/copy.js';
import {boardRun, codeStamp, testStanding} from '../../public/js/domain/assembly-state.mjs';
import {generateGeneralPlan} from '../../public/js/domain/general-plan.mjs';
import {deviceTests, testSketch, reportIds, spareIds} from '../../public/js/domain/device-test.mjs';

const draft = JSON.parse(fs.readFileSync(new URL('./traffic.fixture.json', import.meta.url)));
const plan = generateGeneralPlan(draft), tests = deviceTests(plan), leds = tests.filter(t => t.kind === 'led').map(t => t.id), button = tests.find(t => t.kind === 'switch').id, ids = reportIds(plan);
// The test sketch also reports the spare pins (for finding a pin mix-up).
const testIds = [...ids, ...spareIds(plan)];
const tagOf = runId => String(runId).replace(/\W/g, '').slice(-4), boardOf = (runId, port = 'p1') => ({runId, port, stamp: codeStamp(testSketch(plan, runId).code)});
const passed = list => Object.fromEntries(list.map(id => [id, 'pass']));
const tick = () => new Promise(r => setTimeout(r, 1));
const stubApp = (extra = {}) => ({on() {}, emit() {}, save() {}, toast() {}, hooks: {}, project: () => null, confirm: async () => true, ...extra});
const noDom = () => { globalThis.document = {getElementById: () => null, querySelector: () => null, querySelectorAll: () => []}; };

// A board on a serial port: `holds` is the run id of the diagnosis sketch on
// it ('' for another sketch). It reports every time it is read; the button is
// pressed on the second report. (The fake fetch answers a moment later, as a
// real request does.)
function bench({results = {}, board, holds = ''} = {}) {
  const record = {planId: plan.id, revision: plan.revision, results: {...results}, ...(board ? {board} : {})}, s = {plan, assembly: {deviceTest: record}};
  const seen = {calls: [], toasts: [], atFirstRead: null};
  let cursor = 40, reads = 0, events = [];
  noDom();
  globalThis.fetch = async (path, init) => {
    await tick();
    const body = JSON.parse(init?.body || '{}');
    seen.calls.push(path + (body.message ? ':' + body.message : ''));
    let data = {ok: true};
    if (path === '/api/upload') { holds = /const char RUN\[\]="(\w+)"/.exec(body.code)[1]; events = []; cursor = 0; }
    if (path === '/api/evidence') {
      if (body.cursor < 1e12) {
        seen.atFirstRead ??= {...record.results};
        if (holds) { reads++; cursor++; events.push({cursor, line: `C|${holds}|${testIds.map(id => id === button ? (reads === 2 ? 0 : 1) : 0).join(',')}`, receivedAt: Date.now()}); }
      }
      data = {ok: true, events: events.filter(e => e.cursor > body.cursor), cursor};
    }
    return {ok: true, json: async () => data};
  };
  const v = createView(stubApp({toast: t => seen.toasts.push(t)}), {state: () => s});
  Object.assign(v, {assembly: () => s.assembly, selectedPort: () => 'p1', renderTest() {}, testLive() {}, ledWatch() {}, cameraCheck() {}, ledHandoff() {}, failPopup() {}, resumeWait: 300});
  return {v, record, seen};
}

test('진단 이어하기: the board is told to go on, nothing is uploaded, passed devices stay, and it ends with a toast', async () => {
  const {v, record, seen} = bench({results: passed(leds), board: boardOf('runabc1'), holds: tagOf('runabc1')});
  await v.startTest();
  assert.ok(!seen.calls.includes('/api/upload'), seen.calls.join(' '));
  assert.equal(seen.calls.filter(c => c === '/api/serial/write:R').length, 1);
  assert.ok(seen.calls.indexOf('/api/serial/write:R') < seen.calls.lastIndexOf('/api/evidence'));
  assert.deepEqual(seen.atFirstRead, passed(leds), 'the LEDs that passed were not cleared');
  assert.deepEqual(record.results, passed([...leds, button]));
  // Every device passed: the diagnosis stops by itself (the board gets S) and says so.
  await tick();
  assert.equal(v.test, null);
  assert.equal(seen.calls.at(-1), '/api/serial/write:S');
  assert.deepEqual(seen.toasts, [TEST_DONE_TOAST]);
  assert.equal(TEST_DONE_TOAST, '진단이 완료되었습니다.');
});
test('a board that no longer answers as the diagnosis sketch gets it uploaded after all, with the passed devices kept', async () => {
  const {v, record, seen} = bench({results: {...passed(leds), [button]: 'fail'}, board: boardOf('runabc1'), holds: ''});
  await v.startTest();
  assert.equal(seen.calls.filter(c => c === '/api/upload').length, 1);
  assert.ok(seen.calls.indexOf('/api/serial/write:R') < seen.calls.indexOf('/api/upload'));
  assert.deepEqual(seen.atFirstRead, passed(leds), '정상 kept, 실패 judged anew');
  assert.deepEqual(record.results, passed([...leds, button]));
  assert.equal(record.board.runId, 'runabc1');
  assert.deepEqual(seen.toasts, [TEST_DONE_TOAST]);
});
test('a first diagnosis uploads the sketch and writes down that the board holds it', async () => {
  const {v, record, seen} = bench({results: passed(leds)});
  await v.startTest();
  assert.equal(seen.calls[0], '/api/upload');
  assert.ok(!seen.calls.includes('/api/serial/write:R'));
  assert.equal(boardRun(record, plan, 'p1'), record.board.runId);
  assert.equal(boardRun(record, plan, 'p2'), '', 'another port');
  assert.equal(boardRun({board: {...record.board, stamp: 'x'}}, plan, 'p1'), '', 'another sketch (the circuit or the app changed)');
  assert.equal(boardRun({}, plan, 'p1'), '');
});
test('the diagnosis button: 진단 실행, 진단 중지, 진단 이어하기, 진단 초기화, 진단 재시작', async () => {
  assert.deepEqual(TEST_LABELS, {run: '진단 실행', stop: '진단 중지', resume: '진단 이어하기', reset: '진단 초기화', restart: '진단 재시작'});
  const s = results => ({plan, assembly: {deviceTest: {planId: plan.id, revision: plan.revision, results}}});
  assert.equal(testStanding(s({})), 'run');
  assert.equal(testStanding(s({[button]: 'fail'})), 'run', 'nothing passed yet');
  assert.equal(testStanding(s(passed([leds[0]]))), 'resume');
  assert.equal(testStanding(s(passed(leds))), 'restart', 'every output passed, an input left');
  assert.equal(testStanding(s(passed([...leds, button]))), 'reset');
  assert.equal(testStanding({plan, assembly: {deviceTest: {planId: plan.id, revision: plan.revision + 1, results: passed(leds)}}}), 'run', 'results of another revision');
  const {v, record} = bench({results: passed([...leds, button])});
  assert.equal(v.testMode(), 'reset');
  v.test = {status: 'running'}; assert.equal(v.testMode(), 'stop');
  v.test = {mode: 'run', status: 'running'}; assert.equal(v.testMode(), 'reset', 'the program running is not the diagnosis');
  v.test = null;
  // 진단 초기화 asks first, at the computer only: 취소 leaves the results, 초기화 clears them.
  assert.deepEqual(RESET_CONFIRM, ['진단 결과를 모두 지웁니다.', '다시 진단을 마칠 때까지 동작 코드를 실행할 수 없습니다.']);
  const asked = [];
  let answer = false;
  v.confirmDialog = async opts => { asked.push(opts); return answer; };
  v.runTest('phone'); await tick();
  assert.equal(asked.length, 0, 'the phone\'s button does not ask');
  assert.deepEqual(record.results, passed([...leds, button]));
  v.runTest('dock'); v.runTest('dock'); await tick();
  assert.equal(asked.length, 1, 'one dialog for two presses');
  assert.deepEqual(asked[0], {anchor: true, body: '<p>진단 결과를 모두 지웁니다.<br>다시 진단을 마칠 때까지 동작 코드를 실행할 수 없습니다.</p>', cancel: '취소', accept: '초기화', danger: true});
  assert.deepEqual(record.results, passed([...leds, button]), '취소');
  answer = true; v.runTest('dock'); await tick();
  assert.deepEqual(record.results, {}, '초기화');
  assert.equal(v.testMode(), 'run');
});
test('LED 진단 실패: 깜빡임 makes the LED 정상, 깜빡이지 않음 keeps 실패 and asks the AI', () => {
  assert.deepEqual(LED_FAIL_COPY, {title: 'LED 진단 실패', text: ['카메라가 LED의 점멸을 확인하지 못했습니다.', '실제 LED 상태를 선택합니다.'], fail: '깜빡이지 않음', pass: '깜빡임'});
  const {v, record} = bench({results: {[leds[0]]: 'fail', [leds[1]]: 'fail', [leds[2]]: 'pass'}}), explained = [];
  v.explainFailure = id => explained.push(id);
  v.test = {status: 'running', values: {}, logs: {}, controller: {abort() {}}, port: 'p1'};
  v.failAsk = new Set([leds[0], leds[1]]);
  v.failChoice(leds[0], 'pass');
  assert.equal(record.results[leds[0]], 'pass');
  assert.deepEqual(explained, []);
  v.failChoice(leds[1], 'fail');
  assert.equal(record.results[leds[1]], 'fail');
  assert.deepEqual(explained, [leds[1]]);
  assert.equal(v.failAsk.size, 0);
  v.failChoice(leds[1], 'pass');
  assert.equal(record.results[leds[1]], 'fail', 'answered once');
  // The last answer can complete the diagnosis.
  const done = bench({results: {...passed([leds[1], leds[2], button]), [leds[0]]: 'fail'}});
  done.v.test = {status: 'running', values: {}, logs: {}, controller: {abort() {}}, port: 'p1'};
  done.v.failAsk = new Set([leds[0]]);
  done.v.failChoice(leds[0], 'pass');
  assert.equal(done.v.test, null);
  assert.deepEqual(done.seen.toasts, [TEST_DONE_TOAST]);
});
test('개별 재진단: only the chosen device runs and the others keep their results', async () => {
  const {v, record, seen} = bench({results: {...passed(leds.slice(1)), [leds[0]]: 'fail'}, board: boardOf('runabc1'), holds: tagOf('runabc1')});
  v.retestOnly = {ids: [button], before: {[button]: 'pass'}};
  await v.startTest();
  const mask = seen.calls.find(c => c.startsWith('/api/serial/write:M'));
  assert.equal(mask, '/api/serial/write:M' + testSketch(plan, 'x').outputs.map(() => '0').join('') + '.', 'every LED stays dark');
  assert.deepEqual(record.results, {...passed(leds.slice(1)), [leds[0]]: 'fail', [button]: 'pass'});
  assert.equal(v.test, null);
  assert.equal(v.retestOnly, null);
});
test('개별 재진단 stopped before its device is judged gives back the earlier result', () => {
  const {v, record} = bench({results: passed(leds)});
  v.retestOnly = {ids: [leds[1]], before: {[leds[1]]: 'pass'}};
  delete record.results[leds[1]];
  v.test = {controller: new AbortController(), status: 'uploading', port: 'p1'};
  v.stopTest();
  assert.deepEqual(record.results, passed(leds));
  assert.equal(v.retestOnly, null);
});
// One device at a time: the board drives only the focused output, the first without a result.
test('a full diagnosis drives only the first output still without a result', async () => {
  const {v, seen} = bench({results: passed([leds[0]]), board: boardOf('runabc1'), holds: tagOf('runabc1')});
  const run = v.startTest();
  await new Promise(r => setTimeout(r, 50));
  v.stopTest();
  await run;
  const outputs = testSketch(plan, 'x').outputs, focus = outputs.find(id => id !== leds[0]);
  assert.equal(seen.calls.find(c => c.startsWith('/api/serial/write:M')), '/api/serial/write:M' + outputs.map(id => id === focus ? '1' : '0').join('') + '.');
});

// While the diagnosis runs the camera observes the LEDs; once every LED is
// judged with the phone as camera, the live view ends once and the inputs are
// worked at the computer.
function handoffView({phone = true} = {}) {
  const record = {results: {}}, seen = {cancels: 0, noteRemoved: 0}, classes = new Set(phone ? ['cp22-phone-live'] : []);
  globalThis.document = {getElementById: id => id === 'viewfinder-container' ? {classList: {contains: c => classes.has(c)}, querySelector: () => ({remove() { seen.noteRemoved++; }})} : null};
  const v = createView(stubApp(), {state: () => ({plan})});
  v.testRecord = () => record;
  v.side = {cancelLive() { seen.cancels++; }};
  v.test = {outputs: testSketch(plan, 'run1').outputs, values: {}, status: 'uploading'};
  return {v, record, seen};
}
test('the LEDs are observed from the start of the diagnosis until each is judged', () => {
  assert.equal(leds.length, 3);
  const {v, record} = handoffView();
  assert.deepEqual(v.ledPending(), leds);
  assert.equal(v.ledPhase(), 'observe');
  v.test.status = 'running';
  record.results[leds[0]] = 'pass';
  record.results[leds[1]] = 'fail';
  assert.deepEqual(v.ledPending(), [leds[2]]);
  assert.equal(v.ledPhase(), 'observe');
  v.test.camUnsure = {[leds[2]]: true};
  assert.deepEqual(v.ledPending(), []);
  assert.equal(v.ledPhase(), 'done');
  v.test.status = 'failed'; assert.equal(v.ledPhase(), '');
  v.test = {mode: 'run', outputs: [], values: {}, status: 'running'}; assert.equal(v.ledPhase(), '');
  v.test = null; assert.equal(v.ledPhase(), '');
});
test('with the phone as camera the live view ends once when every LED is judged', () => {
  const {v, record, seen} = handoffView();
  v.ledHandoff(); assert.equal(seen.cancels, 0, 'not during the upload');
  v.test.status = 'running'; v.ledHandoff(); assert.equal(seen.cancels, 0, 'not while LEDs are left');
  for (const id of leds) record.results[id] = 'pass';
  v.ledHandoff();
  assert.equal(seen.cancels, 1);
  assert.equal(seen.noteRemoved, 1);
  // The user went live again: it is not ended a second time.
  v.ledHandoff(); assert.equal(seen.cancels, 1);
});
test('the computer\'s own camera stays live', () => {
  const {v, record, seen} = handoffView({phone: false});
  v.test.status = 'running';
  for (const id of leds) record.results[id] = 'pass';
  v.ledHandoff();
  assert.equal(seen.cancels, 0);
});

// A running program goes on when the user moves between 조립 and 프로그래밍;
// a diagnosis is stopped by the move.
function openView(t) {
  noDom();
  const seen = {aborted: 0}, root = {hidden: false};
  globalThis.fetch = async () => ({ok: true, json: async () => ({ok: true})});
  const v = createView(stubApp(), {state: () => ({plan}), host: () => ({classList: {remove() {}}})});
  Object.assign(v, {root, assembly: () => null, hwPopup() {}});
  v.test = {...t, port: 'p', values: {}, logs: {}, controller: {abort() { seen.aborted++; }}};
  return {v, seen, root};
}
test('a running program is kept when the view closes for a move between 조립 and 프로그래밍', () => {
  for (const reason of ['stage', 'view', 'completed']) for (const status of ['uploading', 'running']) {
    const {v, seen, root} = openView({mode: 'run', status});
    v.close(reason);
    assert.equal(root.hidden, true);
    assert.ok(v.test && v.runActive, reason + ' ' + status);
    assert.equal(seen.aborted, 0);
  }
});
test('it is stopped when the view closes for another reason, and a diagnosis is stopped by any close', () => {
  for (const reason of ['project', 'design', 'edit', 'dev', 'user']) { const {v, seen} = openView({mode: 'run', status: 'running'}); v.close(reason); assert.equal(v.test, null, reason); assert.equal(seen.aborted, 1); }
  for (const reason of ['stage', 'view', 'completed', 'project']) { const {v, seen} = openView({status: 'running', outputs: []}); v.close(reason); assert.equal(v.test, null, 'diagnosis ' + reason); assert.equal(seen.aborted, 1); }
});

// The circuit's dock button that opens 프로그래밍 reads 프로그래밍으로 돌아가기
// while the program runs and once every device passed; 실행 중 stands right of
// it while the code runs on the board.
function dockView(results = {}) {
  const span = {textContent: CAM_CHECK_LABEL}, kids = [{name: 'prev'}, {name: 'cam'}];
  const page = {querySelector: q => q.includes('cp22-dock-running') ? kids.find(k => k.className === 'cp22-dock-running') || null : span, get lastElementChild() { return kids.at(-1); },
    append(el) { const i = kids.indexOf(el); if (i >= 0) kids.splice(i, 1); kids.push(el); }};
  globalThis.document = {getElementById: () => null, createElement: () => { const el = {setAttribute() {}, remove() { kids.splice(kids.indexOf(el), 1); }}; return el; }};
  const v = createView(stubApp(), {state: () => ({plan, assembly: {deviceTest: {planId: plan.id, revision: plan.revision, results}}})});
  v._dockPage = page;
  return {v, span, kids, marked: () => kids.some(k => k.className === 'cp22-dock-running')};
}
const allPassed = Object.fromEntries(deviceTests(plan).map(t => [t.id, 'pass']));
test('the circuit dock button reads 프로그래밍으로 돌아가기 while the program runs', () => {
  assert.equal(CAM_CHECK_LABEL, '조립한 회로 점검하기');
  assert.equal(CAM_BACK_LABEL, '프로그래밍으로 돌아가기');
  const {v, span} = dockView();
  v.test = null; v.syncCamLabel(); assert.equal(span.textContent, CAM_CHECK_LABEL);
  for (const status of ['uploading', 'running']) { v.test = {mode: 'run', status}; v.syncCamLabel(); assert.equal(span.textContent, CAM_BACK_LABEL, status); }
  v.test = {mode: 'run', status: 'failed'}; v.syncCamLabel(); assert.equal(span.textContent, CAM_CHECK_LABEL);
  v.test = {mode: 'run', status: 'running'}; v.syncCamLabel(); v.test = {status: 'running', outputs: []}; v.syncCamLabel(); assert.equal(span.textContent, CAM_CHECK_LABEL);
});
test('once every device passed it always reads 프로그래밍으로 돌아가기', () => {
  const some = {...allPassed};
  delete some[Object.keys(some)[0]];
  let d = dockView(some); d.v.test = null; d.v.syncCamLabel(); assert.equal(d.span.textContent, CAM_CHECK_LABEL, 'one device not passed');
  d = dockView({...allPassed, [Object.keys(allPassed)[0]]: 'fail'}); d.v.test = null; d.v.syncCamLabel(); assert.equal(d.span.textContent, CAM_CHECK_LABEL, 'one device failed');
  d = dockView(allPassed); d.v.test = null; d.v.syncCamLabel(); assert.equal(d.span.textContent, CAM_BACK_LABEL, 'nothing running');
  d.v.test = {mode: 'run', status: 'failed'}; d.v.syncCamLabel(); assert.equal(d.span.textContent, CAM_BACK_LABEL, 'after a failed upload too');
});
test('실행 중 stands last in the circuit dock only while the program runs on the board', () => {
  assert.equal(RUNNING_LABEL, '실행 중');
  const {v, kids, marked} = dockView(allPassed);
  v.test = null; v.syncCamLabel(); assert.equal(marked(), false);
  v.test = {mode: 'run', status: 'uploading'}; v.syncCamLabel(); assert.equal(marked(), false, 'not while it goes up');
  v.test = {mode: 'run', status: 'running'}; v.syncCamLabel(); assert.equal(marked(), true);
  assert.equal(kids.at(-1).className, 'cp22-dock-running');
  assert.match(kids.at(-1).innerHTML, /<span>실행 중<\/span>/);
  v.test = {status: 'running', outputs: []}; v.syncCamLabel(); assert.equal(marked(), false, 'not during the diagnosis');
  v.test = {mode: 'run', status: 'running'}; v.syncCamLabel(); v.test = null; v.syncCamLabel(); assert.equal(marked(), false, 'gone when the run ends');
});

// After the camera intro closes, 연결 확인 필요 opens by itself only while no
// USB port is picked or the picked one is not recognised.
function hwView({port, recognised, open = false}) {
  noDom();
  const v = createView(stubApp(), {state: () => ({plan})}), calls = [];
  Object.assign(v, {hwPop: open ? {isConnected: true} : null, selectedPort: () => port, portRecognised: () => recognised, boardMatches: () => true, hwPopup: (on, o) => calls.push([on, o])});
  return {v, calls};
}
test('no port, or a port not recognised: the popup opens with 확인 only', () => {
  for (const {v, calls} of [hwView({port: '', recognised: false}), hwView({port: 'COM3', recognised: false})]) {
    assert.equal(v.hwCheck('intro'), true);
    assert.equal(calls.length, 1);
    const [on, o] = calls[0];
    assert.equal(on, true);
    assert.equal(o.label, '확인');
    assert.equal(typeof o.go, 'function');
  }
});
test('a recognised port, or the popup already open: nothing opens', () => {
  for (const {v, calls} of [hwView({port: 'COM3', recognised: true}), hwView({port: '', recognised: false, open: true})]) { assert.equal(v.hwCheck('intro'), false); assert.equal(calls.length, 0); }
});

// After a reload, a run the board still holds is read again with no upload.
function runBench(answer) {
  const record = {planId: plan.id, revision: plan.revision, results: {}}, s = {plan, assembly: {deviceTest: record}}, calls = [];
  noDom();
  globalThis.fetch = async (path, init) => {
    await tick();
    const body = JSON.parse(init?.body || '{}');
    calls.push(path);
    let data = {ok: true};
    if (path === '/api/evidence') data = body.cursor > 1e12 ? {ok: true, cursor: 5} : {ok: true, cursor: 6, events: answer ? [{cursor: 6, line: `C|${tagOf(answer)}|` + ids.map(() => 1).join(','), receivedAt: Date.now()}] : []};
    return {ok: true, json: async () => data};
  };
  const v = createView(stubApp(), {state: () => s});
  Object.assign(v, {renderTest() {}, testRecord: () => record, selectedPort: () => 'p1', resumeWait: 50, trimValues() {}, logLine() {}});
  return {v, record, calls};
}
test('a reload finds no report from the run on the board: nothing shows and nothing is uploaded', async () => {
  const {v, record, calls} = runBench(null), code = 'void setup(){}';
  record.runBoard = {runId: 'runx', port: 'p1', code, stamp: codeStamp(code)};
  assert.equal(await v.resumeRun(), true);
  assert.ok(!calls.includes('/api/upload'));
  assert.equal(v.test, null, 'no report: nothing shows');
  assert.equal(record.runBoard, undefined);
});
test('a reload finds the run still reporting: it is read again as running', async () => {
  const {v, record, calls} = runBench('runxy12'), code = 'void setup(){}';
  record.runBoard = {runId: 'runxy12', port: 'p1', code, stamp: codeStamp(code)};
  let states = 0;
  v.onRunState = () => states++;
  const done = v.resumeRun();
  for (let i = 0; i < 50 && v.test?.status !== 'running'; i++) await tick();
  assert.equal(v.test?.status, 'running');
  assert.ok(states >= 2, 'told when resuming and when running');
  assert.ok(!calls.includes('/api/upload'));
  assert.ok(record.runBoard, 'still remembered');
  v.stopRun();
  assert.equal(await done, true);
  assert.equal(v.test, null);
  assert.equal(record.runBoard, undefined, '동작 실행 취소 forgets it');
});
test('no remembered run: nothing happens', async () => {
  const {v} = runBench(null);
  assert.equal(await v.resumeRun(), false);
  assert.equal(v.test, null);
});
