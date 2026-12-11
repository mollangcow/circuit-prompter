// The 설계 surface's body, drawn again on every render: the edit buttons
// (moved into the dock while editing), the circuit drawing with its hover
// cards and editing, the first-circuit drag hint and the layout status chip.
import {renderBoard} from '../domain/assembly-guide.mjs';
import {assemblyCurrent, keepAssembly} from '../domain/assembly-state.mjs';
import {reviewSignature, reviewChange} from '../domain/review-changes.mjs';
import {reducedMotion} from '../ui/dom.js';
import {decorateBoard, hoverCard, layoutSnapshot, animateLayout} from './design-view.js';
import {attachLayoutEditing} from './layout-edit.js';
import {ICON} from './choices-view.js';

const HINT_CLOSE = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

export function createGuidePane(ctx) {
  const {app} = ctx;
  let editBarShown = false;
  // The drag hint faded in on this page already (it does not fade in again on every redraw).
  let dragHintShown = false;

  // 적용: only positions moved while an assembly is current: the assembly,
  // its results, the code and the scan stay; otherwise the assembly restarts.
  function applyEdit(s) {
    const edited = ctx.layoutEdit;
    if (s.plan.id !== edited.baseId) { ctx.layoutEdit = null; ctx.render(); return; }
    const hadProgress = assemblyCurrent(s) && s.assembly.stages.some(st => st.checks.length);
    const common = {plan: edited.plan, manualLayout: true, layoutPositions: edited.placements, wireEdits: edited.wireEdits, review: null, regions: {}, workspaceView: 'guide'};
    if (assemblyCurrent(s) && reviewChange(reviewSignature(s.plan), reviewSignature(edited.plan)) === 'layout') {
      Object.assign(s, common);
      s.assembly = keepAssembly(s.assembly, s.plan);
      ctx.layoutEdit = null;
      ctx.layoutFeedback = '';
      app.parts.register(s.plan, null);
      ctx.nav.leaveEdit();
      app.toast('부품과 점퍼선 배치를 적용했습니다.');
      return;
    }
    Object.assign(s, common, {intentUploaded: false, assemblyStarted: false});
    ctx.layoutEdit = null;
    ctx.layoutFeedback = '';
    app.parts.register(s.plan, {});
    ctx.nav.leaveEdit();
    app.toast(hadProgress ? '배치를 적용했습니다. 조립은 바뀐 배치로 처음부터 다시 시작합니다.' : '부품과 점퍼선 배치를 적용했습니다.');
  }

  // 취소 (X), 이전 (undo) and 적용 (check), labelled for screen readers; they
  // fade in when editing opens and out when it ends.
  function editBar(s, disabled) {
    const bar = document.createElement('div');
    bar.className = 'cp22-edit-bar';
    const actions = document.createElement('div');
    actions.className = 'cp22-edit-actions';
    const mk = (cls, label, icon, variant, enabled, fn) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn cp22-edit-' + cls;
      b.dataset.buttonVariant = variant;
      b.dataset.buttonSize = 'xl';
      b.innerHTML = icon;
      b.setAttribute('aria-label', label);
      b.title = label;
      b.disabled = disabled || !enabled;
      b.onclick = fn;
      return b;
    };
    const undoSteps = ctx.layoutEdit?.undo.length || 0;
    actions.append(
      mk('cancel', '취소', ICON.close, 'tertiary', ctx.designEditing, () => ctx.nav.leaveEdit()),
      mk('undo', '이전', ICON.undo, 'tertiary', undoSteps > 0, () => {
        const previous = ctx.layoutEdit.undo.pop();
        if (previous) Object.assign(ctx.layoutEdit, previous);
        ctx.layoutFeedback = '';
        ctx.render();
      }),
      mk('apply', '적용', ICON.check, 'primary', undoSteps > 0, () => applyEdit(s)));
    const shown = ctx.designEditing, still = reducedMotion();
    actions.classList.toggle('is-shown', shown);
    if (!still && shown && !editBarShown) actions.animate([{opacity: 0, transform: 'translateY(-4px)'}, {opacity: 1, transform: 'none'}], {duration: 200, easing: 'cubic-bezier(.2,.8,.2,1)'});
    if (!still && !shown && editBarShown) {
      actions.classList.add('is-shown');
      for (const b of actions.querySelectorAll('button')) b.disabled = true;
      const hide = () => actions.classList.remove('is-shown');
      actions.animate([{opacity: 1}, {opacity: 0}], {duration: 160, easing: 'ease-in', fill: 'forwards'}).onfinish = hide;
      setTimeout(hide, 200);
    }
    editBarShown = shown;
    bar.append(actions);
    return bar;
  }

  // The project's first circuit: a one-line hint that parts can be dragged,
  // shown until its X is pressed (never again after that), centred just above
  // the drawn Arduino and breadboard.
  function dragHint(s) {
    const hint = document.createElement('div');
    hint.className = 'cp22-drag-hint';
    hint.setAttribute('role', 'note');
    hint.innerHTML = `<span>부품을 드래그해 위치를 바꿀 수 있습니다.</span><button type="button" class="cp22-drag-hint-close" aria-label="안내 닫기">${HINT_CLOSE}</button>`;
    hint.querySelector('button').onclick = () => {
      const close = () => { s.dragHint = false; ctx.save(); ctx.render(); };
      if (reducedMotion()) return close();
      hint.querySelector('button').disabled = true;
      hint.animate([{opacity: 1, transform: 'translateX(-50%)'}, {opacity: 0, transform: 'translate(-50%,-4px)'}], {duration: 160, easing: 'ease-in', fill: 'forwards'}).onfinish = close;
      setTimeout(() => { if (s.dragHint) close(); }, 220);
    };
    if (!dragHintShown && !reducedMotion()) hint.animate([{opacity: 0, transform: 'translate(-50%,-4px)'}, {opacity: 1, transform: 'translateX(-50%)'}], {duration: 220, easing: 'cubic-bezier(.2,.8,.2,1)'});
    dragHintShown = true;
    return hint;
  }

  function placeHint(canvas, hint) {
    const place = () => {
      const svg = canvas.querySelector('svg.cp2-board-drawing'), vb = svg?.viewBox?.baseVal;
      if (!svg || !vb?.width || !hint.isConnected) return;
      const c = canvas.getBoundingClientRect(), r = svg.getBoundingClientRect(), k = Math.min(r.width / vb.width, r.height / vb.height);
      const w = vb.width * k, h = vb.height * k, left = r.left - c.left + (r.width - w) / 2, top = r.top - c.top + (r.height - h) / 2;
      hint.style.left = Math.round(left + w / 2) + 'px';
      hint.style.top = Math.round(Math.max(8, top - hint.offsetHeight - 12)) + 'px';
    };
    place();
    new ResizeObserver(place).observe(canvas);
  }

  function renderGuidePaneBody() {
    const s = ctx.state(), root = ctx.$('cp2-guide-body');
    if (!root || !s?.plan) return;
    // Unapplied moves belong to the plan they started from.
    if (ctx.layoutEdit && ctx.layoutEdit.baseId !== s.plan.id) { ctx.layoutEdit = null; ctx.layoutFeedback = ''; }
    // The Arduino always sits left of the breadboard.
    for (const p of [s.plan, ctx.layoutEdit?.plan]) if (p) p.arduinoSide = 'left';
    const plan = ctx.layoutEdit?.plan || s.plan, disabled = ctx.busy || ctx.layoutBusy || !!ctx.chatController || !!ctx.detailsController;
    const editable = ctx.designEditing && !disabled && !!s.approvedCircuit && plan.kind === 'starter-kit';
    s.displayBoard = 1;
    // The heading is for screen readers only.
    ctx.$('cp2-guide-title').textContent = ctx.layoutEdit ? '배치 수정 중' : '회로 구성';
    const previous = layoutSnapshot(root);
    root._pinObserver?.disconnect();
    root.classList.toggle('is-layout-editing', !!ctx.layoutEdit);
    root.classList.toggle('cp22-editable', editable);
    root.tabIndex = -1;
    root.replaceChildren();
    root.append(editBar(s, disabled));
    const canvas = document.createElement('div');
    canvas.className = 'cp2-circuit-canvas';
    canvas.innerHTML = renderBoard(plan, 1, {interactive: true, connections: true});
    root.append(canvas);
    if (s.dragHint && editable) {
      const hint = dragHint(s);
      canvas.append(hint);
      placeHint(canvas, hint);
    }
    // Layout status (calculating, or why a drop failed) floats at the bottom of the board.
    if (ctx.layoutFeedback) {
      const chip = document.createElement('div');
      chip.className = 'cp22-board-status' + (ctx.layoutBusy ? ' is-busy' : ' is-error');
      chip.setAttribute('role', 'status');
      chip.textContent = ctx.layoutFeedback;
      canvas.append(chip);
    }
    const svg = canvas.querySelector('svg');
    decorateBoard(svg, plan, {editable});
    let editor = null;
    const hover = hoverCard(canvas, svg, plan, () => !!editor?.isDragging());
    animateLayout(svg, previous, plan, {editing: !!ctx.layoutEdit});
    editor = attachLayoutEditing(ctx, {root, canvas, svg, plan, s, editable, disabled, hover, rerender: renderGuidePane});
  }

  // Every draw of the circuit pane (also the ones during a drag) settles the dock.
  function renderGuidePane() {
    renderGuidePaneBody();
    ctx.views.syncDock?.();
  }

  return {renderGuidePane};
}
