// AI text appears a character at a time. The finished text is laid out at once
// (the bubble keeps its size) and each character fades in, out of a slight blur,
// after the one before it. `el._typing` remembers the pace, so a re-render (the
// final Markdown after streaming, or a shortened reply) carries on from what is
// already shown.
import {reducedMotion} from '../ui/dom.js';

const TYPE_MS = 16;
const TYPE_MAX_MS = 1600;
// Text inside these is shown at once.
const SKIP = 'pre, code, button, .cp2-type-ch, #cp2-inline-review, .cp2-plan-card';

// How many characters of the bubble are visible by now (Infinity when not typing).
export function typedSoFar(el, now = performance.now()) {
  const t = el?._typing;
  return t ? Math.max(0, t.shown + Math.floor((now - t.at) / t.step)) : Infinity;
}

function charSpan(ch, delay) {
  const span = document.createElement('span');
  span.className = 'cp2-type-ch';
  span.style.animationDelay = `${Math.round(delay)}ms`;
  span.textContent = ch;
  return span;
}

// Wraps every not-yet-shown character of the bubble in a delayed fade-in span.
// `onDone` runs once all characters are in and the spans are plain text again.
export function typeIn(el, shown = 0, onDone = null) {
  const content = el?.querySelector('.message-content');
  if (!content || reducedMotion()) return;
  clearTimeout(el._typingDone);
  const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT, {
    acceptNode: node => node.parentElement?.closest(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  const total = nodes.reduce((n, node) => n + node.data.length, 0);
  const left = Math.max(0, total - shown);
  if (!left) { delete el._typing; return; }
  const step = Math.max(4, Math.min(TYPE_MS, TYPE_MAX_MS / left));
  let i = 0;
  for (const node of nodes) {
    const frag = document.createDocumentFragment();
    for (const ch of node.data) {
      if (i < shown || !ch.trim()) frag.append(ch);
      else frag.append(charSpan(ch, (i - shown) * step));
      i++;
    }
    node.replaceWith(frag);
  }
  el._typing = {shown, at: performance.now(), step};
  el._typingDone = setTimeout(() => {
    delete el._typing;
    for (const span of content.querySelectorAll('.cp2-type-ch')) span.replaceWith(span.textContent);
    content.normalize();
    onDone?.();
  }, left * step + 520);
}

// Streaming: only the characters that just arrived are added, each after the last.
export function typeMore(el, content, value) {
  const prev = content.textContent;
  if (reducedMotion() || !value.startsWith(prev)) { content.textContent = value; return; }
  const now = performance.now();
  const t = el._typing || (el._typing = {shown: 0, at: now, step: TYPE_MS});
  let next = Math.max(now, t.at + (prev.length - t.shown) * t.step);
  for (const ch of value.slice(prev.length)) {
    if (!ch.trim()) { content.append(ch); continue; }
    content.append(charSpan(ch, next - now));
    next += t.step;
  }
  // Keep the pace measured from now, as typedSoFar expects.
  el._typing = {shown: value.length - Math.ceil((next - now) / t.step), at: now, step: t.step};
}
