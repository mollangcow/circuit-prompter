// A paged card: one page at a time with 이전/다음, dots, the last button closing it.
// Keyboard: ←/→ turn pages, Escape closes. Opens and closes like the app's other dialogs.
import {esc} from '../ui/dom.js';

export function showPages(pages, {last = '확인'} = {}) {
  return new Promise(resolve => {
    const n = pages.length;
    const modal = document.createElement('div');
    modal.className = 'modal-backdrop cp-tutorial';
    modal.innerHTML = `<div class="modal glass-panel cp22-bi" role="dialog" aria-modal="true"><div class="modal-body">` +
      pages.map((pg, i) => `<section class="cp22-bi-page" data-page="${i}"${i ? ' hidden' : ''}>` +
        `<p class="cp22-bi-step">${i + 1} / ${n}<b>${esc(pg.title)}</b></p>${pg.art}<p class="cp22-bi-text">${esc(pg.text)}</p></section>`).join('') +
      `<div class="modal-footer"><button class="btn" type="button" data-button-variant="tertiary" data-prev hidden>이전</button>` +
      `<span class="cp22-bi-dots" aria-hidden="true">${pages.map(() => '<i></i>').join('')}</span>` +
      `<button class="btn btn-primary" type="button" data-accept>다음</button></div></div></div>`;
    const card = modal.firstElementChild;
    const ok = modal.querySelector('[data-accept]');
    const prev = modal.querySelector('[data-prev]');
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const animate = reverse => still ? [] : [
      modal.animate([{opacity: 0}, {opacity: 1}], {duration: reverse ? 160 : 200, easing: reverse ? 'ease-in' : 'ease-out', direction: reverse ? 'reverse' : 'normal', fill: 'both'}),
      card.animate([{opacity: 0, transform: 'translateY(10px) scale(.96)'}, {opacity: 1, transform: 'none'}],
        {duration: reverse ? 160 : 240, easing: reverse ? 'cubic-bezier(.4,0,1,1)' : 'cubic-bezier(.2,.8,.2,1)', direction: reverse ? 'reverse' : 'normal', fill: 'both'}),
    ];
    const previous = document.activeElement;
    let page = 0, closing = false;
    const finish = () => {
      if (closing) return;
      closing = true;
      modal.style.pointerEvents = 'none';
      const done = () => { if (!modal.isConnected) return; modal.remove(); previous?.focus?.(); resolve(); };
      const anims = animate(true);
      if (!anims.length) return done();
      Promise.all(anims.map(a => a.finished)).then(done, done);
      setTimeout(done, 400);
    };
    const go = i => {
      page = i;
      modal.querySelectorAll('.cp22-bi-page').forEach((el, k) => { el.hidden = k !== i; });
      modal.querySelectorAll('.cp22-bi-dots i').forEach((el, k) => el.classList.toggle('is-on', k === i));
      card.setAttribute('aria-label', `${pages[i].title}: ${pages[i].text}`);
      prev.hidden = !i;
      ok.textContent = i === n - 1 ? last : '다음';
      ok.focus();
    };
    ok.onclick = () => (page < n - 1 ? go(page + 1) : finish());
    prev.onclick = () => page && go(page - 1);
    modal.onkeydown = e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(); }
      if (e.key === 'ArrowRight' && page < n - 1) { e.preventDefault(); go(page + 1); }
      if (e.key === 'ArrowLeft' && page) { e.preventDefault(); go(page - 1); }
      if (e.key === 'Tab') { e.preventDefault(); (document.activeElement === ok && !prev.hidden ? prev : ok).focus(); }
    };
    document.body.append(modal);
    animate(false);
    go(0);
  });
}
