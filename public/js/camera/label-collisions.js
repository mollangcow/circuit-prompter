// A box label that runs into another box, label or pin tag wraps to the
// width left before the obstruction.

const overlap = (a, b, pad = 0) => a.left < b.right + pad && a.right > b.left - pad && a.top < b.bottom + pad && a.bottom > b.top - pad;

export function resolveLabelCollisions(overlay) {
  const boxes = [...overlay.querySelectorAll('.bounding-box')];
  const labels = boxes.map(boxEl => ({boxEl, labelEl: boxEl.querySelector('.box-label')})).filter(item => item.labelEl);
  for (const {labelEl} of labels) {
    labelEl.classList.remove('is-label-wrapped');
    labelEl.style.removeProperty('--box-label-wrap-width');
  }
  if (boxes.length < 2 || !labels.length) return;
  const boxRects = boxes.map(boxEl => ({boxEl, rect: boxEl.getBoundingClientRect()}));
  const labelRects = labels.map(item => ({...item, rect: item.labelEl.getBoundingClientRect()}));
  const tagRects = boxes.map(boxEl => boxEl.querySelector('.box-pin-tag')).filter(Boolean).map(tag => tag.getBoundingClientRect());

  for (const {boxEl, labelEl, rect: own} of labelRects) {
    let wrapWidth = Infinity, hit = false;
    const obstruct = left => {
      if (left > own.left + 12 && left < own.right) { hit = true; wrapWidth = Math.min(wrapWidth, left - own.left - 4); }
    };
    for (const {boxEl: other, rect} of boxRects) {
      if (other === boxEl || !overlap(own, rect, 2)) continue;
      hit = true;
      obstruct(rect.left);
    }
    for (const {labelEl: other, rect} of labelRects) if (other !== labelEl && overlap(own, rect, 2)) obstruct(rect.left);
    for (const rect of tagRects) {
      if (!overlap(own, rect, 2)) continue;
      hit = true;
      obstruct(rect.left);
    }
    if (!hit) continue;
    labelEl.classList.add('is-label-wrapped');
    if (Number.isFinite(wrapWidth)) {
      const width = Math.max(32, Math.floor(wrapWidth));
      if (width < own.width) labelEl.style.setProperty('--box-label-wrap-width', `${width}px`);
    }
  }
}
