// Selecting several part boxes: drag a rectangle over the photo (Shift adds
// to the selection), or Shift-click boxes. A small menu under the selection
// offers "프롬프트에 삽입" and, once judged, "동작 재진단".
import {esc} from '../ui/dom.js';

const MOVE_THRESHOLD = 4;
const ICONS = {
  prompt: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5a1 1 0 0 1 2 0v6h6a1 1 0 1 1 0 2h-6v6a1 1 0 1 1-2 0v-6H5a1 1 0 1 1 0-2h6V5z"/></svg>',
  retest: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17.65 6.35A7.95 7.95 0 0 0 12 4a8 8 0 1 0 7.73 10h-2.08A6 6 0 1 1 12 6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z"/></svg>',
};
const overlap = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

export function createSelection(ctx) {
  const {app, el} = ctx;
  let selected = new Set(), drag = null, rectEl = null, menuEl = null, keepOnNextClick = false;

  const valid = list => {
    const known = new Set(app.parts.list().map(c => String(c.id))), seen = new Set();
    return (list || []).map(id => String(id ?? '').trim()).filter(id => id && known.has(id) && !seen.has(id) && seen.add(id));
  };
  const componentsOf = list => valid(list).map(id => app.parts.list().find(c => String(c.id) === id));
  const registeredBoxes = () => [...el.overlay.querySelectorAll('.bounding-box.box-registered[data-comp-id]')];

  function syncClasses() {
    selected = new Set(valid([...selected]));
    for (const box of registeredBoxes()) {
      const on = selected.has(box.dataset.compId || '');
      box.classList.toggle('is-viewfinder-selected', on);
      box.setAttribute('aria-selected', on ? 'true' : 'false');
    }
    el.container.classList.toggle('has-viewfinder-component-selection', selected.size > 0);
  }

  function closeMenu() { menuEl?.remove(); menuEl = null; }

  // Under the selected boxes (above them when there is no room), inside the camera panel.
  function placeMenu(menu, list) {
    const rects = registeredBoxes().filter(b => list.includes(b.dataset.compId || '')).map(b => b.getBoundingClientRect()).filter(r => r.width > 0 && r.height > 0);
    const c = el.container.getBoundingClientRect(), m = menu.getBoundingClientRect(), margin = 10;
    if (!c.width || !c.height) return;
    const a = rects.length
      ? {left: Math.min(...rects.map(r => r.left)), right: Math.max(...rects.map(r => r.right)), top: Math.min(...rects.map(r => r.top)), bottom: Math.max(...rects.map(r => r.bottom))}
      : {left: c.left + c.width / 2, right: c.left + c.width / 2, top: c.top + c.height / 2, bottom: c.top + c.height / 2};
    let left = (a.left + a.right) / 2 - m.width / 2, top = a.bottom + margin;
    if (top + m.height > c.bottom - margin) top = a.top - m.height - margin;
    left = Math.max(c.left + margin, Math.min(left, c.right - m.width - margin));
    top = Math.max(c.top + margin, Math.min(top, c.bottom - m.height - margin));
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
  }

  function openMenu(list) {
    const components = componentsOf(list);
    closeMenu();
    if (!components.length) return;
    const planIds = components.map(c => c.cp2ComponentId).filter(Boolean).map(String);
    let retest = [];
    try { retest = planIds.length ? app.hooks.retestable?.(planIds) || [] : []; } catch { retest = []; }
    const menu = document.createElement('div');
    menu.className = 'viewfinder-selection-action-menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', '선택 장치 작업');
    const title = components.length > 1 ? `${components.length}개 장치 선택` : (ctx.partLabel(components[0]) || '장치 선택');
    menu.innerHTML = `<div class="viewfinder-selection-action-menu-title">${esc(title)}</div>`
      + `<button type="button" class="viewfinder-selection-action-item" data-action="prompt" role="menuitem">${ICONS.prompt}<span>프롬프트에 삽입</span></button>`
      + (retest.length ? `<button type="button" class="viewfinder-selection-action-item" data-action="retest" role="menuitem">${ICONS.retest}<span>동작 재진단</span></button>` : '');
    Object.assign(menu.style, {left: '-10000px', top: '-10000px'});
    menu.addEventListener('pointerdown', event => { event.preventDefault(); event.stopPropagation(); });
    menu.addEventListener('click', event => {
      const item = event.target.closest?.('.viewfinder-selection-action-item');
      if (!item || !menu.contains(item)) return;
      event.preventDefault();
      event.stopPropagation();
      closeMenu();
      ctx.menu.run(item.dataset.action || '', components);
    });
    document.body.appendChild(menu);
    menuEl = menu;
    requestAnimationFrame(() => { placeMenu(menu, valid(list)); menu.classList.add('is-open'); });
  }

  function set(list, {updateMenu = false, openMenu: open = false} = {}) {
    selected = new Set(valid(list));
    syncClasses();
    if (!updateMenu) return;
    if (!selected.size) closeMenu();
    else if (open || menuEl) openMenu([...selected]);
  }

  function clear() {
    if (selected.size) { selected.clear(); keepOnNextClick = false; }
    syncClasses();
    closeMenu();
  }

  const available = () => !!app.project()?.detectedBoxes?.length && !ctx.view.choiceVisible() && ctx.view.showingMedia();
  const ignored = target => {
    const node = target instanceof Element ? target : target?.parentElement;
    if (!node || !el.container.contains(node)) return true;
    return !!node.closest('.bounding-box, .pin-donut-layer, .viewfinder-toast, .scan-choice-panel, button, select, input, textarea, [contenteditable="true"]');
  };
  const clamp = (x, y, r) => ({x: Math.max(0, Math.min(r.width, x - r.left)), y: Math.max(0, Math.min(r.height, y - r.top))});

  function update(point) {
    if (!rectEl || rectEl.parentElement !== el.overlay) {
      rectEl = Object.assign(document.createElement('div'), {className: 'viewfinder-selection-rect'});
      el.overlay.appendChild(rectEl);
    }
    const left = Math.min(drag.x, point.x), top = Math.min(drag.y, point.y), width = Math.abs(point.x - drag.x), height = Math.abs(point.y - drag.y);
    Object.assign(rectEl.style, {left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`});
    const area = {left: drag.rect.left + left, top: drag.rect.top + top, right: drag.rect.left + left + width, bottom: drag.rect.top + top + height};
    const next = new Set(drag.base);
    for (const box of registeredBoxes()) {
      const id = box.dataset.compId || '';
      if (!id) continue;
      if (overlap(area, box.getBoundingClientRect())) next.add(id);
      else if (!drag.extend) next.delete(id);
    }
    set([...next]);
  }

  function finish(cancelled = false) {
    document.removeEventListener('pointermove', onMove);
    document.removeEventListener('pointerup', onUp);
    document.removeEventListener('pointercancel', onCancel);
    el.container.classList.remove('is-selecting-components');
    document.body.classList.remove('is-viewfinder-action-dragging');
    rectEl?.remove();
    rectEl = null;
    const state = drag;
    drag = null;
    if (!state || cancelled) return;
    if (!state.moved && !state.extend) { clear(); return; }
    if (state.moved && selected.size) { keepOnNextClick = true; openMenu([...selected]); }
  }
  function onMove(event) {
    if (!drag) return;
    const point = clamp(event.clientX, event.clientY, drag.rect);
    if (!drag.moved && Math.hypot(point.x - drag.x, point.y - drag.y) < MOVE_THRESHOLD) return;
    drag.moved = true;
    el.container.classList.add('is-selecting-components');
    event.preventDefault();
    update(point);
  }
  function onUp(event) { if (drag?.moved) event.preventDefault(); finish(); }
  function onCancel() { finish(true); }

  el.container.addEventListener('pointerdown', event => {
    if (!available() || event.button !== 0 || event.pointerType === 'touch' || ignored(event.target)) return;
    const rect = el.overlay.getBoundingClientRect();
    if (!rect.width || !rect.height || event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) return;
    const start = clamp(event.clientX, event.clientY, rect);
    drag = {...start, rect, moved: false, extend: !!event.shiftKey, base: event.shiftKey ? new Set(selected) : new Set()};
    ctx.menu.close(true);
    closeMenu();
    document.body.classList.add('is-viewfinder-action-dragging');
    event.preventDefault();
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onCancel);
  });

  // A click elsewhere ends the selection (not the click that ends a drag inside the camera).
  document.addEventListener('click', event => {
    if (!selected.size || drag) return;
    const node = event.target instanceof Element ? event.target : event.target?.parentElement;
    if (node?.closest?.('.viewfinder-selection-action-menu')) return;
    const inside = !!node && el.container.contains(node);
    if (keepOnNextClick && inside) { keepOnNextClick = false; return; }
    keepOnNextClick = false;
    clear();
  });

  return {ids: () => [...selected], set, clear, syncClasses};
}
