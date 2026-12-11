// Small helpers shared across the domain modules: the breadboard geometry
// (re-exported from board-profile.mjs), ids, HTML escaping, and the plan
// summary given to the AI.
export {BOARD,hole} from './board-profile.mjs';
export function uid(prefix='id') { return `${prefix}-${globalThis.crypto.randomUUID()}`; }
export function esc(s) { return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
export function cpContext(plan) {return plan.components.map(c=>({id:c.id,name:c.name,type:c.type,pins:c.pins||{},terminals:c.terminals,source:'generated-plan',planId:plan.id}));}
