// The planning side of opening a project: the hooks the core and the camera
// ask, the chat handler, and what happens when a project is opened (old saved
// states brought up to date, an open assembly restored).
import {projectState, initializeProject, chatOnlyProject, needsLayoutRecovery} from '../domain/planning.mjs';
import {choicesOpen} from '../domain/choices.mjs';
import {reviewSignature} from '../domain/review-changes.mjs';
import {displayName} from '../domain/assembly-stages.mjs';
import {assemblyCurrent} from '../domain/assembly-state.mjs';
import {generateGeneralPlan, PLACEMENT_VERSION, planPlacements} from '../domain/general-plan.mjs';
import {optimizeConnections, CONNECTION_LAYOUT_VERSION} from '../domain/connection-placement.mjs';
import {routeWires} from '../domain/wire-routing.mjs';
import {applyWireEdits} from '../domain/layout-drag.mjs';
import {migrateTactPositions} from '../domain/tact-migration.mjs';
import {LEGACY_BOARD_PROFILE} from '../domain/board-profile.mjs';
import {kindName} from './labels.js';
import {railsReversed, selectedBreadboard} from './layout-rules.js';

export function installProjectHooks(ctx) {
  const {app} = ctx;
  const hooks = app.hooks;

  hooks.projectState = projectState;
  hooks.initializeProject = record => initializeProject(record, 'new');
  hooks.compactProject = copy => copy;
  hooks.beforeProjectChange = () => {
    ctx.assembly?.release();
    ctx.chatController?.abort();
    ctx.detailsController?.abort();
  };
  hooks.planNow = () => ctx.state()?.plan || null;
  // Box labels in Korean: a part of the circuit by its name, any other box by its kind.
  hooks.partName = c => {
    const part = typeof c === 'string' ? ctx.state()?.plan?.components?.find(x => x.id === c) : c;
    return part ? displayName(part) : '';
  };
  hooks.kindName = kindName;
  // A scan's photo now shows this circuit.
  hooks.snapshotCaptured = () => {
    const s = ctx.state();
    if (s?.plan) { s.imageReviewBaseline = s.shotPlan = reviewSignature(s.plan); ctx.save(); }
    ctx.assembly?.onSnapshot?.();
  };
  // The assembly's marks on the boxes and the re-diagnosis from a box's menus.
  hooks.onBoxesDrawn = () => ctx.assembly?.markBoxes();
  hooks.retestable = ids => ctx.assembly?.retestable(ids);
  hooks.retest = (ids, src = 'ibb') => ctx.assembly?.retest(ids, src);

  // The chat input is locked only while the choice cards wait for an answer.
  app.chat.setHandler({
    send: (text, context) => {
      if (ctx.chatController) return;
      return ctx.ctrl.chat(text, context);
    },
    lockReason: () => choicesOpen(ctx.state()) ? 'cp2-choices' : '',
    placeholder: () => {
      const s = ctx.state();
      if (choicesOpen(s)) return '위 카드에서 먼저 골라 주세요';
      if (s?.reviewEditing) return '바꾸고 싶은 내용을 알려 주세요';
      if (chatOnlyProject(app.project()) && !s?.plan) return '어떤 회로를 만들까요?';
      return '바꾸고 싶은 내용을 알려 주세요';
    },
  });

  // The registered parts no longer carry the plan's pins: the circuit on the
  // board may differ from the drawing.
  function checkConnections() {
    const s = ctx.state();
    if (!s?.plan || s.connectionChanged || app.restoring) return;
    const parts = app.parts?.list() || [];
    const mismatch = s.plan.components.filter(c => c.type !== 'resistor').some(c => {
      const actual = parts.find(x => x.cp2ComponentId === c.id);
      return !actual || JSON.stringify(actual.channels) !== JSON.stringify(c.pins || {}) || actual.pin !== (Object.values(c.pins || {})[0] || '');
    });
    if (mismatch) { s.connectionChanged = true; ctx.save(); }
  }
  app.on('saved', checkConnections);

  // A project was opened (or closed): saved states from older versions are
  // brought up to date, and an open, unfinished assembly opens again.
  function changed() {
    ctx.layoutEdit = null;
    if (ctx.chatStep && !ctx.attachedStep()) ctx.chatStep = null;
    const s = ctx.state(), projectId = ctx.projectId();
    if (s?.plan && app.camera?.snapshot() && !s.imageReviewBaseline) { s.imageReviewBaseline = reviewSignature(s.plan); ctx.save(); }
    ctx.ctrl.stampShot(s);
    if (needsLayoutRecovery(s, CONNECTION_LAYOUT_VERSION) && !ctx.detailsController && !ctx.chatController) void ctx.ctrl.recoverSavedLayout(s, projectId);
    // A plan from an older placement engine is generated again (keeping moved parts when the user moved them).
    if (s?.plan?.kind === 'starter-kit' && s.plan.placementVersion !== PLACEMENT_VERSION && s.approvedCircuit && !s.assemblyStarted && !s.intentUploaded && !s.connectionChanged && !s.pendingCircuit) {
      try {
        const old = s.plan, positions = s.manualLayout ? migrateTactPositions(old) : {};
        const next = generateGeneralPlan(s.approvedCircuit, old.revision + 1, positions);
        Object.assign(s, {plan: next, layoutPositions: planPlacements(next), layoutConfirmedPlanId: null, review: null, regions: {}});
        app.parts.register(next, {});
      } catch (e) { app.toast(e.message); }
    }
    if (s?.plan?.kind === 'starter-kit' && s.plan.connectionLayoutVersion !== CONNECTION_LAYOUT_VERSION && !s.assemblyStarted && !s.intentUploaded && !s.pendingCircuit && !s.connectionChanged) {
      const next = optimizeConnections(s.plan);
      if (routeWires(next).every(w => w.points)) { s.plan = {...next, revision: s.plan.revision + 1}; s.layoutConfirmedPlanId = null; s.review = null; ctx.save(); }
    }
    if (chatOnlyProject(app.project()) || ctx.nav.guideMode(s)) app.camera?.stop();
    if (s?.plan && !s.connectionChanged) app.parts.register(s.plan);
    ctx.render();
    if (assemblyCurrent(s) && s.assembly.open && !s.assembly.completedAt) { ctx.assembly.open('restore'); ctx.render(); }
    // Plans saved with GND on the + rails are laid out again once, keeping device positions and wire-end edits.
    if (s?.plan && s.approvedCircuit && !s.assemblyStarted && !ctx.layoutEdit && railsReversed(s.plan)) {
      try {
        const {plan} = applyWireEdits(generateGeneralPlan(s.approvedCircuit, s.plan.revision + 1, planPlacements(s.plan)), s.wireEdits || []);
        Object.assign(s, {plan, layoutPositions: planPlacements(plan), review: null, regions: {}});
        app.parts.register(plan, {});
        ctx.save();
        ctx.render();
      } catch (e) { console.warn('rail migration skipped', e); }
    }
    // Circuits saved on the 830-hole board are laid out once on the 400-hole one.
    if (s && !s.assemblyStarted && selectedBreadboard(s) !== LEGACY_BOARD_PROFILE && !ctx.detailsController && !ctx.chatController) {
      ctx.ctrl.changeBreadboard(LEGACY_BOARD_PROFILE)
        .then(() => { if (ctx.projectId() === projectId) app.toast('400홀 브레드보드와 아두이노 구성으로 다시 배치했습니다.'); })
        .catch(e => app.toast(e.message));
    }
  }

  // After the chat and the camera have shown the opened project.
  app.on('project-changed', () => queueMicrotask(changed));
  return {changed};
}
