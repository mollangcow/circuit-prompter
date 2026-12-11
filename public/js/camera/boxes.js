// app.boxes: the part boxes over the photo (#bbox-overlay > div.bounding-box),
// placed in % of the photo from the 0-1000 coordinates (the overlay hugs
// #media-wrapper). A box tied to a plan part with a pin is "registered":
// labelled with the part's Korean name and its pins, and pressing it opens the
// radial menu. Any other box (a plain resistor the scan kept) is drawn inert.
import {esc} from '../ui/dom.js';
import {boxDisplayName, potHint} from './detected-names.mjs';
import {pinSummary} from './plan-parts.mjs';
import {resolveLabelCollisions} from './label-collisions.js';

const NAME_MAX = 24;
const limit = name => Array.from(String(name || '').trim()).slice(0, NAME_MAX).join('');

export function createBoxes(ctx) {
  const {app, el} = ctx;
  let labelFrame = 0;

  const planPart = id => app.parts.plan()?.components?.find(c => c.id === id) || null;
  // The Korean label: the plan part's name, or the kind of an untied box (from the plan feature).
  function nameOf(component, box) {
    try {
      if (component?.cp2ComponentId) { const c = planPart(component.cp2ComponentId); return (c && app.hooks.partName?.(c)) || ''; }
      return app.hooks.kindName?.(box) || '';
    } catch { return ''; }
  }

  function scheduleLabels() {
    cancelAnimationFrame(labelFrame);
    labelFrame = requestAnimationFrame(() => { labelFrame = 0; resolveLabelCollisions(el.overlay); });
  }

  function bindRegistered(div, component) {
    div.draggable = false;
    div.addEventListener('pointerdown', event => ctx.menu.press(event, component, div));
    div.addEventListener('dragstart', event => event.preventDefault());
    div.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      if (ctx.menu.takeClickSuppression()) return;
      if (!event.shiftKey) return;
      // Shift-click adds the part to the selection or takes it out.
      const ids = new Set(ctx.selection.ids()), id = String(component.id);
      if (ids.has(id)) ids.delete(id); else ids.add(id);
      ctx.selection.set([...ids], {updateMenu: true, openMenu: ids.size > 0});
      ctx.menu.close(true);
    });
  }

  function drawBox(box, idx, components) {
    const [ymin, xmin, ymax, xmax] = box.box;
    const linked = components.find(c => c.boxIdx === idx);
    const registered = !!(linked && String(linked.pin || '').trim());
    const div = document.createElement('div');
    div.className = `bounding-box ${registered ? 'box-registered' : 'box-unregistered'}`;
    div.dataset.boxIdx = idx;
    if (registered) div.dataset.compId = String(linked.id);
    if (linked?.cp2ComponentId) div.dataset.part = linked.cp2ComponentId;
    Object.assign(div.style, {top: `${ymin / 10}%`, left: `${xmin / 10}%`, height: `${(ymax - ymin) / 10}%`, width: `${(xmax - xmin) / 10}%`});
    const label = [nameOf(linked, box) || (registered ? limit(linked.name) || 'Component' : boxDisplayName(box))];
    const pot = potHint(box);
    if (pot) label.push(pot);
    const pins = registered ? pinSummary(linked) : '';
    div.innerHTML = `<span class="box-label"><span class="box-label-text">${esc(label.join(' · '))}</span></span>${pins ? `<span class="box-pin-tag">${esc(pins)}</span>` : ''}`;
    if (registered) bindRegistered(div, linked);
    return div;
  }

  function render() {
    ctx.menu.close(true);
    el.overlay.innerHTML = '';
    const project = app.project(), boxes = project?.detectedBoxes || [], components = project?.components || [];
    if (!boxes.length) ctx.selection.clear();
    else {
      boxes.forEach((box, idx) => { if (Array.isArray(box?.box)) el.overlay.append(drawBox(box, idx, components)); });
      ctx.selection.syncClasses();
      scheduleLabels();
    }
    // The boxes are new elements: features put their marks back on them now (passed, busy, values).
    try { app.hooks.onBoxesDrawn?.(); } catch (error) { console.warn(error); }
    app.emit('boxes-drawn');
  }

  return {render, scheduleLabels};
}
