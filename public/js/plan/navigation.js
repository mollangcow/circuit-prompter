// The three stages of a circuit: 설계 (the circuit and its layout editing),
// 조립 (the assembly guide) and 프로그래밍 (camera, diagnosis, run). Moving
// between them runs the stage motion (each pane moves on its own).
import {assemblyCurrent, leaveGuide, guidePaused} from '../domain/assembly-state.mjs';
import {reviewSignature} from '../domain/review-changes.mjs';
import {readVariant} from '../assembly/index.js';
import {createStageMotion} from './stage-motion.js';

// The parts' boxes a photo check found (the guide no longer checks photos, so
// a finished assembly usually brings none).
const regionsFromCheck = check => Object.fromEntries((check?.items || []).filter(i => i.kind === 'part' && i.box).map(i => [i.targetId, i.box]));

export function createNavigation(ctx) {
  const {app} = ctx;
  const $ = ctx.$;
  let stageMotion = null, stageSliding = false;

  // The circuit area shows (설계 or 조립); otherwise the camera (프로그래밍).
  const guideMode = (s = ctx.state()) => !!s?.plan && (s.workspaceView || (!s.assemblyStarted ? 'guide' : 'camera')) === 'guide';
  const currentStage = s => !guideMode(s) ? 'program' : ctx.assembly.isOpen ? 'assembly' : 'design';

  // The panes each stage shows, and the side each comes in from or leaves to.
  function stagePanes(stage) {
    const root = $('cp22-assembly-view');
    // 조립 v2 has the camera in the bottom row and the board on top, so 설계 ↔
    // 프로그래밍 moves them the same way round (camera up from the bottom).
    const v2 = readVariant() === 'v2', flip = v2 ? {edges: {camera: 'bottom', board: 'top'}} : {};
    if (stage === 'design') return {board: $('cp2-guide-body'), ...flip};
    if (stage === 'assembly') {
      const panes = {board: root?.querySelector('.cp22-board-pane'), camera: root?.querySelector('.cp22-cam-pane'), steps: root?.querySelector('.cp22-guide-pane')};
      // v2: one top panel holding the board and, before the check, the step
      // cards under it; in the check, the camera right and the list below.
      if (root?.dataset.variant === 'v2') {
        const check = root.dataset.phase === 'check', shell = root.querySelector('.cp22-top');
        return check
          ? {board: panes.board, camera: panes.camera, shell, checks: root.querySelector('.cp22-test-pane'), edges: {board: 'top', shell: 'fade', checks: 'bottom', camera: 'right'}}
          : {board: panes.board, steps: panes.steps, shell, edges: {board: 'top', shell: 'fade', steps: 'bottom'}};
      }
      return panes;
    }
    return {camera: document.querySelector('.workspace-viewfinder-pane>.viewfinder-container'), ...flip};
  }

  function motion() {
    return stageMotion ||= createStageMotion({
      pane: document.querySelector('.workspace-viewfinder-pane'),
      elements: stagePanes,
      currentStage: () => { const s = ctx.state(); return s?.plan ? currentStage(s) : null; },
      switchTo: stage => switchStage(stage),
      // The board has landed on 조립: the step's parts and wires go in one by one.
      onSettle: stage => { if (stage === 'assembly') ctx.assembly.enterBoard(); },
      // A held pane got its old classes back: the camera side sets its state classes again.
      onRelease: () => ctx.assembly.syncCameraSide?.(),
      // While moving, only the stage area is drawn, clipped to the panels' 28 px squircle.
      frame: () => ({keep: [], area: [$('cp2-guide-surface'), document.querySelector('.workspace-viewfinder-pane>.viewfinder-container')], radius: 28}),
    });
  }

  // A stage switch skips act(): it does not touch the circuit or the conversation.
  function switchStage(id) {
    if (ctx.busy) { app.toast('현재 작업을 마친 뒤 진행해 주세요.'); return; }
    try { goStage(id); } catch (e) { app.toast(e.message); } finally { ctx.render(); }
  }

  // 조립 ↔ 프로그래밍: the camera grows out of the board panel (or shrinks back
  // into it) instead of the panes moving apart.
  function moveToStage(id) {
    const s = ctx.state();
    if (!s?.plan) return;
    const from = currentStage(s);
    if (from === 'assembly' && id === 'program' && ctx.assembly.isOpen && !ctx.busy) {
      if (stageSliding) return;
      stageSliding = true;
      void ctx.assembly.coverTo(() => switchStage(id)).finally(() => { stageSliding = false; });
      return;
    }
    if (from === 'program' && id === 'assembly' && assemblyCurrent(s) && !ctx.busy) {
      if (stageSliding) return;
      stageSliding = true;
      void ctx.assembly.closeCamera(() => switchStage(id)).finally(() => { stageSliding = false; });
      return;
    }
    motion().go(from, id, () => switchStage(id));
  }

  function goStage(id) {
    const s = ctx.assertPlan();
    if (id === 'assembly') showGuide();
    else if (id === 'program') { delete s.guidePaused; ctx.assembly.close('stage'); showCamera(); }
  }

  function showGuide() {
    const s = ctx.assertPlan();
    s.workspaceView = 'guide';
    app.camera?.stop();
    ctx.save();
    ctx.render();
  }

  function showCamera() {
    const s = ctx.assertPlan();
    s.workspaceView = 'camera';
    ctx.save();
    ctx.render();
  }

  // A circuit generated while 조립 or 프로그래밍 is open goes to 설계, where
  // the new layout is seen first; the old assembly view closes.
  function toDesign() {
    const s = ctx.assertPlan(), from = currentStage(s);
    ctx.designEditing = false;
    // Not 'stage': a new circuit ends a running run code.
    const apply = () => { ctx.assembly.close('design'); showGuide(); };
    if (from === 'program') motion().go('program', 'assembly', apply); else apply();
    if (currentStage(s) !== 'assembly') apply();
  }

  // 조립 reopens on every redraw while its assembly is current (not paused, not editing).
  function showAssemblyView() {
    const s = ctx.state();
    if (!s?.plan || ctx.designEditing || ctx.layoutEdit || ctx.assembly.isOpen || !guideMode(s) || !assemblyCurrent(s) || guidePaused(s)) return;
    try { startAssembly(); } catch { /* an edit still open: the guide waits */ }
  }

  function startAssembly() {
    const s = ctx.assertPlan();
    if (ctx.layoutEdit) throw new Error('배치 수정을 적용하거나 취소한 뒤 시작해 주세요.');
    delete s.guidePaused;
    s.layoutConfirmedPlanId = s.plan.id;
    s.layoutRevisionActive = false;
    s.layoutSelections = [];
    ctx.save();
    ctx.assembly.open('start');
  }

  // 조립 가이드 시작: from the circuit to its steps, from step 1.
  function startGuide() {
    const s = ctx.state();
    if (!s?.plan || ctx.busy) return;
    motion().go('design', 'assembly', () => { startAssembly(); ctx.render(); });
  }

  // 위치 편집: the circuit with drag editing; 취소 and 적용 go back.
  function editLayout() {
    const s = ctx.state();
    if (!s?.plan || ctx.busy) return;
    const open = () => { ctx.designEditing = true; ctx.assembly.close('edit'); ctx.render(); };
    if (ctx.assembly.isOpen) motion().go('assembly', 'design', open); else open();
  }

  // Back to the steps when the guide was running for this circuit, otherwise
  // (or after 적용 reset it) to the circuit with 조립 가이드 시작.
  function leaveEdit() {
    const s = ctx.state();
    if (!s?.plan) return;
    const done = () => { ctx.designEditing = false; ctx.layoutEdit = null; ctx.layoutFeedback = ''; showGuide(); };
    if (assemblyCurrent(s) && !guidePaused(s)) motion().go('design', 'assembly', done); else done();
  }

  // 조립 시작 전으로 (the dock's first button on step 1): back to the circuit.
  // An unfinished assembly is cleared; a finished one is kept (leaveGuide), so
  // the scan's boxes and the diagnosis results stay and a running code goes on.
  function backToDesign() {
    const s = ctx.state();
    if (!s?.plan || ctx.busy) return;
    const done = () => { const kept = leaveGuide(s); ctx.assembly.close(kept ? 'stage' : 'dev'); ctx.save(); ctx.render(); };
    if (ctx.assembly.isOpen) motion().go('assembly', 'design', done); else done();
  }

  // The assembly is finished: the circuit's parts are registered for the
  // camera and the stage moves on to 프로그래밍 (unless stay).
  function completeAssembly(check, image, {stay = false, again = false} = {}) {
    const s = ctx.state();
    if (!s?.plan) return;
    // Finished before: back to 프로그래밍 as it was (scan, photo, results kept).
    if (again) {
      if (!stay) s.workspaceView = 'camera';
      ctx.save();
      ctx.render();
      return;
    }
    s.assemblyStarted = true;
    s.imageReviewBaseline = reviewSignature(s.plan);
    s.review = check
      ? {status: check.status, summary: check.summary, findings: check.findings, planId: s.plan.id, capturedAt: check.at}
      : {status: 'uncertain', summary: '마지막 단계를 확인하지 않고 조립을 마쳤습니다.', findings: [], planId: s.plan.id, capturedAt: Date.now()};
    s.regions = check ? regionsFromCheck(check) : {};
    app.parts.register(s.plan, s.regions, image || null);
    if (!stay) s.workspaceView = 'camera';
    ctx.save();
    ctx.render();
  }

  return {guideMode, currentStage, motion, moveToStage, switchStage, showGuide, showCamera, toDesign, showAssemblyView,
    startAssembly, startGuide, editLayout, leaveEdit, backToDesign, completeAssembly};
}
