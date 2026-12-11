// The empty camera's picture in 프로그래밍: the circuit as an x-ray (the
// design drawing, tinted by CSS), with viewfinder corners around it and a
// looping tutorial of what the camera does. It sits on the camera panel itself
// (behind the media box) and hides while the video plays (diagnosis.css).
import {layoutKey} from '../domain/assembly-state.mjs';

// Viewfinder corners (ㄱ marks) around the x-ray circuit: a second svg over
// the drawing with the same viewBox, so both letterbox alike and the marks
// sit just outside the drawing at any panel size; unfiltered, so they stay
// white over the tinted x-ray.
export function viewfinderCorners(box) {
  const svg = box?.querySelector(':scope>svg');
  if (!svg || box.querySelector('.cp22-xray-frame')) return;
  const vb = (svg.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
  if (vb.length !== 4 || vb.some(x => !isFinite(x))) return;
  // Each corner is an L whose bend is a squircle (it leaves the straight line
  // over S and hugs the corner), drawn twice: a thick translucent band under a
  // thin sharp line.
  const [x, y, w, h] = vb, m = Math.min(w, h), o = m * .035, L = m * .12, S = L * .6, k = S * .3, x1 = x - o, y1 = y - o, x2 = x + w + o, y2 = y + h + o, f = n => +n.toFixed(2);
  // From (ax,ay) to (bx,by) round the corner (cx,cy).
  const bend = (ax, ay, cx, cy, bx, by) => `C${f(ax + (cx - ax) * (1 - k / S))} ${f(ay + (cy - ay) * (1 - k / S))} ${f(bx + (cx - bx) * (1 - k / S))} ${f(by + (cy - by) * (1 - k / S))} ${f(bx)} ${f(by)}`;
  const corners = [[`M${f(x1)} ${f(y1 + L)}V${f(y1 + S)}${bend(x1, y1 + S, x1, y1, x1 + S, y1)}H${f(x1 + L)}`, 1, 1], [`M${f(x2 - L)} ${f(y1)}H${f(x2 - S)}${bend(x2 - S, y1, x2, y1, x2, y1 + S)}V${f(y1 + L)}`, -1, 1],
    [`M${f(x2)} ${f(y2 - L)}V${f(y2 - S)}${bend(x2, y2 - S, x2, y2, x2 - S, y2)}H${f(x2 - L)}`, -1, -1], [`M${f(x1 + L)} ${f(y2)}H${f(x1 + S)}${bend(x1 + S, y2, x1, y2, x1, y2 - S)}V${f(y2 - L)}`, 1, -1]];
  // Breathing: each corner drifts a little towards the middle and back
  // (cp22-frame-breathe), in the drawing's own units.
  const k2 = m * .022;
  box.classList.add('cp22-xray-box');
  box.insertAdjacentHTML('beforeend', `<svg class="cp22-xray-frame" viewBox="${x} ${y} ${w} ${h}" aria-hidden="true">${corners.map(([d, sx, sy]) => `<g class="cp22-frame-corner" style="--dx:${f(sx * k2)}px;--dy:${f(sy * k2)}px"><path class="cp22-frame-band" d="${d}"/><path class="cp22-frame-line" d="${d}"/></g>`).join('')}</svg>`);
}


// The x-ray layer on the camera panel, drawn again when the circuit's layout
// changes. `designBoard()` returns the circuit as the design draws it.
export function ensureXray(app, designBoard) {
  const vf = document.getElementById('viewfinder-container'), s = app.state();
  if (!vf || !s?.plan) return;
  const key = layoutKey(s.plan);
  let layer = vf.querySelector(':scope>.cp22-xray');
  if (layer?.dataset.key === key) return;
  layer?.remove();
  const box = designBoard?.();
  if (!box) return;
  viewfinderCorners(box);
  layer = document.createElement('div');
  layer.className = 'cp22-xray';
  layer.dataset.key = key;
  layer.setAttribute('aria-hidden', 'true');
  layer.append(box);
  vf.prepend(layer);
}
