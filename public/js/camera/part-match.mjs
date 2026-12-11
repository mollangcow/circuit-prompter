// After a scan: which detected box is which part of the plan. Pure, no DOM.
//
// Rules:
// - Every non-resistor part of the plan stays a component; a part the scan
//   did not find keeps its pins from the plan and has no box (boxIdx null).
// - A box and a part match when they are the same kind (detected-names keys).
//   A part that had a box (an earlier photo or the assembly's regions) takes
//   the nearest box of its kind close to that place; a part seen for the
//   first time takes the only box of its kind.
// - Otherwise the boxes of one kind go to the parts of that kind in
//   breadboard-column order, read along the photo in the direction the board
//   lies there; that direction comes from the parts whose box is unique
//   (left to right when it cannot be told).
// - An RGB LED read as a white LED is the RGB LED (clear lens), when the plan
//   has an RGB LED and no white LED.
// - Boxes that are no part of the plan are dropped, except as many plain
//   resistor boxes as the plan has resistors (shown, never tied to a part).
import {boxKey, partKey, isPlainResistorName, normalizeDetections} from './detected-names.mjs';
import {partsOfPlan, isResistor} from './plan-parts.mjs';

const NEAR_DISTANCE = 170, NEAR_IOU = 0.08;

const centre = box => ({x: (box[1] + box[3]) / 2, y: (box[0] + box[2]) / 2});
const distance = (a, b) => { const p = centre(a), q = centre(b); return Math.hypot(p.x - q.x, p.y - q.y); };
const area = b => Math.max(0, b[3] - b[1]) * Math.max(0, b[2] - b[0]);
function iou(a, b) {
  const w = Math.min(a[3], b[3]) - Math.max(a[1], b[1]), h = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
  const inter = Math.max(0, w) * Math.max(0, h);
  if (inter <= 0) return 0;
  const union = area(a) + area(b) - inter;
  return union > 0 ? inter / union : 0;
}

// The breadboard column of a part: mean of its holes' numbers ('B1:a12' -> 12).
function column(component) {
  const n = (component.terminals || []).map(t => +((/(\d+)$/.exec(String(t?.hole || '')) || [])[1])).filter(Number.isFinite);
  return n.length ? n.reduce((a, b) => a + b, 0) / n.length : NaN;
}

const isRgb = type => type === 'rgb-led' || type === 'rgb-led-module';

// The model's answer as boxes for this plan (canonical names; RGB LED read as white LED renamed).
export function prepareDetections(raw, plan) {
  const boxes = normalizeDetections(raw);
  const types = (plan?.components || []).map(c => c.type);
  if (types.some(isRgb) && !types.includes('led-white')) {
    for (const b of boxes) {
      if (!/white[_\s-]*led|^led$/i.test(String(b.name || b.originalName || ''))) continue;
      b.name = 'RGB_LED';
      if (b.originalName) b.originalName = 'RGB_LED';
    }
  }
  return boxes;
}

// Tie detected boxes to the plan's parts.
//   plan           the current plan
//   components     project.components before the scan (ids and earlier boxes are kept)
//   previousBoxes  project.detectedBoxes before the scan
//   detected       prepareDetections(...) of this scan
// Returns {components, boxes, dropped: [names], report: {plan, found, planOnly, resistors, resistorBoxes}}.
export function matchScan({plan, components = [], previousBoxes = [], detected = [], now = Date.now()}) {
  const parts = partsOfPlan(plan, components, now);
  const planType = id => plan.components.find(c => c.id === id)?.type || '';
  const key = new Map(parts.map(p => [p, partKey(planType(p.cp2ComponentId), p.type)]));
  const boxKeys = detected.map(boxKey);
  const same = (part, i) => !!key.get(part) && key.get(part) === boxKeys[i];
  const indices = detected.map((_, i) => i);
  const planned = parts.filter(p => Number.isFinite(column(p)));

  // Breadboard order along the photo, from parts with a unique box of their kind.
  const anchors = [];
  for (const p of planned) {
    const hits = indices.filter(i => same(p, i));
    if (hits.length === 1 && planned.filter(d => same(d, hits[0])).length === 1) anchors.push({col: column(p), ...centre(detected[hits[0]].box)});
  }
  let axis = 'x', sign = 1;
  if (anchors.length >= 2) {
    const mean = k => anchors.reduce((a, p) => a + p[k], 0) / anchors.length, mc = mean('col');
    const corr = k => { const mk = mean(k); return anchors.reduce((a, p) => a + (p.col - mc) * (p[k] - mk), 0); };
    const cx = corr('x'), cy = corr('y');
    if (cx || cy) { axis = Math.abs(cy) > Math.abs(cx) ? 'y' : 'x'; sign = (axis === 'x' ? cx : cy) < 0 ? -1 : 1; }
  }
  const byColumn = (part, matched) => {
    const ofKind = indices.filter(i => same(part, i));
    if (!ofKind.length) return -1;
    const kin = planned.filter(p => same(p, ofKind[0])).sort((a, b) => column(a) - column(b));
    const order = [...ofKind].sort((a, b) => sign * (centre(detected[a].box)[axis] - centre(detected[b].box)[axis]));
    const pick = order[kin.indexOf(part)];
    return pick !== undefined && !matched.has(pick) ? pick : -1;
  };

  const matched = new Set(), tie = new Map();
  for (const part of parts) {
    const oldBox = Number.isInteger(part.boxIdx) ? previousBoxes[part.boxIdx]?.box : null;
    const candidates = indices.filter(i => !matched.has(i) && same(part, i))
      .map(i => ({i, d: oldBox ? distance(oldBox, detected[i].box) : 0, o: oldBox ? iou(oldBox, detected[i].box) : 0}));
    let pick = -1;
    if (oldBox && candidates.length) {
      const best = candidates.sort((a, b) => (b.o - a.o) || (a.d - b.d))[0];
      if (best.d <= NEAR_DISTANCE || best.o >= NEAR_IOU) pick = best.i;
    } else if (candidates.length === 1) pick = candidates[0].i;
    if (pick === -1) pick = byColumn(part, matched);
    if (pick !== -1) { matched.add(pick); tie.set(part, pick); }
  }

  // Keep the parts' boxes and as many plain resistor boxes as the plan has resistors.
  let resistors = plan.components.filter(isResistor).length;
  const kept = [], dropped = [], moved = new Map();
  detected.forEach((box, i) => {
    const name = String(box.originalName || box.name || '');
    if (matched.has(i) || (isPlainResistorName(name) && resistors-- > 0)) { moved.set(i, kept.length); kept.push(box); }
    else dropped.push(name);
  });
  for (const part of parts) part.boxIdx = tie.has(part) ? moved.get(tie.get(part)) : null;

  const found = parts.filter(p => Number.isInteger(p.boxIdx)).map(p => p.cp2ComponentId);
  return {
    components: parts, boxes: kept, dropped,
    report: {
      plan: parts.length, found, planOnly: parts.filter(p => !Number.isInteger(p.boxIdx)).map(p => p.cp2ComponentId),
      resistors: plan.components.filter(isResistor).length,
      resistorBoxes: kept.filter((_, i) => !parts.some(p => p.boxIdx === i)).length,
    },
  };
}
