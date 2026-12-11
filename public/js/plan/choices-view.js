// The choice cards over the chat input: one question at a time, its options
// with pictures, a 기타 answer, and 이전 / 다음 / 선택 완료. The last card
// sends all answers as one chat message.
import {choiceSubmission, choicesOpen, optionPresentation, OTHER_LIMIT, isBehaviorQuestion} from '../domain/choices.mjs';
import {refreshButtonChoice} from '../domain/button-configuration.mjs';
import {keyRoleLines} from '../domain/option-roles.mjs';
import {diagram, boardDiagram, layoutDiagram, layoutKind, partsDiagram, ledsInText, isPartQuestion, noOnboardResistors} from '../domain/catalog.mjs';
import {esc, reducedMotion} from '../ui/dom.js';
import {polarityOf, rgbVariant} from './labels.js';

export const ICON = {
  check: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  close: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  left: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6"/></svg>',
  right: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>',
  undo: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>',
};

// The board question's own wording.
const BOARD_SUBTITLE = '회로에 연결된 부품을 움직이게 하는 컴퓨터 장치입니다.';
const BOARD_OTHER = '가지고 있는 아두이노 보드의 특징을 입력해 주세요.';
const EASE = 'cubic-bezier(.2,.8,.2,1)';

// Polarity options about an RGB LED often come without a part id (the question
// names the part): that part is drawn with the common leg marked; options
// without a polarity (잘 모르겠음) get no picture.
function inferredPartArt(choice, option) {
  const q = `${choice.question || ''} ${choice.subtitle || ''}`;
  if (!/RGB/i.test(q)) return '';
  const variant = polarityOf(option, true);
  if (!variant) return '';
  return diagram(/모듈|module/i.test(q + ' ' + option.label) ? 'rgb-led-module' : 'rgb-led', {variant});
}

// Parts, Arduino boards (named in the option title) and LED layouts get a drawing.
function optionArt(choice, option, title) {
  const words = `${choice.question} ${choice.subtitle || ''}`;
  return option.catalogId ? diagram(option.catalogId, {variant: rgbVariant(option), resistors: !noOnboardResistors(option)})
    : boardDiagram(title, {mark: true}) || layoutDiagram(option.id)
    || (/배치|layout/i.test(words) ? layoutDiagram(layoutKind(title)) : '')
    || inferredPartArt(choice, option)
    || (isPartQuestion(words) ? partsDiagram(ledsInText(title)) : '');
}

// The card appears from below; a change of its size eases.
function animateChoiceResize(root, previousHeight) {
  root._choiceResize?.cancel();
  if (root.hidden || reducedMotion()) return;
  if (!previousHeight) {
    root._choiceResize = root.animate([{opacity: 0, transform: 'translateY(18px) scale(.98)'}, {opacity: 1, transform: 'translateY(0) scale(1)'}], {duration: 260, easing: EASE});
    return;
  }
  const height = root.getBoundingClientRect().height;
  if (Math.abs(height - previousHeight) < 1) return;
  root._choiceResize = root.animate([{height: previousHeight + 'px'}, {height: height + 'px'}], {duration: 220, easing: EASE});
}

// The 기타 answer box opens and closes with its height.
function toggleOtherComposer(el, open, editor) {
  if (!el._transition && el.hidden === !open) return;
  const current = el.getBoundingClientRect().height;
  el._transition?.cancel();
  el.inert = !open;
  if (reducedMotion()) { el.hidden = !open; if (open) editor.focus(); return; }
  el.hidden = false;
  el.inert = !open;
  const height = el.getBoundingClientRect().height;
  const collapsed = {height: '0px', opacity: 0, paddingTop: '0px', paddingBottom: '0px', marginTop: '0px', borderTopWidth: '0px', borderBottomWidth: '0px', overflow: 'hidden'};
  const expanded = {height: height + 'px', opacity: 1, paddingTop: '12px', paddingBottom: '9px', marginTop: '12px', borderTopWidth: '1px', borderBottomWidth: '1px', overflow: 'hidden'};
  const animation = el.animate(open ? [collapsed, expanded] : [{...expanded, height: current + 'px'}, collapsed], {duration: 220, easing: EASE});
  el._transition = animation;
  animation.finished.then(() => {
    if (el._transition !== animation) return;
    el.hidden = !open;
    el._transition = null;
    if (open) { editor.focus({preventScroll: true}); el.scrollIntoView({block: 'nearest', behavior: 'smooth'}); }
  }, () => {});
}

export function createChoicesView(ctx) {
  const {app} = ctx;

  function ensureRoot() {
    let root = ctx.$('cp2-part-choices');
    if (!root) {
      root = document.createElement('section');
      root.id = 'cp2-part-choices';
      root.hidden = true;
      root.setAttribute('aria-label', '질문 답변');
      document.querySelector('.chat-history-frame')?.append(root);
    }
    return root;
  }

  function renderChoices() {
    const root = ensureRoot();
    const previousHeight = root.hidden ? 0 : root.getBoundingClientRect().height;
    const s = ctx.state();
    root.replaceChildren();
    root.hidden = !choicesOpen(s);
    if (root.hidden) return;
    const locked = ctx.busy || !!ctx.chatController;
    s.choiceAnswers ||= {};
    const index = Math.max(0, Math.min(s.choiceIndex || 0, s.choices.length - 1)), choice = s.choices[index], last = index === s.choices.length - 1;
    refreshButtonChoice(choice, s.circuitDraft?.board);
    const form = document.createElement('form');
    form.className = 'cp2-question-form';
    form.id = 'cp2-choice-form';
    // The header keeps the title and subtitle beside the collapse button, so
    // a collapsed card still says what it asks. The board question explains what a board is.
    const boardChoice = choice.options.some(o => !o.catalogId && boardDiagram(optionPresentation(o).title));
    const subtitle = boardChoice ? BOARD_SUBTITLE : choice.subtitle;
    const header = document.createElement('div');
    header.className = 'cp2-choice-header';
    header.innerHTML = `<div class="cp2-choice-heading"><h3 class="cp2-choice-title" id="cp2-choice-title">${esc(choice.question)}</h3>${subtitle ? `<p class="cp2-question-sub">${esc(subtitle)}</p>` : ''}</div>`;
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'cp2-choice-toggle';
    toggle.setAttribute('aria-controls', form.id);
    const updateCollapse = () => {
      const collapsed = !!s.choicesCollapsed;
      form.hidden = collapsed;
      toggle.setAttribute('aria-expanded', String(!collapsed));
      toggle.setAttribute('aria-label', collapsed ? '선택지 펼치기' : '선택지 접기');
      toggle.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${collapsed ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'}"/></svg>`;
    };
    toggle.onclick = () => {
      const height = root.getBoundingClientRect().height;
      s.choicesCollapsed = !s.choicesCollapsed;
      updateCollapse();
      animateChoiceResize(root, height);
      ctx.save();
    };
    header.append(toggle);
    root.append(header);
    updateCollapse();

    const submit = document.createElement('button');
    submit.type = 'submit';
    submit.className = 'btn btn-primary cp2-nav-next';
    submit.innerHTML = last ? ICON.check : ICON.right;
    submit.setAttribute('aria-label', last ? '선택 완료' : '다음 질문');
    const refresh = () => {
      try { choiceSubmission(last ? s.choices : [choice], s.choiceAnswers); submit.disabled = locked; } catch { submit.disabled = true; }
    };

    // The options scroll in their own list between the title and the buttons
    // (a fieldset does not clip what overflows it, so it only groups).
    const group = document.createElement('fieldset'), list = document.createElement('div'), row = document.createElement('div');
    group.setAttribute('aria-labelledby', 'cp2-choice-title');
    list.className = 'cp2-choice-list';
    row.className = 'cp2-question-options';
    list.append(row);
    group.append(list);
    const custom = document.createElement('div');
    custom.className = 'cp2-other-composer';
    custom.hidden = s.choiceAnswers[choice.id]?.optionId !== 'other';
    const editor = document.createElement('div');
    editor.className = 'cp2-other-answer';
    editor.contentEditable = locked ? 'false' : 'plaintext-only';
    editor.setAttribute('role', 'textbox');
    editor.setAttribute('aria-multiline', 'true');
    editor.setAttribute('aria-label', choice.question + ', 기타 답변');
    editor.dataset.placeholder = boardChoice ? BOARD_OTHER : '원하는 내용을 직접 입력해 주세요.';
    editor.textContent = s.choiceAnswers[choice.id]?.text || '';
    const count = document.createElement('span');
    count.className = 'cp2-other-count';
    custom.append(editor, count);
    const readText = () => editor.innerText.replace(/\r/g, '');
    const updateCustom = () => {
      const text = readText();
      editor.dataset.empty = String(!text.trim());
      count.textContent = `${text.length} / ${OTHER_LIMIT}`;
      count.classList.toggle('is-over-limit', text.length > OTHER_LIMIT);
    };
    updateCustom();
    for (const option of [...choice.options, {id: 'other', label: '기타'}]) {
      const label = document.createElement('label');
      label.className = 'cp2-answer-option';
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'cp2-' + choice.id;
      radio.value = option.id;
      radio.checked = s.choiceAnswers[choice.id]?.optionId === option.id;
      radio.disabled = locked;
      const view = optionPresentation(option);
      const content = document.createElement('span');
      content.className = 'cp2-option-copy';
      // The 추천 tag sits in the item's top-right corner.
      if (view.recommended) {
        label.classList.add('is-recommended');
        const tag = document.createElement('span');
        tag.className = 'cp2-recommendation-chip';
        tag.textContent = '추천';
        label.append(tag);
      }
      const art = optionArt(choice, option, view.title);
      if (art) content.classList.add('has-art');
      // Behaviour questions list what each part does, one line each.
      const roles = isBehaviorQuestion(choice.question, choice.options) ? keyRoleLines(view.controls) : [];
      const rolesHtml = roles.length ? `<span class="cp2-option-roles">${roles.map(r => `<span class="cp2-role"><span class="cp2-role-art">${r.partId ? diagram(r.partId) : ''}</span><b>${esc(r.name)}</b><span class="cp2-role-action">${esc(r.action)}</span></span>`).join('')}</span>` : '';
      content.innerHTML = `<span class="cp2-option-text"><span class="cp2-option-heading"><strong>${esc(view.title)}</strong></span>${option.description ? `<small>${esc(option.description)}</small>` : ''}${rolesHtml}</span>${art ? `<span class="cp2-option-art">${art}</span>` : ''}`;
      radio.onchange = () => {
        s.choiceAnswers[choice.id] = {optionId: option.id, text: readText()};
        toggleOtherComposer(custom, option.id === 'other', editor);
        ctx.save();
        refresh();
      };
      label.prepend(radio, content);
      if (option.id === 'other') { label.classList.add('cp2-other-option'); list.append(label); } else row.append(label);
    }
    editor.oninput = () => {
      s.choiceAnswers[choice.id] = {optionId: 'other', text: readText()};
      updateCustom();
      ctx.save();
      refresh();
    };
    editor.onkeydown = event => event.stopPropagation();
    list.append(custom);
    form.append(group);

    const footer = document.createElement('div');
    footer.className = 'cp2-question-footer';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'btn cp2-choice-cancel';
    cancel.innerHTML = ICON.close;
    cancel.setAttribute('aria-label', '취소');
    cancel.disabled = locked;
    cancel.onclick = () => {
      s.choicesDismissed = true;
      ctx.save();
      ctx.render();
      document.querySelector('#chat-input')?.focus();
    };
    const previous = document.createElement('button');
    previous.type = 'button';
    previous.className = 'btn cp2-nav-prev';
    previous.innerHTML = ICON.left;
    previous.setAttribute('aria-label', '이전 질문');
    previous.disabled = locked;
    previous.onclick = () => { s.choiceIndex = index - 1; ctx.save(); renderChoices(); };
    footer.append(cancel);
    if (index > 0) footer.append(previous);
    footer.append(submit);
    form.append(footer);
    form.onsubmit = event => {
      event.preventDefault();
      if (submit.disabled) return;
      if (!last) { s.choiceIndex = index + 1; ctx.save(); renderChoices(); return; }
      const submission = choiceSubmission(s.choices, s.choiceAnswers);
      void ctx.ctrl.chat(submission.text, {clarificationAnswers: submission.selections}).catch(e => app.toast(e.message));
    };
    root.append(form);
    refresh();
    animateChoiceResize(root, previousHeight);
  }

  return {renderChoices, ensureRoot};
}
