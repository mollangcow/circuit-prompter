// Where the scan photo is cut from the camera frame. Pure, no DOM.
//
// The camera panel is 2:1 with the diagnosis panel under it and up to 4:3
// without, so the photo is 4:3 with the circuit (and a margin) inside its
// middle 2:1 band: the 4:3 around the band only adds room above and below.

// A [ymin, xmin, ymax, xmax] box in 0-1000, clamped; null when unusable.
export function normalizeCropBox(box) {
  if (!Array.isArray(box) || box.length !== 4) return null;
  let [ymin, xmin, ymax, xmax] = box.map(Number);
  if ([ymin, xmin, ymax, xmax].some(v => !Number.isFinite(v))) return null;
  [ymin, xmin, ymax, xmax] = [ymin, xmin, ymax, xmax].map(v => Math.max(0, Math.min(1000, v)));
  return ymax > ymin && xmax > xmin ? [ymin, xmin, ymax, xmax] : null;
}

// The smallest rectangle of the given aspect around `rect`, kept inside the frame.
export function expandToAspect(rect, srcW, srcH, aspect) {
  if (!rect || !srcW || !srcH || !Number.isFinite(aspect) || aspect <= 0) return rect;
  const minW = Math.max(1, rect.right - rect.left), minH = Math.max(1, rect.bottom - rect.top);
  const cx = (rect.left + rect.right) / 2, cy = (rect.top + rect.bottom) / 2;
  let w = Math.max(minW, minH * aspect), h = w / aspect;
  if (h < minH) { h = minH; w = h * aspect; }
  if (w > srcW) { w = srcW; h = w / aspect; if (h < minH) { h = minH; w = Math.min(srcW, h * aspect); } }
  if (h > srcH) { h = srcH; w = h * aspect; if (w < minW) { w = minW; h = Math.min(srcH, w / aspect); } }
  w = Math.max(minW, Math.min(srcW, w));
  h = Math.max(minH, Math.min(srcH, h));
  const left = Math.max(0, Math.min(srcW - w, cx - w / 2)), top = Math.max(0, Math.min(srcH - h, cy - h / 2));
  return {left, top, right: left + w, bottom: top + h};
}

// The pixel rectangle to cut from a W x H frame for a circuit box, or null.
export function scanRect(width, height, box, marginRatio = 0.09) {
  const b = normalizeCropBox(box);
  if (!b) return null;
  const [ymin, xmin, ymax, xmax] = b;
  const left = xmin / 1000 * width, top = ymin / 1000 * height, right = xmax / 1000 * width, bottom = ymax / 1000 * height;
  const margin = Math.max(24, Math.min(width, height) * 0.02, Math.max(right - left, bottom - top) * marginRatio);
  const band = expandToAspect({left: Math.max(0, left - margin), top: Math.max(0, top - margin), right: Math.min(width, right + margin), bottom: Math.min(height, bottom + margin)}, width, height, 2);
  const r = expandToAspect(band, width, height, 4 / 3);
  const out = {left: Math.max(0, Math.floor(r.left)), top: Math.max(0, Math.floor(r.top)), right: Math.min(width, Math.ceil(r.right)), bottom: Math.min(height, Math.ceil(r.bottom))};
  return out.right - out.left > 1 && out.bottom - out.top > 1 ? out : null;
}
