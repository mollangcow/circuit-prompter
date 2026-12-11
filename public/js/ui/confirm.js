// In-app dialogs instead of the browser's confirm() and prompt().
// Both open with the backdrop fading in and the card rising slightly, close the
// same way backwards, and answer once the card is gone.
import {esc, reducedMotion} from './dom.js';

const EASE_IN = 'cubic-bezier(.2,.8,.2,1)';

function animate(backdrop, card, reverse) {
  if (reducedMotion()) return null;
  const direction = reverse ? 'reverse' : 'normal';
  return [
    backdrop.animate([{opacity: 0}, {opacity: 1}], {duration: reverse ? 160 : 200, easing: reverse ? 'ease-in' : 'ease-out', direction, fill: 'both'}),
    card.animate([{opacity: 0, transform: 'translateY(10px) scale(.96)'}, {opacity: 1, transform: 'none'}],
      {duration: reverse ? 160 : 240, easing: reverse ? 'cubic-bezier(.4,0,1,1)' : EASE_IN, direction, fill: 'both'}),
  ];
}

// Builds the backdrop and card, wires Escape and focus cycling, and returns
// {backdrop, card, finish(value)}; `finish` closes once and calls `resolve`.
function openDialog(html, short, resolve, {cancelValue, place}) {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `<div class="modal glass-panel${short ? ' cp22-confirm-short' : ''}" role="dialog" aria-modal="true" aria-labelledby="cp22-confirm-title">${html}</div>`;
  const card = backdrop.firstElementChild;
  const previous = document.activeElement;
  let closing = false;
  const finish = value => {
    if (closing) return;
    closing = true;
    backdrop.style.pointerEvents = 'none';
    const done = () => {
      if (!backdrop.isConnected) return;
      backdrop.remove();
      previous?.focus?.();
      resolve(value);
    };
    const animations = animate(backdrop, card, true);
    if (!animations) return done();
    Promise.all(animations.map(a => a.finished)).then(done, done);
    setTimeout(done, 400);
  };
  backdrop.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      finish(cancelValue);
    }
    if (event.key === 'Tab') {
      const focusable = [...card.querySelectorAll('button:not(:disabled), input')];
      if (!focusable.length) return;
      event.preventDefault();
      const step = event.shiftKey ? -1 : 1;
      const index = focusable.indexOf(document.activeElement);
      focusable[(index + step + focusable.length) % focusable.length].focus();
    }
  });
  document.body.append(backdrop);
  place?.(backdrop, card);
  animate(backdrop, card, false);
  return {backdrop, card, finish};
}

const footer = (cancel, ok, danger, okAttrs = '') =>
  `<div class="modal-footer">${cancel ? `<button class="btn" type="button" data-cancel>${esc(cancel)}</button>` : ''}` +
  `<button class="btn ${danger ? 'cp22-btn-red' : 'btn-primary'}" type="${okAttrs ? 'submit' : 'button'}" data-accept ${okAttrs}>${esc(ok)}</button></div>`;

// A sentence as paragraph text: escaped, line breaks kept.
const paragraph = text => `<p>${esc(text).replace(/\n/g, '<br>')}</p>`;

// confirmDialog({title, text, body, ok, cancel, danger, place}) → Promise<boolean>.
// Without a title it is a short notice: the sentence and the buttons.
// `text` is plain text; `body` is trusted HTML for callers that need lists.
// `place(backdrop, card)` may position the card (for example above a toolbar).
// The same question asked again while its dialog is open (a double press)
// gets the open dialog's answer instead of a second dialog on top.
const openQuestions = new Map();

export function confirmDialog(options = {}) {
  const key = JSON.stringify([options.title, options.text, options.body, options.ok, options.cancel]);
  if (!openQuestions.has(key)) openQuestions.set(key, askConfirm(options).finally(() => openQuestions.delete(key)));
  return openQuestions.get(key);
}

function askConfirm({title = '', text = '', body = '', ok = '확인', cancel = '취소', danger = false, place = null} = {}) {
  return new Promise(resolve => {
    const content = body || paragraph(text);
    const html = (title ? `<div class="modal-header"><h3 id="cp22-confirm-title">${esc(title)}</h3></div>` : '') +
      `<div class="modal-body">${title ? content : `<div id="cp22-confirm-title">${content}</div>`}${footer(cancel, ok, danger)}</div>`;
    const {card, finish} = openDialog(html, !title, resolve, {cancelValue: false, place});
    const no = card.querySelector('[data-cancel]');
    if (no) no.onclick = () => finish(false);
    card.querySelector('[data-accept]').onclick = () => finish(true);
    (no || card.querySelector('[data-accept]')).focus();
  });
}

// promptDialog({title, label, value, placeholder, maxLength, ok, cancel}) →
// Promise<string|null>: the trimmed text, or null when cancelled. The OK button
// works only while the field holds text; Enter submits except during IME composition.
export function promptDialog({title = '', label = '', value = '', placeholder = '', maxLength = 0, ok = '확인', cancel = '취소', place = null} = {}) {
  return new Promise(resolve => {
    const limit = maxLength > 0 ? ` maxlength="${Number(maxLength)}"` : '';
    const html = `<div class="modal-header"><h3 id="cp22-confirm-title">${esc(title)}</h3></div>` +
      `<form class="modal-body" novalidate><div class="form-group">` +
      `<label for="cp22-prompt-input"${label ? '' : ' class="cp22-sr-only"'}>${esc(label || title)}</label>` +
      `<input type="text" id="cp22-prompt-input" autocomplete="off" spellcheck="false" placeholder="${esc(placeholder)}"${limit}></div>` +
      `${footer(cancel, ok, false, 'disabled')}</form>`;
    const {card, finish} = openDialog(html, false, resolve, {cancelValue: null, place});
    const form = card.querySelector('form');
    const input = card.querySelector('input');
    const accept = card.querySelector('[data-accept]');
    let composing = false;
    const refresh = () => { accept.disabled = !input.value.trim(); };
    input.value = value;
    refresh();
    input.addEventListener('input', refresh);
    input.addEventListener('compositionstart', () => { composing = true; });
    input.addEventListener('compositionend', () => { composing = false; refresh(); });
    input.addEventListener('keydown', event => {
      if (event.key === 'Enter' && (event.isComposing || event.keyCode === 229 || composing)) event.preventDefault();
    });
    form.addEventListener('submit', event => {
      event.preventDefault();
      const text = input.value.trim();
      if (text) finish(text);
    });
    card.querySelector('[data-cancel]').onclick = () => finish(null);
    input.focus();
    input.select();
  });
}

export function installConfirm(app) {
  app.confirm = confirmDialog;
  app.prompt = promptDialog;
}
