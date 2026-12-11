// Layout editing on the circuit drawing (위치 편집): input/output parts and
// breadboard wire ends are dragged, an Arduino wire end is moved to another
// header pin (or chosen from the pin's menu). Supporting parts and routes are
// regenerated in workers; nothing applies until 적용.
import {nearestHole, dropOffsets, moveWireEnd, recordWireEdit, feasibleSpots, nearestSpot, swapSpot, wireEndTargets} from '../domain/layout-drag.mjs';
import {boardProfile, boardProfileId, hole} from '../domain/board-profile.mjs';
import {componentObstacle, partDisplayBox} from '../domain/footprints.mjs';
import {shiftPlacement} from '../domain/placement-move.mjs';
import {pinChoices, reassignPin} from '../domain/pin-assignment.mjs';
import {planPlacements, isMovablePart} from '../domain/general-plan.mjs';
import {UNO_PWM} from '../domain/arduino-board.mjs';
import {esc} from '../ui/dom.js';
import {solveLayout, layoutCheck} from './workers.js';
import {svgEl, dragFocus, setLastPointer, setLastDrop} from './design-view.js';
import {ro, pinReason} from './labels.js';

export function attachLayoutEditing(ctx, {root, canvas, svg, plan, s, editable, disabled, hover, rerender}) {
  const {app} = ctx;
  const edit = () => ctx.layoutEdit || (ctx.layoutEdit = {plan: s.plan, placements: planPlacements(s.plan), wireEdits: structuredClone(s.wireEdits || []), undo: [], baseId: s.plan.id});
  const commit = next => {
    const e = edit();
    e.undo.push({plan: e.plan, placements: e.placements, wireEdits: e.wireEdits});
    Object.assign(e, next);
    ctx.layoutFeedback = '';
    ctx.render();
    root.focus({preventScroll: true});
  };
  const fail = message => { ctx.layoutFeedback = message; rerender(); };
  const toBoard = e => { const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; return p.matrixTransform(svg.getScreenCTM().inverse()); };
  let drag = null;

  // Packing and routing run in a worker with a time limit.
  const solve = async message => {
    const e = edit(), projectId = ctx.projectId();
    ctx.layoutBusy = true;
    ctx.layoutFeedback = '배치를 계산하고 있습니다…';
    rerender();
    try {
      const result = await solveLayout({circuit: s.approvedCircuit, revision: s.plan.revision + 1, wireEdits: e.wireEdits, ...message});
      ctx.layoutBusy = false;
      if (ctx.projectId() !== projectId || ctx.layoutEdit !== e) return;
      commit({plan: result.plan, placements: result.placements, wireEdits: result.wireEdits});
    } catch (error) {
      ctx.layoutBusy = false;
      if (ctx.projectId() === projectId) fail(error.message);
    }
  };

  const dropPart = (c, dx, dy, spot) => {
    const base = edit().placements, offsets = [...(spot ? [{dc: spot.dc, dr: spot.dr}] : []), ...dropOffsets(plan, c, base[c.id], dx, dy)], seen = new Set(), candidates = [];
    for (const {dc, dr} of offsets) {
      const key = dc + ',' + dr;
      if (seen.has(key)) continue;
      seen.add(key);
      try { const positions = structuredClone(base); positions[c.id] = shiftPlacement(c, base[c.id], dc, dr); candidates.push(positions); } catch { /* off the board */ }
      if (candidates.length >= 6) break;
    }
    if (!candidates.length) { fail('여기에는 놓을 수 없습니다.'); return; }
    void solve({candidates});
  };

  // While a part is dragged, the spot it snaps to is checked by the same
  // layout the drop runs (a worker, a moment after it settles). A spot that
  // would not work turns red, and a drop there is refused at once.
  const markSpot = d => {
    const blocked = d.snap?.check && d.snap.check.ok === false && !(d.snap.swap && d.snap.candidates.length > 1);
    d.ghost?.classList.toggle('is-blocked', !!blocked);
    hover.setCursor(blocked ? 'not-allowed' : 'grabbing');
  };
  const checkSpot = (d, spot) => {
    if (!spot || spot.home || spot.check) return;
    clearTimeout(d.checkTimer);
    d.checkTimer = setTimeout(() => {
      if (drag !== d || d.snap !== spot || spot.check) return;
      const base = edit().placements, c = plan.components.find(x => x.id === d.id);
      let positions;
      if (spot.swap) positions = spot.candidates[0];
      else try {
        positions = structuredClone(base);
        positions[c.id] = shiftPlacement(c, base[c.id], spot.dc, spot.dr);
      } catch { spot.check = {ok: false, message: '여기에는 놓을 수 없습니다.'}; markSpot(d); return; }
      spot.check = {pending: true};
      // A check passed over for a newer spot is asked again if the part comes back to it.
      layoutCheck({circuit: s.approvedCircuit, revision: s.plan.revision + 1, positions, wireEdits: edit().wireEdits}).then(r => {
        spot.check = r.skipped ? null : r;
        if (drag === d && d.snap === spot) { markSpot(d); if (r.skipped) checkSpot(d, spot); }
      });
    }, 110);
  };
  // The part it would trade places with is marked, and a second outline shows where that part goes.
  const markSwap = d => {
    for (const g of svg.querySelectorAll('.cp22-swap-target')) g.classList.remove('cp22-swap-target');
    if (d?.snap?.swap) svg.querySelector(`.cp22-draggable[data-part="${CSS.escape(d.snap.with)}"]`)?.classList.add('cp22-swap-target');
  };

  const dropWireEnd = (wireId, end, target) => {
    const wire = plan.wires.find(w => w.id === wireId);
    if (!target) { fail('구멍 위에 놓아 주세요.'); return; }
    try {
      const next = moveWireEnd(plan, wireId, end, target);
      if (next === plan) { rerender(); return; }
      commit({plan: next, wireEdits: recordWireEdit(edit().wireEdits, wire.net, wire[end], target)});
    } catch (e) { fail(e.message); }
  };

  // An Arduino pin change rewrites the approved circuit at once (the code uses
  // it) and resets the assembly; unapplied edits and their undo steps get it too.
  const changePin = (from, to) => {
    try {
      const changed = reassignPin(s.approvedCircuit, s.plan, from, to), swap = p => reassignPin(s.approvedCircuit, p, from, to).plan;
      if (ctx.layoutEdit) {
        ctx.layoutEdit.plan = swap(ctx.layoutEdit.plan);
        for (const step of ctx.layoutEdit.undo) step.plan = swap(step.plan);
        ctx.layoutEdit.baseId = changed.plan.id;
      }
      ctx.ctrl.stampShot(s);
      ctx.ctrl.stampBuilt(s);
      Object.assign(s, {approvedCircuit: changed.draft, draft: structuredClone(changed.draft), plan: changed.plan, layoutConfirmedPlanId: null, review: null,
        regions: {}, intentUploaded: false, assemblyStarted: false, connectionChanged: false});
      s.layoutPositions = planPlacements(s.plan);
      app.parts.register(s.plan, {});
      ctx.save();
      ctx.render();
      app.toast(`${from.slice(4)} 핀을 ${ro(to.slice(4))} 바꿨습니다. 바뀐 연결로 다시 조립해 주세요.`);
    } catch (e) { app.toast(e.message); }
  };

  const pinTriggers = new Map();
  const padCenter = label => { const c = svg.querySelector(`.cp22-uno [data-uno-pin="${label}"]`); return c && {x: +c.getAttribute('cx'), y: +c.getAttribute('cy')}; };

  if (editable) {
    // Grab handles on every breadboard wire end (the drawn end marks carry no ids).
    const board = boardProfile(boardProfileId(plan));
    for (const w of plan.wires) for (const end of ['from', 'to']) {
      if (String(w[end]).startsWith('UNO:')) continue;
      const p = hole(w[end].replace(/^B\d+:/, ''), board);
      svg.append(svgEl('circle', {class: 'cp22-wire-handle', 'data-wire-end': w.id + ':' + end, cx: p.x, cy: p.y, r: 1.6, fill: 'transparent'}));
    }
    // Arduino ends: dropped on another header pin, the pin changes.
    for (const w of plan.wires) {
      const from = [w.from, w.to].find(a => /^UNO:[DA]\d+$/.test(a)), at = from && padCenter(from.slice(4));
      if (at && plan.kind === 'starter-kit' && pinChoices(s.approvedCircuit, from).length)
        svg.append(svgEl('circle', {class: 'cp22-wire-handle cp22-pin-handle', 'data-pin-end': from, 'data-wire-id': w.id, cx: at.x, cy: at.y, r: 0.9, fill: 'transparent'}));
    }
  }

  const spotLayer = svgEl('g', {class: 'cp22-spots'});
  svg.append(spotLayer);
  // While dragging a device only the spot it would land in is drawn, and a
  // light dashed copy marks where it came from.
  const showSpots = d => {
    spotLayer.replaceChildren();
    d.ghost = svgEl('rect', {class: 'cp22-spot-ghost', rx: 1.4, visibility: 'hidden'});
    d.ghost2 = svgEl('rect', {class: 'cp22-spot-ghost is-swap-back', rx: 1.4, visibility: 'hidden'});
    spotLayer.append(d.ghost, d.ghost2);
    d.origin = d.group.cloneNode(true);
    for (const a of ['data-part', 'data-group', 'transform', 'role', 'tabindex', 'aria-label']) d.origin.removeAttribute(a);
    d.origin.setAttribute('class', 'cp22-origin');
    d.origin.setAttribute('aria-hidden', 'true');
    d.group.before(d.origin);
  };
  const putBack = d => { d.group.removeAttribute('transform'); d.group.classList.remove('is-dragging'); };

  canvas.onpointerdown = e => {
    if (e.button !== 0 || !editable || e.target.closest('button,.cp2-pin-menu,[data-pin]')) return;
    const handle = e.target.closest('.cp22-wire-handle'), group = !handle && e.target.closest('.cp22-draggable');
    if (!handle && !group) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    const start = toBoard(e);
    if (handle?.dataset.pinEnd) {
      const from = handle.dataset.pinEnd;
      const choices = pinChoices(s.approvedCircuit, from).filter(c => 'UNO:' + c.pin !== from).map(c => ({...c, ...padCenter(c.pin)})).filter(c => c.x != null);
      drag = {kind: 'pin', from, start, moved: false, targets: choices.filter(c => !c.disabled), blocked: choices.filter(c => c.disabled),
        ghost: svgEl('circle', {class: 'cp22-wire-ghost', r: 1.1, cx: handle.getAttribute('cx'), cy: handle.getAttribute('cy')})};
      svg.append(drag.ghost);
      drag.wireGroup = svg.querySelector(`[data-wire="${handle.dataset.wireId}"]`)?.dataset.group || null;
    } else if (handle) {
      const [wireId, end] = handle.dataset.wireEnd.split(':');
      const ghost = svgEl('circle', {class: 'cp22-wire-ghost', r: 1.1, cx: handle.getAttribute('cx'), cy: handle.getAttribute('cy')});
      svg.append(ghost);
      drag = {kind: 'wire', wireId, end, ghost, start, moved: false, targets: wireEndTargets(plan, wireId, end), group: null};
      drag.wireGroup = svg.querySelector(`[data-wire="${wireId}"]`)?.dataset.group || null;
    } else {
      const c = plan.components.find(x => x.id === group.dataset.part), placements = ctx.layoutEdit?.placements || planPlacements(plan);
      const spots = feasibleSpots(plan, c, placements[c.id], {isDevice: isMovablePart}), body = componentObstacle(c);
      // The other input/output parts, to trade places with when dropped on one (as drawn, a knob's body too).
      const drawn = o => {
        const b = svg.querySelector(`.cp22-draggable[data-part="${CSS.escape(o.id)}"]`)?.getBBox?.();
        return b?.width ? {x1: b.x, y1: b.y, x2: b.x + b.width, y2: b.y + b.height} : partDisplayBox(o);
      };
      const others = plan.components.filter(o => o.id !== c.id && isMovablePart(o)).map(o => ({c: o, body: drawn(o)}));
      drag = {kind: 'part', id: c.id, group, start, moved: false, spots, others, swaps: new Map(), positions: structuredClone(placements),
        center: {x: (body.x1 + body.x2) / 2, y: (body.y1 + body.y2) / 2}};
    }
    svg.classList.remove('cp22-focusing');
    dragFocus(svg, drag.kind === 'part' ? drag.id : drag.wireGroup);
    hover.setCursor('grabbing');
  };

  canvas.onpointermove = e => {
    if (!drag) return;
    const p = toBoard(e), dx = p.x - drag.start.x, dy = p.y - drag.start.y;
    if (!drag.moved && Math.hypot(dx, dy) > 0.8) {
      drag.moved = true;
      svg.classList.add('cp22-show-holes');
      if (drag.kind === 'part') { showSpots(drag); svg.classList.add('cp22-dragging'); }
      else spotLayer.replaceChildren(...drag.targets.map(t => svgEl('circle', {class: 'cp22-hole-target', cx: t.x, cy: t.y, r: 0.75})));
    }
    if (!drag.moved) return;
    if (drag.kind === 'part') {
      drag.group.setAttribute('transform', `translate(${dx} ${dy})`);
      drag.group.classList.add('is-dragging');
      const was = drag.snap, cx = drag.center.x + dx, cy = drag.center.y + dy;
      const over = drag.others.find(o => cx >= o.body.x1 && cx <= o.body.x2 && cy >= o.body.y1 && cy <= o.body.y2);
      let swap = null;
      if (over) {
        if (!drag.swaps.has(over.c.id)) drag.swaps.set(over.c.id, swapSpot(plan, plan.components.find(x => x.id === drag.id), over.c, drag.positions));
        swap = drag.swaps.get(over.c.id);
      }
      drag.snap = swap || nearestSpot(drag.spots, cx, cy);
      if (drag.snap !== was) { markSpot(drag); checkSpot(drag, drag.snap); markSwap(drag); }
      const box = (g, b) => {
        if (!b) { g.setAttribute('visibility', 'hidden'); return; }
        g.setAttribute('x', b.x1); g.setAttribute('y', b.y1); g.setAttribute('width', b.x2 - b.x1); g.setAttribute('height', b.y2 - b.y1);
        g.setAttribute('visibility', 'visible');
      };
      box(drag.ghost, drag.snap?.view);
      box(drag.ghost2, drag.snap?.swap ? drag.snap.otherView : null);
    } else {
      // Snap the ghost onto a valid hole near the pointer. Header pins sit only
      // 1.83 apart: the nearest pin of all is taken, and snapped to only if
      // allowed (a blocked one explains itself on drop).
      const pool = drag.kind === 'pin' ? [...drag.targets, ...drag.blocked] : drag.targets;
      const nearest = pool.map(t => ({t, d: Math.hypot(t.x - p.x, t.y - p.y)})).filter(x => x.d < 2.2).sort((a, b) => a.d - b.d)[0]?.t || null;
      drag.near = nearest;
      drag.snap = nearest && !nearest.disabled ? nearest : null;
      drag.ghost.setAttribute('cx', drag.snap?.x ?? p.x);
      drag.ghost.setAttribute('cy', drag.snap?.y ?? p.y);
      drag.ghost.classList.toggle('is-snapped', !!drag.snap);
    }
  };

  canvas.onpointerup = e => {
    if (!drag) return;
    const d = drag;
    drag = null;
    dragFocus(svg, null);
    setLastPointer({x: e.clientX, y: e.clientY});
    hover.refresh();
    const p = toBoard(e);
    d.ghost?.remove();
    d.origin?.remove();
    spotLayer.replaceChildren();
    svg.classList.remove('cp22-dragging', 'cp22-show-holes');
    // A click on an Arduino end opens the same pin list as the pin itself.
    if (!d.moved) { if (d.kind === 'pin') pinTriggers.get(d.from)?.click(); return; }
    if (d.kind === 'pin') {
      const near = d.near?.disabled && d.near;
      if (d.snap) changePin(d.from, 'UNO:' + d.snap.pin);
      else if (near) fail(`${near.pin}에는 옮길 수 없습니다. ${pinReason(near.reason)}.`);
      return;
    }
    if (d.kind === 'part' && d.snap?.home) { putBack(d); return; }
    markSwap(null);
    const dropped = {id: d.id, dx: p.x - d.start.x, dy: p.y - d.start.y};
    // The spot's layout was already worked out while the part was held there.
    if (d.kind === 'part' && d.snap?.check?.ok && d.snap.check.plan) {
      const r = d.snap.check;
      setLastDrop(dropped);
      commit({plan: r.plan, placements: r.placements, wireEdits: r.wireEdits});
      return;
    }
    if (d.kind === 'part' && d.snap?.swap) {
      const spot = d.snap, candidates = spot.check?.ok === false ? spot.candidates.slice(1) : spot.candidates;
      if (!candidates.length) { putBack(d); fail('두 부품의 자리를 바꿀 수 없습니다.'); return; }
      setLastDrop(dropped);
      void solve({candidates});
      return;
    }
    if (d.kind === 'part' && d.snap?.check?.ok === false) { putBack(d); fail(d.snap.check.message); return; }
    if (d.kind === 'part') { setLastDrop(dropped); dropPart(plan.components.find(c => c.id === d.id), dropped.dx, dropped.dy, d.snap); }
    else if (!d.targets.length) fail('이 점퍼선 끝을 옮길 수 있는 빈 구멍이 같은 줄에 없습니다.');
    else dropWireEnd(d.wireId, d.end, d.snap?.address || nearestHole(plan, p.x, p.y));
  };

  canvas.onpointercancel = () => {
    if (!drag) return;
    markSwap(null);
    dragFocus(svg, null);
    hover.refresh();
    drag.ghost?.remove();
    drag.origin?.remove();
    drag.group?.removeAttribute('transform');
    spotLayer.replaceChildren();
    svg.classList.remove('cp22-dragging', 'cp22-show-holes');
    drag = null;
  };

  // A menu on each Arduino pin a wire uses: the pins it may move to, with the
  // reason a pin cannot take it.
  const pinPositions = [];
  for (const pinWire of (plan.kind === 'starter-kit' ? plan.wires : [])) {
    const from = [pinWire.from, pinWire.to].find(a => /^UNO:[DA]\d+$/.test(a)), choices = pinChoices(s.approvedCircuit, from);
    if (!choices.length) continue;
    const pin = [...canvas.querySelectorAll('[data-pin]')].find(el => el.dataset.pin === from);
    if (!pin) continue;
    const caption = pin.querySelector('text'), rect = pin.querySelector('rect');
    // A caret beside an external pin label (Uno header pins have no room; the pin opens the menu).
    if (!pin.closest('.cp22-uno')) {
      const cx = +rect.getAttribute('x') + +rect.getAttribute('width') - 2.2, cy = +rect.getAttribute('y') + +rect.getAttribute('height') / 2;
      caption.setAttribute('x', String(+caption.getAttribute('x') - 0.7));
      pin.append(svgEl('path', {d: `M${cx - 0.8} ${cy - 0.45} L${cx} ${cy + 0.45} L${cx + 0.8} ${cy - 0.45}`, fill: 'none', stroke: caption.getAttribute('fill'),
        'stroke-width': '.35', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'pointer-events': 'none'}));
    }
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'cp2-pin-trigger';
    trigger.setAttribute('aria-label', from.slice(4) + ' 핀 변경');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('aria-haspopup', 'menu');
    trigger.disabled = disabled;
    const menu = document.createElement('div');
    menu.className = 'cp2-pin-menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', '아두이노 핀 선택');
    menu.hidden = true;
    const closeMenu = () => { menu.hidden = true; trigger.setAttribute('aria-expanded', 'false'); trigger.focus(); };
    for (const c of choices) {
      const current = 'UNO:' + c.pin === from;
      const option = document.createElement('button');
      option.type = 'button';
      option.setAttribute('role', 'menuitemradio');
      option.setAttribute('aria-checked', String(current));
      option.disabled = c.disabled;
      option.innerHTML = `<strong>${esc(c.pin)}</strong><span>${esc(c.reason ? pinReason(c.reason) : current ? '현재 핀' : UNO_PWM.includes(c.pin) ? '사용 가능(PWM)' : '사용 가능')}</span>`;
      option.onclick = ev => { ev.stopPropagation(); if (!current) changePin(from, 'UNO:' + c.pin); else closeMenu(); };
      menu.append(option);
    }
    const position = () => {
      const r = pin.querySelector('rect').getBoundingClientRect(), base = canvas.getBoundingClientRect();
      Object.assign(trigger.style, {left: r.left - base.left + 'px', top: r.top - base.top + 'px', width: r.width + 'px', height: r.height + 'px'});
      menu.style.left = Math.max(4, Math.min(r.left - base.left, base.width - 224)) + 'px';
      const below = base.bottom - r.bottom, above = r.top - base.top, up = below < 160 && above > below;
      menu.dataset.direction = up ? 'up' : 'down';
      menu.style.top = up ? 'auto' : r.bottom - base.top + 6 + 'px';
      menu.style.bottom = up ? base.bottom - r.top + 6 + 'px' : 'auto';
      menu.style.maxHeight = Math.max(80, (up ? above : below) - 12) + 'px';
    };
    trigger.onclick = ev => {
      ev.stopPropagation();
      const opening = menu.hidden;
      for (const other of canvas.querySelectorAll('.cp2-pin-menu')) other.hidden = true;
      for (const other of canvas.querySelectorAll('.cp2-pin-trigger')) other.setAttribute('aria-expanded', 'false');
      menu.hidden = !opening;
      trigger.setAttribute('aria-expanded', String(!menu.hidden));
      position();
      if (!menu.hidden) menu.querySelector('button:not(:disabled)')?.focus();
    };
    menu.onkeydown = ev => {
      ev.stopPropagation();
      const options = [...menu.querySelectorAll('button:not(:disabled)')], i = options.indexOf(document.activeElement);
      if (ev.key === 'Escape') closeMenu();
      else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(ev.key)) {
        ev.preventDefault();
        options[ev.key === 'Home' ? 0 : ev.key === 'End' ? options.length - 1 : (i + (ev.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length]?.focus();
      }
    };
    pin.onclick = ev => { ev.stopPropagation(); trigger.click(); };
    canvas.append(trigger, menu);
    pinPositions.push(position);
    pinTriggers.set(from, trigger);
  }
  if (pinPositions.length) {
    root._pinObserver = new ResizeObserver(() => pinPositions.forEach(position => position()));
    root._pinObserver.observe(canvas);
  }

  return {isDragging: () => !!drag};
}
