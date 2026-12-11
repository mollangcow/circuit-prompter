// Small DOM helpers shared by the UI modules.

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Replace <i data-feather="name"> placeholders inside `root` with feather SVG icons.
export function icons(root = document) {
  if (!window.feather) return;
  const scope = root instanceof Element || root instanceof Document ? root : document;
  if (!scope.querySelector('[data-feather]')) return;
  window.feather.replace({'stroke-width': 2});
}

export const nextFrame = () => new Promise(resolve => requestAnimationFrame(() => resolve()));
