// The chat panel: installs `app.chat` (see docs/rewrite/ARCHITECTURE.md §2.8).
// The planning feature owns what is said; this module owns the bubbles, the
// streamed reply, the input with its part mentions, copy and voice input.
import {MAX_CHAT_MESSAGES} from '../core/store.js';
import {createHistory} from './history.js';
import {typeIn, typeMore, typedSoFar} from './typing.js';
import {createComposer} from './composer.js';
import {createSlashMenu} from './slash.js';
import {findPart} from './parts.js';
import {installChatCopy} from './copy.js';
import {installVoiceInput} from './voice.js';

const DEFAULT_PLACEHOLDER = '바꾸고 싶은 내용을 알려 주세요';
// While a streamed reply is this close to the bottom, the list follows it.
const FOLLOW_PX = 180;

// Messages as stored: {role, text, mode:'code', presentation?}; empty texts dropped, the last 120 kept.
function normalizeMessages(messages) {
  const out = [];
  for (const item of Array.isArray(messages) ? messages : []) {
    if (!item || typeof item !== 'object') continue;
    const text = String(item.text || '');
    if (!text) continue;
    const msg = {role: item.role === 'assistant' ? 'assistant' : 'user', text, mode: 'code'};
    if (item.presentation === 'warning' || item.presentation === 'system') msg.presentation = item.presentation;
    out.push(msg);
  }
  return out.slice(-MAX_CHAT_MESSAGES);
}

export function installChat(app) {
  const historyEl = document.getElementById('chat-history');
  const input = document.getElementById('chat-input');
  const sendBtn = document.getElementById('btn-send');
  const container = input.closest('.chat-input-container');
  const history = createHistory(historyEl);

  let handler = {send: null, lockReason: null, placeholder: null};
  let sending = false;
  let composing = false;

  const parts = () => app.parts?.list() || [];
  const lockReason = () => String(handler.lockReason?.() || '');
  const locked = () => !!lockReason();
  const projectId = () => app.project()?.id;

  const composer = createComposer({input, parts, locked});
  const slash = createSlashMenu({
    input, composer, parts, locked,
    onChange: () => updateSendAvailability(),
    focusParts: ids => app.emit('parts-focus', ids),
  });

  function messages() {
    return app.project()?.chatMessages || [];
  }

  function store(message) {
    const project = app.project();
    if (!project) return;
    project.chatMessages = normalizeMessages([...(project.chatMessages || []), message]);
    app.save();
  }

  const onTyped = () => app.emit('typed');

  // --- input state ---

  function updateSendAvailability() {
    const empty = composer.syncEmpty({clean: true});
    sendBtn.disabled = sending || locked() || empty;
    sendBtn.classList.remove('hidden');
    sendBtn.classList.toggle('is-send-hidden', empty);
    sendBtn.setAttribute('aria-hidden', String(empty));
    sendBtn.tabIndex = empty ? -1 : 0;
  }

  function updateLockState() {
    const isLocked = locked();
    input.setAttribute('data-placeholder', handler.placeholder?.() || DEFAULT_PLACEHOLDER);
    composer.syncEmpty();
    input.setAttribute('contenteditable', isLocked ? 'false' : 'true');
    input.setAttribute('aria-disabled', isLocked ? 'true' : 'false');
    input.classList.toggle('is-chat-input-locked', isLocked);
    container?.classList.toggle('is-chat-input-locked', isLocked);
    if (isLocked) {
      slash.close();
      if (document.activeElement === input) input.blur();
    }
  }

  function refresh() {
    updateLockState();
    updateSendAvailability();
  }

  function clearInput() {
    composer.clear();
    updateSendAvailability();
  }

  // --- sending ---

  async function send() {
    if (!handler.send || sending || composing || locked()) return;
    const text = composer.plainText().trim();
    if (!text) return;
    const context = {chips: composer.chipIds()};
    clearInput();
    slash.close();
    sending = true;
    updateSendAvailability();
    const id = projectId();
    try {
      await handler.send(text, context);
    } catch (error) {
      if (projectId() === id) say('assistant', error?.message || String(error));
    } finally {
      sending = false;
      updateSendAvailability();
    }
  }

  // --- messages ---

  function say(role, text, presentation = null) {
    history.add(role, text, {presentation});
    if (role === 'assistant') typeIn(history.lastAssistant(), 0, onTyped);
    store({role, text, mode: 'code', presentation});
  }

  // A reply that streams into a bubble showing three bouncing dots until the first text.
  function beginReply() {
    const id = `cp2-reply-${Date.now()}`;
    const owner = projectId();
    history.add('assistant', '...', {id});
    let text = '';
    let finished = false;
    const current = () => !finished && projectId() === owner;
    return {
      update(value) {
        if (!current()) return;
        text = value;
        const el = document.getElementById(id);
        if (!el) return;
        const content = el.querySelector('.message-content');
        if (el.classList.contains('is-thinking')) content.textContent = '';
        el.classList.remove('is-thinking');
        el.classList.add('cp2-streaming');
        el.setAttribute('aria-busy', 'true');
        typeMore(el, content, value);
        content.style.whiteSpace = 'pre-wrap';
        if (historyEl.scrollHeight - historyEl.scrollTop - historyEl.clientHeight < FOLLOW_PX) history.scrollToBottom();
      },
      finish(value = text) {
        if (!current()) return;
        finished = true;
        const el = document.getElementById(id);
        if (el) {
          el.classList.remove('cp2-streaming', 'is-thinking');
          el.removeAttribute('aria-busy');
          el.querySelector('.message-content').style.whiteSpace = '';
          // Characters not yet shown while streaming keep coming in the final text.
          const shown = el._typing ? typedSoFar(el) : 0;
          history.finish(el, value);
          typeIn(el, shown, onTyped);
        }
        store({role: 'assistant', text: value, mode: 'code'});
      },
      remove() {
        finished = true;
        document.getElementById(id)?.remove();
      },
    };
  }

  // Rewrites the latest assistant message (text and bubble); an empty result removes both.
  function compactLatestReply(transform) {
    const project = app.project();
    const list = project?.chatMessages || [];
    const last = list.at(-1);
    if (last?.role !== 'assistant') return;
    const value = transform(last.text);
    if (value === last.text) return;
    const el = history.lastAssistant(':not(.is-thinking)');
    if (!el) return;
    if (!value.trim()) {
      el.remove();
      list.pop();
      app.save();
      return;
    }
    const shown = typedSoFar(el);
    history.finish(el, value);
    if (shown !== Infinity) typeIn(el, shown, onTyped);
    last.text = value;
    app.save();
  }

  // Redraws the list from the open project (no animation).
  function render() {
    history.clear();
    const project = app.project();
    const list = normalizeMessages(project?.chatMessages);
    if (project) project.chatMessages = list;
    history.showGuide(list.length === 0);
    for (const msg of list) history.add(msg.role, msg.text, {animate: false, presentation: msg.presentation});
    history.scheduleFade();
  }

  // Mention chips for these plan parts at the caret; the chat is asked to open so they can be seen.
  function insertParts(ids) {
    const list = parts();
    const chosen = (Array.isArray(ids) ? ids : [ids]).map(id => findPart(list, id)).filter(Boolean);
    slash.close();
    if (!composer.insertParts(chosen)) return false;
    updateSendAvailability();
    app.emit('chat-open');
    return true;
  }

  function setHandler(next = {}) {
    handler = {send: next.send || null, lockReason: next.lockReason || null, placeholder: next.placeholder || null};
    refresh();
  }

  // --- events ---

  input.addEventListener('compositionstart', () => { composing = true; });
  input.addEventListener('compositionend', () => { composing = false; });
  input.addEventListener('keydown', event => {
    if (event.isComposing || event.keyCode === 229 || composing) return;
    if (slash.onKeyDown(event)) return;
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void send();
    }
  });
  input.addEventListener('input', () => {
    composer.removeGapsBetweenChips();
    slash.onInput();
    updateSendAvailability();
    history.scheduleFade();
  });
  input.addEventListener('paste', event => composer.pastePlain(event));
  input.addEventListener('click', event => slash.onInputClick(event));
  document.addEventListener('selectionchange', () => composer.highlightSelectedChips());
  sendBtn.addEventListener('click', () => { if (!composing) void send(); });

  app.on('project-changed', () => {
    clearInput();
    slash.close();
    render();
    refresh();
  });

  installChatCopy(historyEl);
  installVoiceInput({toast: text => app.toast(text), refreshSend: updateSendAvailability});

  app.chat = {
    say, beginReply, compactLatestReply, refresh, insertParts, setHandler,
    messages, render, scrollToBottom: history.scrollToBottom,
  };
  render();
  refresh();
  return app.chat;
}
