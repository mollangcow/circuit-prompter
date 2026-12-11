// The circuit diagram on the 설계 surface: the shared board drawing with the
// planning feature's decorations (group areas, layered parts, tints), hover
// cards, and the motion between two drawings (a moved layout glides, a new
// circuit swaps what changed).
import {renderBoard} from '../domain/assembly-guide.mjs';
import {tagGroups, deviceLabel} from '../domain/board-groups.mjs';
import {boardProfile, boardProfileId, hole} from '../domain/board-profile.mjs';
import {partDisplayBox} from '../domain/footprints.mjs';
import {squirclePath} from '../domain/squircle.mjs';
import {isMovablePart} from '../domain/general-plan.mjs';
import {partInfoHtml, deviceCardHtml} from '../domain/part-info.mjs';
import {UNO_PWM} from '../domain/arduino-board.mjs';
import {esc, reducedMotion} from '../ui/dom.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
export const svgEl = (tag, attrs = {}) => {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};

// Group areas and movable/fixed styling on top of the board drawing. Names
// are not printed on the board; hovering shows them.
export function decorateBoard(svg, plan, {editable}) {
  const {groups, colorOf} = tagGroups(svg, plan), layer = svgEl('g', {class: 'cp22-groups'});
  const board = boardProfile(boardProfileId(plan));
  for (const g of groups) {
    const boxes = g.parts.map(id => partDisplayBox(plan.components.find(c => c.id === id))), pad = 1.4;
    // Where the group's wires plug into terminal strips belongs to the group
    // too; rail plugs do not (rails are shared and would stretch the area).
    for (const id of g.wires) for (const a of [plan.wires.find(w => w.id === id)].flatMap(w => [w.from, w.to])) {
      const h = String(a).replace(/^B\d+:/, '');
      if (String(a).startsWith('UNO:') || /^R\d/.test(h)) continue;
      const q = hole(h, board);
      boxes.push({x1: q.x - 0.4, x2: q.x + 0.4, y1: q.y - 0.4, y2: q.y + 0.4});
    }
    const x1 = Math.min(...boxes.map(b => b.x1)) - pad, x2 = Math.max(...boxes.map(b => b.x2)) + pad;
    const y1 = Math.min(...boxes.map(b => b.y1)) - pad, y2 = Math.max(...boxes.map(b => b.y2)) + pad;
    const group = svgEl('g', {'data-group': g.id, class: 'cp22-group'});
    group.append(svgEl('path', {class: 'cp22-group-hull', d: squirclePath(x1, y1, x2 - x1, y2 - y1, 2.6), fill: colorOf.get(g.id)}));
    layer.append(group);
  }
  svg.insertBefore(layer, svg.querySelector('[data-part]') || null);
  // Fades are lighter tints of each element's own colour (--c mixed with
  // white, board.css), never transparency, so nothing behind shows through.
  for (const el of svg.querySelectorAll('[data-wire],.cp22-node-link')) el.style.setProperty('--c', el.getAttribute('stroke'));
  // Part bodies keep their group colour in data-color (their fill is the pale mix for supporting parts).
  for (const el of svg.querySelectorAll('.cp22-wire-end,[data-part]>rect,[data-part]>.cp22-body-ext,[data-part] .cp22-terminal,.cp22-uno .cp22-pin-hit,.cp22-uno .cp22-uno-pad'))
    el.style.setProperty('--c', el.dataset.color || el.getAttribute('fill'));
  // Input/output parts live in one layer above the wires (the wire-end handles
  // go on top). Supporting parts (resistors) stay under them, as on a real
  // board where jumpers arch over the flat resistors.
  const partEls = [...svg.querySelectorAll('.cp2-io-part')];
  if (partEls.length) {
    const low = svgEl('g', {class: 'cp22-parts-low'}), high = svgEl('g', {class: 'cp22-parts-high'}), parts = svgEl('g', {class: 'cp22-parts-layer'});
    partEls[0].before(low);
    ([...svg.querySelectorAll('.cp22-wire-end,[data-wire]')].at(-1) || partEls.at(-1)).after(high);
    parts.append(...partEls);
    svg._partsLayer = {parts, low, high};
    high.after(parts);
  }
  // The hover card replaces native SVG tooltips (which would also reset the cursor).
  for (const t of svg.querySelectorAll('title')) t.remove();
  for (const el of svg.querySelectorAll('[data-part]')) {
    for (const a of ['role', 'tabindex', 'aria-label']) el.removeAttribute(a);
    const c = plan.components.find(x => x.id === el.dataset.part), device = isMovablePart(c);
    el.classList.add(device ? 'cp22-movable' : 'cp22-fixed');
    if (device && editable) el.classList.add('cp22-draggable');
    // No text on parts; a device body carries an outline in its own colour.
    el.querySelector('.cp2-part-number')?.remove();
    for (const body of el.querySelectorAll(':scope>rect,:scope>.cp22-body-ext')) if (device) {
      body.setAttribute('stroke', body.getAttribute('fill'));
      body.setAttribute('stroke-width', body.matches('.cp22-body-ext') ? '.6' : '.3');
      body.classList.add('cp22-device-body');
    }
  }
  return groups;
}

// The whole circuit as 설계 draws it (group areas, no step dimming): the
// diagnosis board and the camera's x-ray use it.
export function designBoardBox(plan) {
  if (!plan) return null;
  const box = document.createElement('div');
  box.innerHTML = renderBoard(plan, 1, {interactive: true, connections: true});
  const svg = box.querySelector('svg');
  if (!svg) return null;
  svg.removeAttribute('width');
  svg.removeAttribute('height');
  svg.setAttribute('aria-label', '회로 구성');
  for (const g of svg.querySelectorAll('[data-part]')) { g.removeAttribute('role'); g.removeAttribute('tabindex'); }
  decorateBoard(svg, plan, {editable: false});
  return box;
}

// Selecting or dragging isolates one group; the rest only dims slightly.
export function dragFocus(svg, id) {
  svg.classList.toggle('cp22-drag-focusing', !!id);
  for (const el of svg.querySelectorAll('[data-group]')) el.classList.toggle('is-focus', !!id && el.dataset.group === id);
}

// Hovering any member (part, wire, pin) lights up its group. Its wires and
// wire ends are also copied, uncut, into a top layer so they sit in front of
// everything while hovered; the originals keep their order and gaps.
function hoverGroup(svg, id) {
  svg.classList.toggle('cp22-hovering', !!id);
  for (const el of svg.querySelectorAll('[data-group]')) el.classList.toggle('is-hover', !!id && el.dataset.group === id);
  let front = svg.querySelector(':scope>.cp22-hover-front');
  if (!front) front = svgEl('g', {class: 'cp22-hover-front', 'pointer-events': 'none', 'aria-hidden': 'true'});
  svg.append(front);
  const members = id ? svg.querySelectorAll(`[data-wire][data-group="${CSS.escape(id)}"],.cp22-wire-end[data-group="${CSS.escape(id)}"]`) : [];
  front.replaceChildren(...[...members].sort((a, b) => Number(a.matches('.cp22-wire-end')) - Number(b.matches('.cp22-wire-end'))).map(el => {
    const c = el.cloneNode(true);
    for (const a of ['mask', 'data-wire', 'data-group', 'id']) c.removeAttribute(a);
    c.classList.remove('is-hover');
    return c;
  }));
}

// The last pointer position over a board, kept across redraws so a still
// pointer over a device keeps its hand.
let lastPointer = null;
export const setLastPointer = point => { lastPointer = point; };

// Hover: the group under the pointer gets its fill, the part an outline, and a
// card shows the device name or the part's specs. Pointer events only record
// the latest position; one animation frame applies it, touching classes only
// when the target changes and measuring the card only when its text changes.
export function hoverCard(canvas, svg, plan, isDragging) {
  const tip = document.createElement('div');
  tip.className = 'cp22-tip';
  tip.hidden = true;
  tip.setAttribute('role', 'tooltip');
  canvas.append(tip);
  const groupName = id => { const c = plan.components.find(x => x.id === id); return c ? deviceLabel(c) : ''; };
  let shown = '', size = {w: 0, h: 0}, box = null, pending = null, frame = 0, hoverPart = null, hoverGroupId = null;
  const setPart = el => { if (el === hoverPart) return; hoverPart?.classList.remove('cp22-hover-part'); hoverPart = el; el?.classList.add('cp22-hover-part'); };
  const setGroup = id => { if (id === hoverGroupId) return; hoverGroupId = id; hoverGroup(svg, id); };
  // The cursor is set on the board svg itself, never on the parts.
  let cursor = '';
  const setCursor = value => { if (value !== cursor) { cursor = value; svg.style.cursor = value; } };
  const dragTarget = t => t.closest('.cp22-wire-handle') || t.closest('.cp22-draggable');
  const apply = () => {
    frame = 0;
    const e = pending;
    pending = null;
    if (!e) return;
    if (!e.target || isDragging()) { tip.hidden = true; shown = ''; setPart(null); setGroup(null); setCursor(isDragging() ? 'grabbing' : ''); return; }
    setCursor(dragTarget(e.target) ? 'grab' : '');
    const pinEnd = e.target.dataset?.pinEnd, pin = pinEnd ? svg.querySelector(`.cp2-external-pin[data-pin="${pinEnd}"]`) : e.target.closest('.cp2-external-pin');
    const part = e.target.closest('[data-part]'), gid = (pin || e.target).closest('[data-group]')?.dataset.group || null;
    setPart(part);
    setGroup(gid);
    let key = '', html = '', detail = false;
    if (part) {
      const c = plan.components.find(x => x.id === part.dataset.part);
      key = 'part:' + c.id;
      html = partInfoHtml(plan, c);
      detail = true;
    } else if (pin) {
      const name = pin.dataset.pin.slice(4);
      key = 'pin:' + pin.dataset.pin;
      html = `<strong>아두이노 ${esc(name === '3V3' ? '3.3V' : name)}${UNO_PWM.includes(name) ? ' <span class="cp22-tip-pwm">PWM</span>' : ''}</strong>${gid ? `<span class="cp22-tip-role">${esc(groupName(gid))}에 연결</span>` : ''}`;
    } else if (gid) {
      const c = plan.components.find(x => x.id === gid);
      key = 'group:' + gid;
      html = c ? deviceCardHtml(c) : `<strong>${esc(groupName(gid))}</strong>`;
    }
    if (!key) { if (!tip.hidden) tip.hidden = true; shown = ''; return; }
    if (key === shown) { if (tip.hidden) tip.hidden = false; return; }
    tip.innerHTML = html;
    tip.classList.toggle('is-detail', detail);
    tip.hidden = false;
    size = {w: tip.offsetWidth, h: tip.offsetHeight};
    shown = key;
    // Centred under what it describes (the group's area, or the pin), above
    // it when there is no room below; it does not follow the mouse.
    const anchor = (gid && !pin ? svg.querySelector(`.cp22-group[data-group="${CSS.escape(gid)}"] .cp22-group-hull`) : null) || pin || part;
    box ||= canvas.getBoundingClientRect();
    const a = anchor.getBoundingClientRect(), gap = 6;
    const x = a.left + a.width / 2 - size.w / 2 - box.left;
    let y = a.bottom - box.top + gap;
    if (y + size.h > box.height - 4) y = a.top - box.top - size.h - gap;
    tip.style.transform = `translate(${Math.max(4, Math.min(x, box.width - size.w - 4))}px,${Math.max(4, y)}px)`;
  };
  const queue = e => { pending = e; if (!frame) frame = requestAnimationFrame(apply); };
  // Re-reads what is under the pointer (after a click or a redraw).
  const refresh = () => {
    if (!lastPointer) return;
    const {x, y} = lastPointer, t = document.elementFromPoint(x, y);
    queue({x, y, target: svg.contains(t) ? t : null});
  };
  // pointerover also fires when the element under a still pointer changes.
  const track = e => { lastPointer = {x: e.clientX, y: e.clientY}; queue({...lastPointer, target: e.target}); };
  svg.addEventListener('pointermove', track);
  svg.addEventListener('pointerover', track);
  svg.addEventListener('pointerenter', () => { box = null; });
  svg.addEventListener('pointerleave', () => { if (!isDragging()) lastPointer = null; queue({target: null}); });
  requestAnimationFrame(refresh);
  return {setCursor, refresh};
}

// ---- Motion between two drawings ----

const SWAP_ITEMS = '[data-cid],path[data-wire],.cp22-wire-end,.cp22-node-link';
const SWAP_MS = 1300;
// A swap survives the redraws right after it (saving, the dock): it carries on
// over the fresh drawing from where it was.
let swapping = null;
// The part just dropped glides from where it was let go.
let lastDrop = null;
export const setLastDrop = drop => { lastDrop = drop; };

export function layoutSnapshot(root) {
  const svg = root.querySelector('.cp2-circuit-canvas svg');
  if (!svg) return null;
  return {plan: svg.dataset.planKey, planId: svg.dataset.planId, keys: svg._keys, ghost: svg.cloneNode(true),
    parts: new Map([...svg.querySelectorAll('[data-part]')].map(g => { const r = g.querySelector('rect'); return [g.dataset.part, {x: +r.getAttribute('x'), y: +r.getAttribute('y')}]; }))};
}

// What each drawn item is, so two drawings can be compared: a part by kind,
// value, holes and colour; a wire by its ends and colour; a wire end or node
// link by position and colour.
function drawingKeys(svg, plan) {
  const part = new Map(plan.components.map(c => [c.id, [c.type, c.value || '', c.variant || '', ...c.terminals.map(t => t.label + '@' + t.hole)].join('|')]));
  const wire = new Map(plan.wires.map(w => [w.id, [w.from, w.to].sort().join('~')]));
  const tint = el => el.dataset.color || el.getAttribute('stroke') || el.getAttribute('fill') || '', body = el => el.querySelector(':scope>rect');
  const keyOf = el => el.dataset.cid ? `p:${part.get(el.dataset.cid)}|${body(el) ? tint(body(el)) : ''}`
    : el.dataset.wire ? `w:${wire.get(el.dataset.wire)}|${el.getAttribute('stroke')}`
    : el.matches('.cp22-wire-end') ? `e:${el.getAttribute('cx')},${el.getAttribute('cy')}|${el.getAttribute('fill')}`
    : el.matches('.cp22-node-link') ? `l:${['x1', 'y1', 'x2', 'y2', 'stroke'].map(a => el.getAttribute(a)).join(',')}` : null;
  return {keyOf, all: new Set([...svg.querySelectorAll(SWAP_ITEMS)].map(keyOf).filter(Boolean))};
}

// A moved layout glides every part from its old spot and fades the rewired
// paths in; a new circuit (another plan id, not an edit) swaps what changed.
export function animateLayout(svg, previous, plan, {editing}) {
  const key = JSON.stringify(plan.components.map(c => c.terminals)) + JSON.stringify(plan.wires.map(w => [w.from, w.to]));
  svg.dataset.planKey = key;
  svg.dataset.planId = plan.id;
  svg._keys = drawingKeys(svg, plan);
  const drop = lastDrop;
  lastDrop = null;
  if (!previous || reducedMotion()) return;
  if (previous.planId && previous.planId !== plan.id && !drop && !editing && previous.keys) { swapBoard(svg, previous, plan); return; }
  if (swapping?.planId === plan.id && performance.now() - swapping.t0 < SWAP_MS) { continueSwap(svg); return; }
  if (previous.plan === key) return;
  for (const g of svg.querySelectorAll('[data-part]')) {
    const old = previous.parts.get(g.dataset.part), r = g.querySelector('rect');
    if (!old || !r) continue;
    let dx = old.x - +r.getAttribute('x'), dy = old.y - +r.getAttribute('y');
    if (drop?.id === g.dataset.part) { dx += drop.dx; dy += drop.dy; }
    if (Math.hypot(dx, dy) > 0.05) g.animate([{transform: `translate(${dx}px,${dy}px)`}, {transform: 'translate(0,0)'}], {duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)'});
  }
  for (const el of svg.querySelectorAll('[data-wire],.cp22-wire-end')) el.animate([{opacity: 0}, {opacity: 1}], {duration: 260, easing: 'ease-out'});
}

// What is gone fades out where it was (a copy of the old drawing holding only
// those items, laid over the new one); then new or changed parts come in,
// their wires draw from one end to the other and the wire ends land.
function swapBoard(svg, previous, plan) {
  const now = svg._keys, old = previous.keys, ghost = previous.ghost;
  const gone = new Set([...ghost.querySelectorAll(SWAP_ITEMS)].filter(el => { const k = old.keyOf(el); return k && !now.all.has(k); }));
  if (!gone.size && ![...now.all].some(k => !old.all.has(k))) return;
  // Keep only the items that are gone (and what holds them, and defs).
  const prune = node => {
    for (const child of [...node.children]) {
      if (gone.has(child) || child.tagName === 'defs') continue;
      if ([...gone].some(g => child.contains(g))) prune(child); else child.remove();
    }
  };
  prune(ghost);
  ghost.removeAttribute('role');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.classList.add('cp22-swap-ghost');
  Object.assign(ghost.style, {position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none'});
  if (gone.size) ghost.animate([{opacity: 1}, {opacity: 0}], {duration: 240, easing: 'ease-in', fill: 'forwards'}).onfinish = () => ghost.remove();
  swapping = {planId: plan.id, old, ghost: gone.size ? ghost : null, start: gone.size ? 200 : 0, t0: performance.now()};
  continueSwap(svg);
}

function continueSwap(svg) {
  const {old, ghost, start, t0} = swapping, now = svg._keys, elapsed = performance.now() - t0, canvas = svg.parentElement;
  if (ghost && canvas && ghost.parentElement !== canvas && elapsed < 240) canvas.append(ghost);
  const added = [...svg.querySelectorAll(SWAP_ITEMS)].filter(el => { const k = now.keyOf(el); return k && !old.all.has(k); });
  const play = (el, frames, options) => { const a = el.animate(frames, {fill: 'backwards', ...options}); a.currentTime = elapsed; return a; };
  for (const el of added) {
    if (el.matches('path[data-wire]')) {
      let length = 0;
      try { length = el.getTotalLength(); } catch { /* not rendered */ }
      const delay = start + 160;
      if (length) {
        el.style.strokeDasharray = `${length} ${length}`;
        play(el, [{strokeDashoffset: length}, {strokeDashoffset: 0}], {duration: Math.min(700, 260 + length * 6), delay, easing: 'ease-in-out'}).onfinish = () => { el.style.strokeDasharray = ''; };
      } else play(el, [{opacity: 0}, {opacity: 1}], {duration: 260, delay});
      continue;
    }
    if (el.matches('.cp22-wire-end,.cp22-node-link')) { play(el, [{opacity: 0}, {opacity: 1}], {duration: 220, delay: start + 420, easing: 'ease-out'}); continue; }
    el.style.transformBox = 'fill-box';
    el.style.transformOrigin = 'center';
    play(el, [{opacity: 0, transform: 'scale(.85)'}, {opacity: 1, transform: 'none'}], {duration: 320, delay: start, easing: 'cubic-bezier(.2,.8,.2,1)'});
  }
}
