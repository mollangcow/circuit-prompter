// The assembly feature: the assembly guide (조립), the diagnosis (동작 진단)
// and the run (동작 코드 실행), with the camera side of 프로그래밍. One view
// object `v` holds the shared state; each file adds the methods of one job.
// createAssembly returns the facade the planning side uses.
//
// Callbacks (from the planning side): state, ai/ask (structured AI call:
// (prompt, schema, frames, signal, {quiet, thinking}) → result), askText
// (streamed text answer: (prompt, onText) → {message}), host (the circuit
// surface), designBoard (the circuit as the design draws it), onRunState,
// onComplete, onEditLayout, canEditLayout, onAssembled, onClose, onDock,
// onBackToDesign, onAskStep, onPinFound, onPinDecline, onAskFailure,
// transition, sideSync.
import {app as coreApp} from '../core/app.js';
import {installGuide} from './guide-view.js';
import {installCameraCard} from './camera-card.js';
import {installHardwarePopup} from './hardware-popup.js';
import {installDiagnosis} from './diagnosis.js';
import {installLedCheck} from './led-check.js';
import {installPinWatch} from './pin-watch.js';
import {installFailure} from './failure.js';
import {installTestPanel} from './test-panel.js';
import {installRun} from './run.js';
import {installCameraSide as installSide} from './camera-side.js';
import {anchorToDock} from './dock-anchor.js';
import {TEST_LABELS} from './copy.js';

export {TEST_LABELS, anchorToDock};
export {viewfinderCorners} from '../camera/xray.js';
// One assembly screen; kept for callers that ask which one.
export const VARIANTS = ['v2'];
export const readVariant = () => 'v2';

// The confirm dialog with the assembly's options: `accept` is the OK label,
// `body` trusted HTML, `anchor` places the card above the tool dock, and a
// `cancel` of '' leaves only the OK button.
export function confirmDialog({title = '', body = '', cancel = '취소', accept = '확인', anchor = false, danger = false} = {}, app = coreApp) {
  return app.confirm({title, body, ok: accept, cancel, danger, place: anchor ? anchorToDock : null});
}

// The view object with every job's methods installed (no listeners): the
// facade below wraps it; tests drive it with stubs.
export function createView(app, callbacks = {}) {
  const v = {
    ...callbacks,
    app,
    ai: callbacks.ai || callbacks.ask,
    state: callbacks.state || (() => app.state()),
    host: callbacks.host || (() => document.getElementById('cp2-guide-surface')),
    save: () => app.save(),
    confirmDialog: options => confirmDialog(options, app),
    phase: 'steps',
    busy: false,
    test: null,
    side: null,
  };
  Object.defineProperty(v, 'isOpen', {get: () => !!v.root && !v.root.hidden});
  installGuide(v);
  installCameraCard(v);
  installHardwarePopup(v);
  installDiagnosis(v);
  installLedCheck(v);
  installPinWatch(v);
  installFailure(v);
  installTestPanel(v);
  installRun(v);
  return v;
}

export function createAssembly(app, callbacks = {}) {
  const v = createView(app, callbacks);
  // The panel and the 연결 확인 popup follow the board and port pickers; a
  // port chosen later may find this circuit's program still running.
  app.on('hardware-changed', () => { if (!v.root) return; v.renderTest(); v.tryResumeRun(); });
  // The right column opens and closes with the panel under the camera.
  app.on('test-panel', () => v.sideSync?.());

  return {
    get isOpen() { return v.isOpen; },
    get phase() { return v.phase; },
    get dockPage() { return v.dockPage(); },
    get test() { return v.test; },
    get runActive() { return v.runActive; },
    get cameraDock() { return v.cameraDock; },
    open: reason => v.open(reason),
    close: reason => v.close(reason),
    release: () => v.release(),
    relayout: () => v.relayout(),
    enterBoard: () => v.enterBoard(),
    coverTo: go => v.coverTo(go),
    closeCamera: go => v.closeCamera(go),
    showTests: el => v.showTests(el),
    markBoxes: () => v.markBoxes(),
    retestable: ids => v.retestable(ids),
    retest: (ids, src) => v.retest(ids, src),
    testMode: () => v.testMode(),
    runTest: src => v.runTest(src),
    resetTest: src => v.resetTest(src),
    stopTest: () => v.stopTest(),
    syncDockTest: () => v.syncDockTest(),
    hwOk: () => v.hwOk(),
    hwPopup: (on, options) => v.hwPopup(on, options),
    hwCheck: src => v.hwCheck(src),
    startRun: (code, options) => v.startRun(code, options),
    stopRun: src => v.stopRun(src),
    prefetchTips: () => v.prefetchTips(),
    ledPhase: () => v.ledPhase(),
    // Called once by the planning side: the picker, the phone link and its
    // scan flow, live tracking, the notes, the hint and the x-ray layer.
    installCameraSide: options => installSide(v, options),
    syncCameraSide: () => v.syncCameraSide?.(),
    showCameraIntro: () => v.showCameraIntro?.(),
    onSnapshot: () => v.onSnapshot?.(),
    // The camera side's actions for the dock (cancelLive, liveFromPhoto, togglePhone, phoneText).
    get camera() { return v.side; },
  };
}
