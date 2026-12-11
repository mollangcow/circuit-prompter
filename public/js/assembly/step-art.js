// Pictures for the step list and the step's part list: a part's drawing, or
// a jumper wire in the colour the board gives it (its device's colour, else
// the power or GND colour).
import {diagram} from '../domain/catalog.mjs';
import {deviceGroups} from '../domain/board-groups.mjs';
import {partColor} from '../domain/part-colors.mjs';
import {wireColor} from '../domain/wire-style.mjs';
import {esc} from '../ui/dom.js';
import {signs} from './step-board.js';

export const typeOf = c => ({rgb: 'rgb-led', button: 'pushbutton'})[c.type] || c.type || c.catalogId;

export function wireColors(plan) {
  const out = new Map();
  for (const g of deviceGroups(plan)) { const color = partColor(g.device, plan.components); for (const id of g.wires) out.set(id, color); }
  for (const w of plan.wires || []) if (!out.has(w.id)) out.set(w.id, wireColor(plan, w));
  return out;
}

export const wireArt = color => `<svg viewBox="0 0 24 16" aria-hidden="true"><path d="M4 12C7 3 17 3 20 12" fill="none" stroke="${color}" stroke-width="2.4" stroke-linecap="round"/><circle cx="4" cy="12" r="2.4" fill="${color}"/><circle cx="20" cy="12" r="2.4" fill="${color}"/></svg>`;
export const USB_ART = '<svg viewBox="0 0 24 16" aria-hidden="true"><path d="M2 8h7" fill="none" stroke="#64748b" stroke-width="2.4" stroke-linecap="round"/><rect x="9" y="4" width="7" height="8" rx="1.6" fill="#64748b"/><rect x="16" y="5.5" width="6" height="5" rx="1" fill="none" stroke="#64748b" stroke-width="1.6"/></svg>';
export const partArt = type => diagram(type).replace('<svg', '<svg aria-hidden="true"');
const itemArt = (item, colors) => item.kind === 'part' ? partArt(typeOf(item.component)) : wireArt(colors.get(item.id) || '#64748b');

// Closed steps: one picture per kind of item, with a count when there are several.
export function itemIcons(items, colors) {
  const groups = new Map();
  for (const it of items) {
    const key = it.kind === 'part' ? 'part:' + typeOf(it.component) : 'wire:' + (colors.get(it.id) || '');
    const g = groups.get(key);
    if (g) g.n++; else groups.set(key, {it, n: 1});
  }
  return [...groups.values()].map(({it, n}) => `<span class="cp22-li-icon">${itemArt(it, colors)}${n > 1 ? `<b>${n}</b>` : ''}</span>`).join('');
}

// The open step: one row per part or wire, the picture and the name. Where
// each leg or wire end goes is in the board drawing; only what the drawing
// cannot show (which leg is the long one) is listed under the name.
export function itemRows(stage, colors) {
  return stage.items.map((it, i) => {
    const g = stage.guides?.[i] || {name: stage.lines?.[i] || ''};
    const orient = g.orient?.length ? `<ul class="cp22-orient">${g.orient.map(r => typeof r === 'string' ? `<li class="is-note">${esc(r)}</li>`
      : `<li><b>${esc(r[0])}</b>${r[1] ? `<i style="background:${r[1]}"></i>` : `<i class="is-mark" style="rotate:${({right: 90, bottom: 180, left: 270})[r[3]] || 0}deg">▲</i>`}<span>${esc(r[2])}</span></li>`).join('')}</ul>` : '';
    return `<li class="cp22-line"><span class="cp22-line-art">${itemArt(it, colors)}</span><div class="cp22-line-body"><b class="cp22-line-name">${signs(g.name)}</b>${orient}${g.warn ? `<p class="cp22-warn">${esc(g.warn)}</p>` : ''}</div></li>`;
  }).join('');
}
