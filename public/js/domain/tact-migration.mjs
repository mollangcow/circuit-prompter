import {planPlacements} from './general-plan.mjs';
// Legacy drawings attached common contacts to the short axis. Preserve the
// user's upright footprint while correcting its terminal identities.
export function migrateTactPositions(plan){
 const positions=planPlacements(plan);
 for(const c of plan.components.filter(c=>['pushbutton','button'].includes(c.type))){
  const columns=c.terminals.map(t=>+t.hole.split(':')[1].slice(1));
  if(Math.max(...columns)-Math.min(...columns)===2){
   positions[c.id]={...positions[c.id],terminals:c.terminals.map(t=>({...t,label:t.label==='A2'?'B1':t.label==='B1'?'A2':t.label}))};
  }else delete positions[c.id];
 }
 return positions;
}
