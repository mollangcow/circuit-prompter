// The message list (#chat-history): bubbles, the empty-state guide, scrolling,
// the top/bottom fade classes and the entry animation of a new bubble.
import {icons, reducedMotion} from '../ui/dom.js';
import {assistantHtml, userHtml, THINKING_HTML, isThinkingText} from './markdown.js';

const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';

export function createHistory(history) {
  // The guide stays in the DOM (the planning feature fills it); it is only hidden.
  const guide = document.getElementById('chat-mode-guide');
  let fadeFrame = 0;

  function updateFade() {
    const maxScrollTop = Math.max(0, history.scrollHeight - history.clientHeight);
    const scrollable = maxScrollTop > 1;
    history.classList.toggle('is-scrollable', scrollable);
    history.classList.toggle('is-scroll-top', !scrollable || history.scrollTop <= 1);
    history.classList.toggle('is-scroll-bottom', !scrollable || history.scrollTop >= maxScrollTop - 1);
  }

  function scheduleFade() {
    cancelAnimationFrame(fadeFrame);
    fadeFrame = requestAnimationFrame(() => { fadeFrame = 0; updateFade(); });
  }

  function scrollToBottom() {
    history.scrollTop = history.scrollHeight;
    requestAnimationFrame(() => { history.scrollTop = history.scrollHeight; updateFade(); });
  }

  function showGuide(show) {
    history.classList.toggle('has-empty-state', !!show);
    if (guide) {
      guide.hidden = !show;
      if (show && history.firstElementChild !== guide) history.prepend(guide);
    }
    scheduleFade();
  }

  const bubbles = () => [...history.children].filter(child => child.classList.contains('chat-message'));

  function capturePositions() {
    return new Map(bubbles().map(child => [child, child.getBoundingClientRect().top]));
  }

  // The new bubble's content and avatar rise in, one just after the other.
  function animateEntry(msg) {
    if (reducedMotion()) return;
    [msg.querySelector('.message-content'), msg.querySelector('.avatar')].filter(Boolean).forEach((node, i) => {
      node.animate([
        {opacity: 0, transform: 'translate3d(0, 30px, 0)'},
        {opacity: 1, transform: 'translate3d(0, -2px, 0)', offset: 0.72},
        {opacity: 1, transform: 'translate3d(0, 0, 0)'},
      ], {duration: 460, delay: i * 34, easing: EASE, fill: 'both'});
    });
  }

  // FLIP: bubbles that moved because of the new one slide from where they were.
  function animateLayout(previous, msg) {
    if (reducedMotion()) return;
    requestAnimationFrame(() => {
      for (const child of bubbles()) {
        const before = previous.get(child);
        if (!Number.isFinite(before) || child === msg) continue;
        const deltaY = before - child.getBoundingClientRect().top;
        if (Math.abs(deltaY) < 0.5) continue;
        child.animate([{transform: `translate3d(0, ${deltaY}px, 0)`}, {transform: 'translate3d(0, 0, 0)'}],
          {duration: 420, easing: EASE, fill: 'both'});
      }
      animateEntry(msg);
    });
  }

  // Appends a bubble. Returns its element.
  function add(role, text, {id = null, animate = true, presentation = null} = {}) {
    showGuide(false);
    const thinking = isThinkingText(role, text);
    const msg = document.createElement('div');
    msg.className = ['chat-message', role === 'user' ? 'user' : 'assistant', thinking ? 'is-thinking' : ''].filter(Boolean).join(' ');
    if (presentation === 'warning' || presentation === 'system') msg.classList.add('is-system-message', `is-${presentation}`);
    if (thinking) msg.setAttribute('aria-busy', 'true');
    if (id) msg.id = id;
    msg.innerHTML = role === 'user'
      ? `<div class="avatar"><i data-feather="user"></i></div><div class="message-flow"><div class="message-content">${userHtml(text)}</div></div>`
      : `<div class="avatar"><i data-feather="cpu"></i></div><div class="message-content">${thinking ? THINKING_HTML : assistantHtml(text)}</div>`;
    const previous = animate ? capturePositions() : null;
    history.append(msg);
    icons(msg);
    history.scrollTop = history.scrollHeight;
    if (animate) animateLayout(previous, msg);
    else requestAnimationFrame(() => { history.scrollTop = history.scrollHeight; updateFade(); });
    scheduleFade();
    return msg;
  }

  // Re-renders an assistant bubble with its final Markdown.
  function finish(msg, text) {
    const content = msg?.querySelector('.message-content');
    if (!content) return;
    msg.classList.remove('is-thinking');
    msg.removeAttribute('aria-busy');
    content.innerHTML = assistantHtml(text);
    scrollToBottom();
    scheduleFade();
  }

  // Removes every bubble (and anything else other modules put in the list), keeps the guide.
  function clear() {
    for (const child of [...history.children]) if (child !== guide) child.remove();
  }

  const lastAssistant = (selector = '') => [...history.querySelectorAll(`.chat-message.assistant${selector}`)].at(-1) || null;

  history.addEventListener('scroll', updateFade, {passive: true});
  window.addEventListener('resize', scheduleFade, {passive: true});

  return {add, finish, clear, showGuide, scrollToBottom, scheduleFade, lastAssistant};
}
