// Layout editing (위치 편집): whether a part can go where it is being dragged, by the same
// layout the drop runs (packing, jumper access, wire edits), off the main
// thread so the drag stays smooth. One answer per message: {id, ok, message}.
// Applying at once, so editing stays quick: a spot that works also sends its layout
// ({plan, placements, wireEdits}, as layout-move-worker builds it), so dropping there applies it
// at once instead of computing it again.
import {generateGeneralPlan} from './general-plan.mjs';
import {applyWireEdits} from './layout-drag.mjs';
self.onmessage=({data})=>{
  const {id,circuit,revision,positions,wireEdits}=data;
  try{const generated=generateGeneralPlan(circuit,revision,positions);const {plan,edits}=applyWireEdits(generated,wireEdits);self.postMessage({id,ok:true,plan,placements:positions,wireEdits:edits});}
  catch(error){self.postMessage({id,ok:false,message:error?.message||'여기에는 놓을 수 없습니다.'});}
};
