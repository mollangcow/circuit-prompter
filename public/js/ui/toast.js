// The app's one toast: a message with a close button, shown at least 5 s.
import {reducedMotion} from './dom.js';

let hideTimer = 0;

export function showToast(message, duration = 5000) {
  const el = document.getElementById('app-toast');
  const text = String(message || '').trim();
  if (!el || !text) return;
  clearTimeout(hideTimer);
  el.getAnimations().forEach(animation => animation.cancel());
  const icon = Object.assign(document.createElement('span'), {className: 'app-toast-icon', textContent: '!'});
  icon.setAttribute('aria-hidden', 'true');
  const content = Object.assign(document.createElement('span'), {className: 'app-toast-message', textContent: text});
  const close = Object.assign(document.createElement('button'), {type: 'button', className: 'app-toast-close'});
  close.setAttribute('aria-label', '알림 닫기');
  close.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>';
  const still = reducedMotion();
  const dismiss = () => {
    clearTimeout(hideTimer);
    el.classList.remove('show');
    if (still) { el.classList.add('hidden'); return; }
    el.animate([{opacity: 1, translate: '0 0'}, {opacity: 0, translate: '0 20px'}], {duration: 180, easing: 'ease-in', fill: 'forwards'})
      .finished.then(() => el.classList.add('hidden'), () => {});
  };
  close.onclick = dismiss;
  el.replaceChildren(icon, content, close);
  el.classList.remove('hidden');
  el.classList.add('show');
  if (!still) el.animate([{opacity: 0, translate: '0 28px'}, {opacity: 1, translate: '0 0'}], {duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)'});
  hideTimer = setTimeout(dismiss, Math.max(5000, Number(duration) || 5000));
}
