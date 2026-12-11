// The planning feature: chat pipeline, choice cards, plan review, the circuit
// surface with layout editing, the dock, stage motion and the workspace
// layout. installPlan wires the modules through one shared context and
// creates the assembly view with the callbacks it needs.
import {createAssembly as createAssemblyView} from '../assembly/index.js';
import {createPlanContext} from './state.js';
import {createAi} from './ai.js';
import {createController} from './controller.js';
import {createRunCode} from './run-code.js';
import {createNavigation} from './navigation.js';
import {createChoicesView} from './choices-view.js';
import {createReviewView} from './review-view.js';
import {createWorkspace} from './workspace.js';
import {createGuidePane} from './guide-pane.js';
import {createDock} from './dock.js';
import {designBoardBox} from './design-view.js';
import {installChatDecor} from './chat-decor.js';
import {installProjectHooks} from './project.js';

export {anchorToDock} from '../assembly/dock-anchor.js';

// options.createAssembly replaces the assembly factory (for tests or a preview).
export function installPlan(app, {createAssembly = createAssemblyView} = {}) {
  const ctx = createPlanContext(app);
  const {ai, askText} = createAi(app);

  // A step question is attached only while the assembly guide shows its step.
  ctx.chatStep = null;
  const guideOpen = () => { const g = ctx.$('cp2-guide-surface'); return !!g && !g.hidden && g.classList.contains('is-assembling'); };
  const onStep = stage => {
    const shown = +(/\d+/.exec(document.querySelector('#cp22-assembly-view .cp22-guide-pane .cp22-step-no')?.textContent || '')?.[0]);
    return !stage?.number || !shown || shown === stage.number;
  };
  ctx.attachedStep = () => ctx.chatStep && ctx.chatStep.projectId === ctx.projectId() && guideOpen() && onStep(ctx.chatStep.stage) ? ctx.chatStep : null;

  ctx.nav = createNavigation(ctx);
  ctx.ctrl = createController(ctx, {ai, askText});
  const run = createRunCode(ctx, {ai});
  const choices = createChoicesView(ctx);
  const review = createReviewView(ctx);
  const workspace = createWorkspace(ctx);
  const guide = createGuidePane(ctx);
  ctx.dock = createDock(ctx, {runCode: run.runCode, syncRun: run.syncRun});

  Object.assign(ctx.views, {
    ensureRunCode: run.ensureRunCode,
    updateRun: run.updateRun,
    syncWorkspace: workspace.syncWorkspace,
    showAssemblyView: ctx.nav.showAssemblyView,
    guideMode: ctx.nav.guideMode,
    renderChoices: choices.renderChoices,
    renderGuidePane: guide.renderGuidePane,
    renderInlineReview: review.renderInlineReview,
    renderEditPanel: review.renderEditPanel,
    keepPlanCard: review.keepPlanCard,
    syncDock: ctx.dock.syncDock,
  });

  let sideSync = () => {};
  ctx.assembly = createAssembly(app, {
    state: () => ctx.state(),
    ai,
    ask: ai,
    askText,
    host: () => ctx.$('cp2-guide-surface'),
    onRunState: () => { run.syncRun(); ctx.assembly.cameraDock?.sync?.(document.querySelector('#cp22-dock[data-mode=camera]>.cp22-dock-page:not(.cp22-dock-leaving)'), {live: ctx.assembly.cameraDock?.sub?.() === 'live'}); },
    onComplete: (check, image, options) => ctx.nav.completeAssembly(check, image, options),
    onEditLayout: () => ctx.nav.editLayout(),
    // 위치 편집 only where the layout can be dragged (a starter-kit circuit).
    canEditLayout: () => { const s = ctx.state(); return !!s?.approvedCircuit && s.plan?.kind === 'starter-kit'; },
    onAssembled: () => ctx.nav.completeAssembly(null, null, {stay: true}),
    designBoard: () => designBoardBox(ctx.state()?.plan),
    onClose: () => ctx.render(),
    onDock: () => ctx.dock.syncDock(),
    onBackToDesign: () => ctx.nav.backToDesign(),
    onAskStep: question => ctx.ctrl.askAboutStep(question),
    onPinFound: match => ctx.ctrl.matchPinsToBoard(match),
    onPinDecline: match => ctx.ctrl.declinePinMatch(match),
    onAskFailure: failure => void ctx.ctrl.askUploadFailure(failure),
    // From 조립 to 프로그래밍 after 완료: the same pane motion as the stage change.
    transition: leave => ctx.nav.motion().go('assembly', 'program', leave),
    // Sets the right column at once when a panel opens or closes.
    sideSync: () => sideSync(),
  });

  installProjectHooks(ctx);
  sideSync = workspace.install();
  installChatDecor(app);
  // The camera side (picker, phone link, scan flow, x-ray) is the assembly's.
  ctx.assembly.installCameraSide?.({
    moveToStage: id => ctx.nav.moveToStage(id),
    runCode: run.runCode,
    syncDock: () => ctx.dock.syncDock(),
    render: () => ctx.render(),
  });
  app.on('render', () => ctx.render());
  ctx.render();
  return ctx;
}
