// The part boxes over the camera image come in and go out with a motion.
// Their owner clears and redraws them on every update, so only boxes that are
// really new come in, and only boxes that are really gone go out, from a copy
// laid where they were.
// Coming in: each box settles onto its part from slightly larger while it
// fades in, one after another. They wait (unseen) until the image is on screen
// and the scan's loading cover is gone, or the motion would play under it
// unseen; a redraw while they wait hands the wait on to the new box. The
// boxes' own CSS fade outranks a script animation (a running transition wins
// over it), so it is switched off while the motion runs.
import {reducedMotion} from '../ui/dom.js';

const IN = {duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)'}, STAGGER = 90, OUT = {duration: 260, easing: 'cubic-bezier(.4,0,1,1)'};
const ready = container => !!container.offsetParent && !!container.getClientRects().length && (document.getElementById('scan-loading')?.classList.contains('hidden') ?? true);
const hold = el => { el.style.transition = 'none'; el.style.opacity = '0'; };
const release = el => { el.style.opacity = ''; };

export function boxMotion(container, selector, keyOf) {
  if (!container || container._cpMotion) return;
  container._cpMotion = true;
  const played = new Set(), pending = new Map();
  const play = () => {
    let i = 0;
    for (const [key, el] of pending) {
      if (!el.isConnected) continue;
      played.add(key);
      release(el);
      const run = el.animate([{opacity: 0, transform: 'scale(1.08)'}, {opacity: 1, transform: 'none'}], {...IN, delay: i++ * STAGGER, fill: 'backwards'});
      const done = () => { if (el.isConnected) el.style.transition = ''; };
      run.finished.then(done, done);
    }
    pending.clear();
  };
  let timer = 0;
  const whenReady = (tries = 0) => { clearTimeout(timer); if (!pending.size) return; if (ready(container) || tries > 60) return play(); timer = setTimeout(() => whenReady(tries + 1), 80); };
  new MutationObserver(records => {
    const boxes = [...container.querySelectorAll(`:scope>${selector}:not(.cp22-box-ghost)`)], now = new Map(boxes.map(el => [keyOf(el), el]));
    if (reducedMotion()) { played.clear(); for (const k of now.keys()) played.add(k); pending.clear(); return; }
    // Boxes gone: out with a copy where they were (only ones that were seen).
    const gone = records.flatMap(r => [...r.removedNodes]).filter(n => n.nodeType === 1 && n.matches(selector) && !n.classList.contains('cp22-box-ghost') && played.has(keyOf(n)) && !now.has(keyOf(n)));
    if (container.offsetParent) for (const n of gone) {
      const g = n.cloneNode(true);
      g.classList.add('cp22-box-ghost');
      g.setAttribute('aria-hidden', 'true');
      Object.assign(g.style, {pointerEvents: 'none', transition: 'none', opacity: ''});
      container.append(g);
      g.animate([{opacity: 1, transform: 'none'}, {opacity: 0, transform: 'scale(.94)'}], {...OUT, fill: 'forwards'}).finished.then(() => g.remove(), () => g.remove());
      setTimeout(() => g.remove(), OUT.duration + 120);
    }
    for (const k of [...played]) if (!now.has(k)) played.delete(k);
    for (const k of [...pending.keys()]) if (!now.has(k)) pending.delete(k);
    // New boxes (or the redrawn copy of one still waiting) wait unseen.
    for (const [k, el] of now) { if (played.has(k)) continue; hold(el); pending.set(k, el); }
    if (pending.size) whenReady();
  }).observe(container, {childList: true});
}

// The camera's part boxes (#bbox-overlay > .bounding-box), keyed by box and place.
export function installBoxMotion() {
  boxMotion(document.getElementById('bbox-overlay'), '.bounding-box', el => [el.dataset.boxIdx, el.style.left, el.style.top, el.style.width, el.style.height].join('|'));
}
