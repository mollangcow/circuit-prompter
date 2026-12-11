// The radial menu on a part box (#pin-donut-layer). Pressing a box opens it
// around the box; dragging onto a segment and letting go runs that action:
// "프롬프트에 삽입" (up) always, "동작 재진단" (down) once the diagnosis has
// judged the part. A press without a drag closes it again with a hint.
// With several parts selected, the menu acts on all of them.

const SVG_NS = 'http://www.w3.org/2000/svg';
const SIZE = 376, INNER = 88, OUTER = 140, GAP = 0.075, ICON_RADIUS = 114, TOOLTIP_RADIUS = 174;
const MOVE_THRESHOLD = 6;
const ACTIONS = [
  {action: 'prompt', label: '프롬프트에 삽입', centerAngle: -Math.PI / 2},
  {action: 'retest', label: '동작 재진단', centerAngle: Math.PI / 2},
];

const polar = (cx, cy, r, a) => ({x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r});
const pt = p => `${p.x.toFixed(3)} ${p.y.toFixed(3)}`;
const normAngle = a => ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
function inArc(angle, start, end) {
  if (end - start >= Math.PI * 2) return true;
  const a = normAngle(angle), s = normAngle(start), e = normAngle(end);
  return s <= e ? a >= s && a <= e : a >= s || a <= e;
}
const inside = (node, x, y) => {
  if (!node || !Number.isFinite(x) || !Number.isFinite(y)) return false;
  const r = node.getBoundingClientRect();
  return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
};

// A ring segment with rounded corners.
function segmentPath(cx, cy, inner, outer, start, end) {
  const sweep = Math.max(0.001, end - start), corner = Math.min(12, (outer - inner) * 0.38);
  const oc = Math.min(corner / outer, sweep * 0.28), ic = Math.min(corner / inner, sweep * 0.28), inset = Math.min(corner * 1.1, (outer - inner) * 0.38);
  const large = sweep > Math.PI ? 1 : 0;
  return [
    `M ${pt(polar(cx, cy, outer, start + oc))}`,
    `A ${outer} ${outer} 0 ${large} 1 ${pt(polar(cx, cy, outer, end - oc))}`,
    `Q ${pt(polar(cx, cy, outer, end))} ${pt(polar(cx, cy, outer - inset, end))}`,
    `L ${pt(polar(cx, cy, inner + inset, end))}`,
    `Q ${pt(polar(cx, cy, inner, end))} ${pt(polar(cx, cy, inner, end - ic))}`,
    `A ${inner} ${inner} 0 ${large} 0 ${pt(polar(cx, cy, inner, start + ic))}`,
    `Q ${pt(polar(cx, cy, inner, start))} ${pt(polar(cx, cy, inner + inset, start))}`,
    `L ${pt(polar(cx, cy, outer - inset, start))}`,
    `Q ${pt(polar(cx, cy, outer, start))} ${pt(polar(cx, cy, outer, start + oc))}`,
    'Z',
  ].join(' ');
}

function svg(tag, attrs, parent) {
  const node = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, String(v)));
  parent?.appendChild(node);
  return node;
}

function actionIcon(action, label, x, y) {
  const g = svg('g', {class: 'component-action-donut-icon', transform: `translate(${x.toFixed(3)} ${y.toFixed(3)})`, 'aria-label': label});
  g.dataset.action = action;
  svg('circle', {class: 'component-action-donut-icon-hitarea', r: 28}, g);
  if (action === 'prompt') {
    svg('line', {x1: -9, y1: 0, x2: 9, y2: 0}, g);
    svg('line', {x1: 0, y1: -9, x2: 0, y2: 9}, g);
  } else {
    // A circular arrow (again).
    svg('path', {d: 'M 9 0 A 9 9 0 1 1 6.36 -6.36'}, g);
    svg('polygon', {points: '10.6,-2.2 3.8,-4.6 8.9,-9.6'}, g);
  }
  return g;
}

export function createRadialMenu(ctx) {
  const {app, el} = ctx;
  const layer = el.layer;
  let ids = [], actions = ['prompt'], closeTimer = 0, intent = null, suppressClick = false;

  const findComponents = list => {
    const all = app.parts.list(), seen = new Set();
    return list.map(id => String(id)).filter(id => id && !seen.has(id) && seen.add(id)).map(id => all.find(c => String(c.id) === id)).filter(Boolean);
  };
  const items = () => ACTIONS.filter(item => actions.includes(item.action)).map(item => ({
    ...item, startAngle: item.centerAngle - Math.PI / 3 + GAP, endAngle: item.centerAngle + Math.PI / 3 - GAP,
  }));
  const menuEl = () => layer.querySelector('.component-action-donut-menu');

  // The parts the diagnosis can judge again ([] when none).
  function retestable(components) {
    const planIds = components.map(c => c.cp2ComponentId).filter(Boolean).map(String);
    try { return planIds.length ? app.hooks.retestable?.(planIds) || [] : []; } catch { return []; }
  }

  function close(immediate = false) {
    ids = [];
    clearTimeout(closeTimer);
    const menu = layer.querySelector('.pin-donut-menu');
    if (immediate || !menu) {
      layer.innerHTML = '';
      layer.classList.remove('is-active');
      layer.classList.add('hidden');
      return;
    }
    menu.classList.remove('is-open');
    menu.classList.add('is-closing');
    layer.classList.remove('is-active');
    closeTimer = setTimeout(() => { layer.innerHTML = ''; layer.classList.add('hidden'); }, 180);
  }

  // Which action lies under a pointer position ('' outside the ring).
  function actionAt(menu, event) {
    const rect = menu?.getBoundingClientRect();
    if (!rect?.width || !rect.height) return '';
    const dx = (event.clientX - rect.left) * (SIZE / rect.width) - SIZE / 2, dy = (event.clientY - rect.top) * (SIZE / rect.height) - SIZE / 2;
    const d = Math.hypot(dx, dy);
    if (d < INNER || d > OUTER) return '';
    return items().find(item => inArc(Math.atan2(dy, dx), item.startAngle, item.endAngle))?.action || '';
  }
  function atCore(menu, event) {
    const rect = menu?.getBoundingClientRect();
    if (!rect?.width || !rect.height) return false;
    return Math.hypot((event.clientX - rect.left) * (SIZE / rect.width) - SIZE / 2, (event.clientY - rect.top) * (SIZE / rect.height) - SIZE / 2) < INNER;
  }

  // Highlight a segment and show its name beside it (kept inside the camera panel).
  function hover(menu, action = '') {
    if (!menu) return;
    menu.querySelectorAll('.component-action-donut-segment, .component-action-donut-icon').forEach(node => {
      const on = !!action && node.dataset.action === action;
      node.classList.toggle('pin-donut-over', on);
      node.classList.toggle('is-over', on);
    });
    const tip = menu.querySelector('.component-action-donut-tooltip'), item = action ? items().find(i => i.action === action) : null;
    if (!tip) return;
    if (!item) { tip.classList.remove('is-visible'); tip.textContent = ''; return; }
    const p = polar(SIZE / 2, SIZE / 2, TOOLTIP_RADIUS, item.centerAngle);
    tip.textContent = item.label;
    tip.style.left = `${p.x}px`;
    tip.style.top = `${p.y}px`;
    tip.classList.add('is-visible');
    const bounds = el.container.getBoundingClientRect(), m = menu.getBoundingClientRect(), t = tip.getBoundingClientRect(), margin = 10;
    if (!m.width || !m.height) return;
    const dx = t.left < bounds.left + margin ? bounds.left + margin - t.left : t.right > bounds.right - margin ? bounds.right - margin - t.right : 0;
    const dy = t.top < bounds.top + margin ? bounds.top + margin - t.top : t.bottom > bounds.bottom - margin ? bounds.bottom - margin - t.bottom : 0;
    if (dx || dy) {
      tip.style.left = `${p.x + dx * SIZE / m.width}px`;
      tip.style.top = `${p.y + dy * SIZE / m.height}px`;
    }
  }

  function run(action, components) {
    const parts = findComponents(components.map(c => c?.id));
    if (!parts.length) { close(); return; }
    if (action === 'prompt') {
      if (app.chat?.insertParts?.(parts.map(c => c.id))) {
        ctx.selection.clear();
        // The chat opens so the inserted parts can be seen and sent.
        app.emit('chat-open');
      }
    } else if (action === 'retest') {
      const planIds = retestable(parts);
      let started = false;
      try { started = !!(planIds.length && app.hooks.retest?.(planIds, 'ibb')); } catch (error) { console.warn(error); }
      if (started) ctx.selection.clear();
    }
    close();
  }

  function open(sourceBox, components) {
    const parts = findComponents(components.map(c => c?.id));
    if (!parts.length) return false;
    clearTimeout(closeTimer);
    close(true);
    ids = parts.map(c => String(c.id));
    actions = retestable(parts).length ? ['prompt', 'retest'] : ['prompt'];
    layer.classList.remove('hidden', 'is-active');
    const source = sourceBox.getBoundingClientRect();
    let base = layer.getBoundingClientRect();
    if (!base.width || !base.height) base = el.wrapper.getBoundingClientRect();
    if (!base.width || !base.height) { close(true); return false; }
    const count = parts.length > 1 ? `${parts.length}개 장치` : (ctx.partLabel(parts[0]) || '장치');

    const menu = document.createElement('div');
    menu.className = 'pin-donut-menu component-action-donut-menu';
    Object.assign(menu.style, {left: `${source.left - base.left + source.width / 2}px`, top: `${source.top - base.top + source.height / 2}px`, width: `${SIZE}px`, height: `${SIZE}px`});
    menu.dataset.componentIds = ids.join(',');
    menu.setAttribute('aria-label', `${count} 액션 선택`);
    const wheel = svg('svg', {class: 'pin-donut-wheel component-action-donut-wheel', viewBox: `0 0 ${SIZE} ${SIZE}`, 'aria-hidden': 'true'});
    items().forEach(({action, label, startAngle, endAngle, centerAngle}, index) => {
      const segment = svg('path', {class: 'pin-donut-segment component-action-donut-segment', d: segmentPath(SIZE / 2, SIZE / 2, INNER, OUTER, startAngle, endAngle), 'aria-label': label}, wheel);
      segment.dataset.action = action;
      segment.style.setProperty('--item-delay', `${index * 22}ms`);
      const p = polar(SIZE / 2, SIZE / 2, ICON_RADIUS, centerAngle), icon = actionIcon(action, label, p.x, p.y);
      wheel.appendChild(icon);
      for (const node of [segment, icon]) {
        node.addEventListener('mouseenter', () => hover(menu, action));
        node.addEventListener('mouseleave', () => hover(menu, ''));
        node.addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); run(action, findComponents(ids)); });
      }
    });
    menu.appendChild(wheel);
    menu.insertAdjacentHTML('beforeend', '<div class="component-action-donut-tooltip" aria-hidden="true"></div>'
      + '<div class="pin-donut-core-effect component-action-donut-core-effect" aria-hidden="true"><span class="pin-donut-core-effect-wave"></span><span class="pin-donut-core-effect-wave pin-donut-core-effect-wave-delay-1"></span><span class="pin-donut-core-effect-wave pin-donut-core-effect-wave-delay-2"></span></div>'
      + `<div class="pin-donut-core component-action-donut-core"><span class="component-action-donut-core-title">${parts.length}개 장치</span></div>`);
    layer.appendChild(menu);
    layer.classList.add('is-active');
    menu.classList.add('is-open');
    return true;
  }

  // Dragging from a box: a chip follows the pointer and the segment under it lights up.
  const dragLock = on => {
    document.body.classList.toggle('is-viewfinder-action-dragging', on);
    if (on) { try { const s = getSelection(); if (s && !s.isCollapsed) s.removeAllRanges(); } catch { /* no selection */ } }
  };
  const registeredBoxes = () => [...el.overlay.querySelectorAll('.bounding-box.box-registered[data-comp-id]')];

  function endIntent() {
    document.removeEventListener('pointermove', onMove, true);
    document.removeEventListener('pointerup', onEnd, true);
    document.removeEventListener('pointercancel', onEnd, true);
    dragLock(false);
    if (intent?.hasCapture) { try { intent.sourceBox.releasePointerCapture(intent.pointerId); } catch { /* already released */ } }
    intent?.preview?.remove();
    hover(menuEl(), '');
    intent = null;
  }

  function startDrag(state, event) {
    state.started = true;
    suppressClick = true;
    dragLock(true);
    try { state.sourceBox.setPointerCapture(state.pointerId); state.hasCapture = true; } catch { /* not capturable */ }
    const preview = document.createElement('div');
    preview.className = 'viewfinder-component-drag-preview is-floating';
    preview.textContent = state.components.length > 1 ? `${state.components.length}개 장치` : (ctx.partLabel(state.components[0]) || '장치');
    document.body.appendChild(preview);
    state.preview = preview;
    const dragged = state.components.map(c => String(c.id));
    registeredBoxes().forEach(box => { if (dragged.includes(box.dataset.compId || '')) box.classList.add('is-component-prompt-dragging'); });
  }

  function onMove(event) {
    const state = intent;
    if (!state) return;
    if (event.cancelable) event.preventDefault();
    event.stopPropagation();
    if (!state.started) {
      if (Math.hypot(event.clientX - state.startX, event.clientY - state.startY) < MOVE_THRESHOLD) return;
      startDrag(state, event);
    }
    if (!state.opened) state.opened = open(state.sourceBox, state.components);
    if (state.preview) { state.preview.style.left = `${event.clientX}px`; state.preview.style.top = `${event.clientY}px`; }
    const menu = menuEl();
    if (!inside(el.container, event.clientX, event.clientY)) { state.action = ''; hover(menu, ''); return; }
    const over = inside(menu, event.clientX, event.clientY) ? actionAt(menu, event) : '';
    if (over) state.action = over;
    else if (inside(menu, event.clientX, event.clientY) && atCore(menu, event)) state.action = '';
    hover(menu, over || state.action || '');
  }

  function onEnd(event) {
    const state = intent;
    if (!state) return;
    if (state.started) {
      if (event?.cancelable) event.preventDefault();
      event?.stopPropagation();
      let handled = false;
      if (event && inside(el.container, event.clientX, event.clientY)) {
        const menu = menuEl(), action = (inside(menu, event.clientX, event.clientY) ? actionAt(menu, event) : '') || state.action;
        if (action) { run(action, state.components); handled = true; }
      }
      endIntent();
      registeredBoxes().forEach(box => box.classList.remove('is-component-prompt-dragging'));
      if (state.opened && !handled) close();
      setTimeout(() => { suppressClick = false; }, 0);
      return;
    }
    if (state.opened) {
      suppressClick = true;
      endIntent();
      close();
      ctx.notice('드래그해서 메뉴를 이용하세요.', 1500);
      setTimeout(() => { suppressClick = false; }, 0);
      return;
    }
    endIntent();
  }

  // A press on a registered box (not with Shift: that toggles the selection).
  function press(event, component, sourceBox) {
    if (!event || event.button !== 0 || event.shiftKey) return;
    const selected = ctx.selection.ids(), id = String(component.id);
    const components = selected.includes(id) ? findComponents(selected) : [component];
    if (!components.length) return;
    intent = {sourceBox, components, startX: event.clientX, startY: event.clientY, pointerId: event.pointerId, opened: open(sourceBox, components), started: false, preview: null, action: '', hasCapture: false};
    document.addEventListener('pointermove', onMove, true);
    document.addEventListener('pointerup', onEnd, true);
    document.addEventListener('pointercancel', onEnd, true);
  }

  // A press outside the open menu closes it; so does Escape.
  document.addEventListener('pointerdown', event => {
    const menu = layer.classList.contains('is-active') ? layer.querySelector('.pin-donut-menu') : null;
    if (!menu) return;
    const target = event.target instanceof Element ? event.target : event.target?.parentElement;
    const hit = target?.closest?.('.pin-donut-core, .pin-donut-segment, .component-action-donut-menu');
    if (hit && menu.contains(hit)) return;
    close();
    if (event.cancelable) event.preventDefault();
    event.stopPropagation();
  }, true);
  document.addEventListener('keydown', event => { if (event.key === 'Escape') close(); });

  return {
    open, close, press, run,
    takeClickSuppression() { const was = suppressClick; suppressClick = false; return was; },
  };
}
