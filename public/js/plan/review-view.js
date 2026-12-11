// What the chat shows about the circuit plan: the 회로 계획 확인 card under
// the latest reply (기능 수정 / 회로도 생성), the approved plans kept as cards
// in their bubbles, the 선택 다시 열기 button, the recovery notice for an
// interrupted preparation, and the panel over the input (기능 수정 중, or the
// assembly step a question is about).
import {canReviewProposal} from '../domain/planning.mjs';
import {choiceIntro, reviewIntro} from '../domain/choices.mjs';
import {interruptedDetails} from '../domain/detail-recovery.mjs';
import {reviewPartChips, jumperCounts} from '../domain/review-parts.mjs';
import {esc, reducedMotion} from '../ui/dom.js';
import {pinChatDuring} from './chat-pin.js';
import {boardName, plainText} from './labels.js';

const EDIT_PANEL_MS = 240;
const PENCIL = '<svg viewBox="0 0 24 24" fill="currentColor" stroke="none" aria-hidden="true"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zm17.71-10.21a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>';
const PLUS = '<svg class="feather-plus" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
const CLOSE = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

const replyBubbles = () => [...document.querySelectorAll('#chat-history > .chat-message.assistant:not(.is-thinking)')];
const latestReply = () => [...document.querySelectorAll('#chat-history .chat-message.assistant:not(.is-thinking) .message-content')].at(-1);

const planCardHtml = (heading, {title, behavior, chips}) =>
  `<h3 class="cp2-review-heading">${heading}</h3><p class="cp2-review-title">${esc(plainText(title))}</p><h4 class="cp2-review-label">동작</h4><p class="cp2-review-behavior">${esc(plainText(behavior))}</p><h4 class="cp2-review-label">부품</h4>${chips}`;

export function createReviewView(ctx) {
  const {app} = ctx;
  let shownReview = null;

  // The laid-out plan behind the review, when there is one: jumper wires can
  // only be counted once the parts have places on the breadboard.
  function reviewPlan(s, draft) {
    if (s.preparedCircuitPlan && s.preparedCircuitKey === JSON.stringify(draft)) return s.preparedCircuitPlan;
    return draft === s.approvedCircuit ? s.plan : null;
  }

  // 회로도 생성 keeps the review in its bubble as the plan it approved
  // (heading 회로 계획, no buttons): its words and parts, and the bubble's
  // place among the AI replies; drawn again on every render.
  function keepPlanCard(s) {
    const section = ctx.$('cp2-inline-review'), host = section?.closest('.chat-message');
    if (!section || !host) return;
    const draft = s.pendingCircuit || s.approvedCircuit;
    if (!draft) return;
    s.planCards = [...(s.planCards || []), {
      reply: replyBubbles().indexOf(host), title: draft.title || '', behavior: draft.behavior || '', board: boardName(draft.board),
      parts: (draft.parts || []).map(p => ({catalogId: p.catalogId, name: p.name, value: p.value})), counts: jumperCounts(reviewPlan(s, draft)),
    }];
  }

  function renderPlanCards(s) {
    for (const el of document.querySelectorAll('#chat-history .cp2-plan-card')) el.remove();
    const replies = replyBubbles();
    for (const c of s?.planCards || []) {
      const host = replies[c.reply], content = host?.querySelector('.message-content');
      if (!content) continue;
      const card = document.createElement('section');
      card.className = 'cp2-plan-card';
      card.setAttribute('aria-label', '회로 계획');
      card.innerHTML = planCardHtml('회로 계획', {title: c.title, behavior: c.behavior, chips: reviewPartChips({parts: c.parts || []}, c.board || '', {counts: c.counts})});
      host.hidden = false;
      content.append(card);
    }
  }

  function button(text, handler) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn';
    b.textContent = text;
    b.onclick = () => ctx.act(handler);
    return b;
  }

  function renderInlineReview(s) {
    renderPlanCards(s);
    for (const id of ['cp2-inline-review', 'cp2-resume-choices', 'cp2-detail-recovery']) ctx.$(id)?.remove();
    for (const el of document.querySelectorAll('#chat-history .message-content.is-review-only')) el.classList.remove('is-review-only');
    if (!s || ctx.chatController || ctx.detailsController) return;
    if (s.choices?.length) {
      // While the cards are open the reply stays as one short line.
      if (!s.choicesDismissed && !s.draftRecovery) app.chat.compactLatestReply(choiceIntro);
      else if (s.choicesDismissed) {
        const resume = button('선택 다시 열기', () => { s.choicesDismissed = false; ctx.save(); });
        resume.id = 'cp2-resume-choices';
        latestReply()?.append(resume);
      }
      return;
    }
    if (!canReviewProposal(s) && !s.reviewingApproved && !s.draftError) {
      const interrupted = interruptedDetails(s, app.project()?.chatMessages || []);
      if (interrupted) {
        const notice = document.createElement('div');
        notice.id = 'cp2-detail-recovery';
        notice.className = 'cp2-detail-recovery';
        const text = document.createElement('p');
        text.textContent = '선택 카드 준비가 완료되지 않았습니다. 지금까지 답한 내용으로 이어서 준비할 수 있습니다.';
        notice.append(text);
        if (interrupted.error) {
          const reason = document.createElement('p');
          reason.className = 'cp2-detail-error';
          reason.textContent = '실패 원인: ' + interrupted.error;
          notice.append(reason);
        }
        notice.append(button('다시 준비', () => ctx.ctrl.prepareCircuitDetails(s, interrupted.text, interrupted.answer, interrupted.context, ctx.projectId())));
        ctx.$('chat-history').append(notice);
      }
    }
    if (!(canReviewProposal(s) || s.reviewingApproved)) return;
    const draft = s.pendingCircuit || s.approvedCircuit;
    if (!draft) return;
    // An old saved state that folded the review away now means the edit panel is open.
    if (s.reviewDismissed) { s.reviewEditing = true; delete s.reviewDismissed; }
    // One short line stays above the review.
    app.chat.compactLatestReply(reviewIntro);
    const section = document.createElement('section');
    section.id = 'cp2-inline-review';
    section.setAttribute('aria-label', '회로 계획');
    section.innerHTML = planCardHtml('회로 계획 확인', {title: draft.title, behavior: draft.behavior, chips: reviewPartChips(draft, boardName(draft.board), reviewPlan(s, draft))});
    const footer = document.createElement('div');
    footer.className = 'cp2-review-footer';
    // 기능 수정 goes back to the chat to change the request; 회로도 생성 approves it.
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'btn';
    edit.dataset.buttonContent = 'icon';
    edit.setAttribute('aria-label', '기능 수정');
    edit.title = '기능 수정';
    edit.innerHTML = PENCIL;
    edit.disabled = ctx.busy || !!s.reviewEditing;
    edit.onclick = () => { s.reviewEditing = true; ctx.save(); ctx.render(); document.querySelector('#chat-input')?.focus(); };
    const confirm = document.createElement('button');
    confirm.type = 'button';
    confirm.className = 'btn btn-primary';
    confirm.innerHTML = `${PLUS}<span>회로도 생성</span>`;
    confirm.disabled = ctx.busy || !!s.reviewEditing;
    confirm.onclick = () => void ctx.act(() => ctx.ctrl.approveGeneral(true));
    footer.append(edit, confirm);
    section.append(footer);
    const host = latestReply();
    host?.append(section);
    // A plan's review first shown: the chat scrolls to the bottom (again once
    // its pictures have taken their size, and at once if smooth scrolling fell short).
    const key = (ctx.projectId() || '') + '|' + JSON.stringify(draft);
    if (host && key !== shownReview) {
      shownReview = key;
      const history = ctx.$('chat-history'), down = () => history?.scrollTo({top: history.scrollHeight, behavior: 'smooth'});
      requestAnimationFrame(() => requestAnimationFrame(down));
      setTimeout(down, 350);
      setTimeout(() => { if (history && history.scrollHeight - history.clientHeight - history.scrollTop > 2) history.scrollTop = history.scrollHeight; }, 900);
    }
  }

  // The panel tucked behind the top of the chat input: 기능 수정 중 while the
  // user writes a change to the reviewed circuit, or the assembly step the
  // next message asks about. It slides out from behind the input while the
  // chat above shrinks by the same height (margin-top transition in plan.css).
  function renderEditPanel(s) {
    const container = document.querySelector('.chat-input-container');
    if (!container) return;
    const edit = !!s?.reviewEditing && (canReviewProposal(s) || s.reviewingApproved) && !!(s.pendingCircuit || s.approvedCircuit);
    const step = !edit && ctx.attachedStep(), mode = edit ? 'edit' : step ? 'step' : null, on = !!mode;
    const still = reducedMotion();
    let panel = ctx.$('cp2-edit-panel');
    if (panel?.classList.contains('is-closing')) {
      if (!on) return;
      panel._close?.cancel();
      panel._fit?.disconnect();
      panel.remove();
      panel = null;
    }
    if (container.classList.contains('has-cp2-edit-panel') !== on) {
      pinChatDuring(still ? 0 : EDIT_PANEL_MS);
      container.classList.toggle('has-cp2-edit-panel', on);
    }
    if (!on) {
      if (!panel) return;
      if (still) { panel._fit?.disconnect(); panel.remove(); return; }
      panel.classList.add('is-closing');
      panel.querySelector('button').disabled = true;
      panel._close = panel.animate([{transform: 'translateY(0)', opacity: 1}, {transform: 'translateY(100%)', opacity: 0}], {duration: EDIT_PANEL_MS, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'forwards'});
      const gone = () => { if (!panel.isConnected || !panel.classList.contains('is-closing')) return; panel._fit?.disconnect(); panel.remove(); };
      panel._close.onfinish = gone;
      setTimeout(gone, EDIT_PANEL_MS + 120);
      return;
    }
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'cp2-edit-panel';
      panel.className = 'cp2-edit-panel';
      panel.setAttribute('role', 'status');
      const label = document.createElement('span');
      label.className = 'cp2-edit-panel-label';
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'cp2-edit-panel-close';
      close.innerHTML = CLOSE;
      close.onclick = () => {
        if (panel.dataset.mode === 'step') { ctx.chatStep = null; ctx.render(); return; }
        const t = ctx.state();
        if (!t) return;
        t.reviewEditing = false;
        ctx.save();
        ctx.render();
      };
      panel.append(label, close);
      container.prepend(panel);
      // Only as wide as the input: the send button beside it must not be covered.
      const input = document.querySelector('#chat-input');
      const fit = () => {
        if (!panel.isConnected) { panel._fit?.disconnect(); return; }
        const c = container.getBoundingClientRect(), i = input.getBoundingClientRect();
        panel.style.setProperty('--cp2-edit-panel-right', Math.max(0, c.right - i.right) + 'px');
      };
      if (input) { panel._fit = new ResizeObserver(fit); panel._fit.observe(input); panel._fit.observe(container); fit(); }
      if (!still) panel.animate([{transform: 'translateY(100%)', opacity: 0}, {transform: 'translateY(0)', opacity: 1}], {duration: EDIT_PANEL_MS, easing: 'cubic-bezier(.2,.8,.2,1)'});
    }
    if (panel.dataset.mode !== mode || panel._step !== step) {
      panel.dataset.mode = mode;
      panel._step = step;
      const label = panel.querySelector('.cp2-edit-panel-label'), close = panel.querySelector('button');
      if (mode === 'edit') { label.textContent = '기능 수정 중'; close.setAttribute('aria-label', '기능 수정 닫기'); }
      else { label.textContent = `${step.stage.number}단계 ${step.stage.title}`; close.setAttribute('aria-label', '단계 질문 취소'); }
    }
    panel.querySelector('button').disabled = ctx.busy || !!ctx.chatController;
  }

  return {renderInlineReview, renderEditPanel, keepPlanCard};
}
