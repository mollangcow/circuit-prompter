// The actual placement of an assembly, kept as overrides on the plan
// (components[id][label] = hole, wires[id] = {from,to}). applyActual returns
// the plan with those overrides applied (the plan itself when there are none).
export function applyActual(plan,actual){
  if(!actual||(!Object.keys(actual.components||{}).length&&!Object.keys(actual.wires||{}).length))return plan;
  const next=structuredClone(plan);
  for(const c of next.components)for(const t of c.terminals){const h=actual.components?.[c.id]?.[t.label];if(h)t.hole=h;}
  for(const w of next.wires||[]){const o=actual.wires?.[w.id];if(o)Object.assign(w,o);}
  return next;
}
export const endsOf=item=>item.kind==='part'?item.component.terminals.map(t=>t.hole):[item.wire.from,item.wire.to];
