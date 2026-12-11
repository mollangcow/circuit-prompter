// The plan's parts as the camera knows them (project.components) and their
// boxes on the photo (project.detectedBoxes). Pure, no DOM.
//
// A component: {id, cp2ComponentId, name, type, pin, channels, planId, terminals, boxIdx}
//   id             a number kept across registrations (the chat and the box menus use it)
//   cp2ComponentId the plan component's id (LED1, SW1...)
//   type           the broad kind the scan uses (LED, Button, Sensor, Servo, Motor, Buzzer, Display, Other)
//   pin            the plan's first Arduino pin, channels every leg's pin ({R:'D9', G:'D10'})
//   boxIdx         index into project.detectedBoxes, or null
// A box: {name, originalName, type, box:[ymin, xmin, ymax, xmax] in 0-1000, ...}

// An RGB LED (bare or module) is an LED to the scan.
export function partKind(type = '') {
  if (type.startsWith('led-') || type === 'rgb-led' || type === 'rgb-led-module') return 'LED';
  return ({pushbutton: 'Button', servo: 'Servo', 'dc-motor': 'Motor', piezo: 'Buzzer', lcd1602: 'Display',
    potentiometer: 'Sensor', phototransistor: 'Sensor', ldr: 'Sensor', tmp36: 'Sensor', 'tilt-switch': 'Sensor'})[type] || 'Other';
}

export const isResistor = c => c?.type === 'resistor';
const pinName = pin => typeof pin === 'number' ? 'D' + pin : pin;

// One plan component as a camera component; `prev` is its earlier entry (id and box are kept).
export function planPart(plan, c, index, prev = null, now = Date.now()) {
  return {
    ...prev,
    id: Number.isSafeInteger(prev?.id) ? prev.id : now + index,
    cp2ComponentId: c.id,
    name: c.name,
    type: partKind(c.type),
    pin: Object.values(c.pins || {})[0] || '',
    channels: Object.fromEntries(Object.entries(c.pins || {}).map(([leg, pin]) => [leg, pinName(pin)])),
    planId: plan.id,
    terminals: c.terminals,
    boxIdx: Number.isInteger(prev?.boxIdx) ? prev.boxIdx : null,
  };
}

// The plan's parts without resistors (they have no pin and no box of their own).
export function partsOfPlan(plan, previous = [], now = Date.now()) {
  const keep = new Map((previous || []).map(c => [c.cp2ComponentId || c.id, c]));
  return (plan?.components || []).filter(c => !isResistor(c)).map((c, i) => planPart(plan, c, i, keep.get(c.id), now));
}

// Regions {partId: {x, y, w, h}} (fractions of the photo) as boxes; each part's boxIdx is set.
export function boxesFromRegions(plan, components, regions) {
  const boxes = [], typeOf = id => plan?.components?.find(c => c.id === id)?.type || '';
  for (const c of components) {
    const r = regions?.[c.cp2ComponentId];
    c.boxIdx = null;
    if (!r) continue;
    c.boxIdx = boxes.length;
    boxes.push({name: c.name, originalName: typeOf(c.cp2ComponentId), type: c.type, box: [r.y * 1000, r.x * 1000, (r.y + r.h) * 1000, (r.x + r.w) * 1000]});
  }
  return boxes;
}

// Back from boxes to regions.
export function regionsOf(components, boxes) {
  const out = {};
  for (const c of components || []) {
    const box = boxes?.[c.boxIdx]?.box;
    if (!box) continue;
    out[c.cp2ComponentId || c.id] = {x: box[1] / 1000, y: box[0] / 1000, w: (box[3] - box[1]) / 1000, h: (box[2] - box[0]) / 1000};
  }
  return out;
}

// The Arduino pins of a part's legs, each pin once; a leg's name only for an
// RGB part's colours, where it is what tells the pins apart ("R:D9 / G:D10").
export function channelPins(channels) {
  const seen = new Map();
  for (const [leg, pin] of Object.entries(channels || {})) if (pin && !seen.has(pin)) seen.set(pin, leg);
  return [...seen].map(([pin, leg]) => ({pin, leg, label: seen.size > 1 && /^[RGB]$/i.test(leg) ? leg.toUpperCase() : ''}));
}
export const pinSummary = component => channelPins(component?.channels).map(e => e.label ? `${e.label}:${e.pin}` : e.pin).join(' / ');
