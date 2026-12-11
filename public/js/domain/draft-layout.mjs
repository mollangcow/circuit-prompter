import {validateCircuit,packGeneralPlan} from './general-plan.mjs';
import {routeWires} from './wire-routing.mjs';
import {optimizeConnections,wireOverlaps} from './connection-placement.mjs';
export const isLayoutFailure=error=>/공간|겹칩니다|구멍|브레드보드 한 개/.test(error?.message||String(error||''));
export function findDraftLayout(circuit,{revision=1,onAttempt=()=>{}}={}){
 validateCircuit(circuit);
 let last;
 const variants=[0,1,6,2,3,4,5,7],packed=[];
 for(const [index,variant] of variants.entries()){
  onAttempt(index+1);
  try{
   const plan=packGeneralPlan(circuit,revision,{},variant);packed.push(plan);
   // Try the available arrangements before spending time moving sockets in a
   // blocked arrangement. A later packing may already have clear routes.
   if(routeWires(plan,{labelSearch:false}).every(r=>r.points)){
    // Wires running along each other are never accepted while another arrangement avoids it.
    const optimized=optimizeConnections(plan);if(routeWires(optimized).every(r=>r.points)&&!wireOverlaps(optimized))return optimized;
   }
  }catch(error){if(!isLayoutFailure(error))throw error;last=error;}
 }
 const routed=packed.map(optimizeConnections).filter(plan=>routeWires(plan).every(r=>r.points));
 if(routed.length)return routed.map(plan=>[wireOverlaps(plan),plan]).sort((a,b)=>a[0]-b[0])[0][1];
 const error=new Error('부품과 연결을 유지한 여러 배치에서 간섭 없는 배선을 찾지 못했습니다. 회로가 불가능하다고 확정된 것은 아닙니다.');
 error.code='LAYOUT_SEARCH_EXHAUSTED';error.cause=last;throw error;
}
