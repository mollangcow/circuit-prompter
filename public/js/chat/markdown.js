// HTML for a chat bubble's content: assistant text is Markdown (window.marked),
// user text is plain text. Markdown output is sanitized because the text comes
// from the AI and is inserted as HTML.
import {esc} from '../ui/dom.js';

// "3~5" or "10V~12V" outside code reads as strikethrough to marked (GFM `~`);
// write such ranges with a hyphen instead. Code spans and fences are left alone.
export function normalizeRangeMarkdownSyntax(text = '') {
  return String(text || '')
    .split(/(```[\s\S]*?```)/g)
    .map(segment => segment.startsWith('```') ? segment : segment
      .split(/(`[^`]*`)/g)
      .map(part => part.startsWith('`') ? part : part.replace(
        /([A-Za-z가-힣]*\d+(?:\.\d+)?[A-Za-z가-힣%°]*)\s*~\s*([A-Za-z가-힣]*\d+(?:\.\d+)?[A-Za-z가-힣%°]*)/g,
        '$1-$2',
      ))
      .join(''))
    .join('');
}

const DROPPED_TAGS = 'script, iframe, frame, frameset, object, embed, base, meta, link, style, noscript';
const URL_ATTRS = new Set(['href', 'src', 'xlink:href', 'action', 'formaction', 'poster', 'background']);

// Removes elements that run code or load other pages, event-handler attributes,
// and script URLs.
export function sanitizeHtml(html) {
  const template = document.createElement('template');
  template.innerHTML = html;
  template.content.querySelectorAll(DROPPED_TAGS).forEach(el => el.remove());
  for (const el of template.content.querySelectorAll('*')) {
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase();
      // Strip control characters and spaces browsers ignore inside a scheme ("java\nscript:").
      const value = attr.value.replace(/[\u0000- \u007f-\u009f]/g, '').toLowerCase();
      if (name.startsWith('on') || name === 'srcdoc'
        || (URL_ATTRS.has(name) && /^(javascript|vbscript):/.test(value))) el.removeAttribute(attr.name);
    }
  }
  return template.innerHTML;
}

const plainHtml = text => `<p>${esc(String(text || '')).replace(/\n/g, '<br>')}</p>`;

export function assistantHtml(text) {
  const marked = window.marked;
  if (!marked || typeof marked.parse !== 'function') return plainHtml(text);
  return sanitizeHtml(marked.parse(normalizeRangeMarkdownSyntax(text)));
}

export const userHtml = plainHtml;

export const THINKING_HTML = `
    <span class="thinking-dots" role="status" aria-label="AI가 응답을 준비 중입니다">
      <span></span><span></span><span></span>
    </span>
  `;

// An assistant message whose text is exactly "..." is shown as the three bouncing dots.
export const isThinkingText = (role, text) => role === 'assistant' && String(text || '').trim() === '...';
