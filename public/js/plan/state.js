// The planning feature's shared context: the open project's state, the busy
// flags, act() for user actions, and the single redraw entry (render), which
// every part of the feature relies on being called after each change.

export function createPlanContext(app) {
  const ctx = {
    app,
    assembly: null,
    // A user action (act) is running.
    busy: false,
    // AbortController of the running chat reply.
    chatController: null,
    // AbortController of the choice-card or circuit preparation (or a re-layout).
    detailsController: null,
    // 위치 편집: the circuit surface with drag editing.
    designEditing: false,
    // Unapplied layout edits: {plan, placements, wireEdits, undo:[], baseId}.
    layoutEdit: null,
    layoutFeedback: '',
    layoutBusy: false,
    // Redraw steps, filled in by the feature's modules (see render below).
    views: {},

    state: () => app.state(),
    projectId: () => app.project()?.id || null,
    save: () => app.save(),
    toast: (text, ms) => app.toast(text, ms),
    $: id => document.getElementById(id),
  };

  // Throws when there is no open project or no circuit yet.
  ctx.assertProject = () => {
    const s = ctx.state();
    if (!s) throw new Error('먼저 새 프로젝트를 만들어 주세요.');
    return s;
  };
  ctx.assertPlan = () => {
    const s = ctx.assertProject();
    if (!s.plan) throw new Error('회로 계획을 확인하고 회로도를 먼저 생성해 주세요.');
    return s;
  };

  // A user action: refused while another runs or an AI reply is coming; errors become toasts.
  ctx.act = async fn => {
    if (ctx.busy || ctx.chatController) { app.toast('현재 작업을 마친 뒤 진행해 주세요.'); return; }
    ctx.busy = true;
    ctx.render();
    try { await fn(); } catch (error) { app.toast(error.message); } finally { ctx.busy = false; ctx.render(); }
  };

  // The single redraw: code generation, workspace classes, the assembly view,
  // the camera stage, choice cards, the circuit surface, the review in the
  // chat, the edit panel, the dock and the chat input.
  ctx.render = () => {
    const v = ctx.views, s = ctx.state();
    v.ensureRunCode?.();
    v.updateRun?.();
    v.syncWorkspace?.();
    v.showAssemblyView?.();
    if (s?.plan && !v.guideMode?.(s)) {
      ctx.assembly?.showTests(document.querySelector('.workspace-viewfinder-pane>.viewfinder-container'));
      ctx.assembly?.syncCameraSide?.();
    }
    v.renderChoices?.();
    v.renderGuidePane?.();
    v.renderInlineReview?.(s);
    v.renderEditPanel?.(s);
    v.syncDock?.();
    app.chat?.refresh();
  };

  return ctx;
}
