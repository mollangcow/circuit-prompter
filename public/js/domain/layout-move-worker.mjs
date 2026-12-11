import {generateGeneralPlan} from './general-plan.mjs';
import {placeNearbyRotation} from './placement-move.mjs';
import {boardProfile,boardProfileId} from './board-profile.mjs';
import {applyWireEdits} from './layout-drag.mjs';
// Tries placement candidates in order; the first that packs and routes wins.
self.onmessage=({data})=>{
 const {circuit,revision,wireEdits}=data;let lastError='여기에는 놓을 수 없습니다.';
 const build=positions=>{const generated=generateGeneralPlan(circuit,revision,positions);const {plan,edits}=applyWireEdits(generated,wireEdits);return {plan,placements:positions,wireEdits:edits};};
 try{
  if(data.op==='rotate'){
   const result=placeNearbyRotation([data.part],data.positions,data.turn,boardProfile(boardProfileId(data.part)),next=>build(next).plan);
   self.postMessage({type:'result',...build(result.positions)});return;
  }
  for(const [index,positions] of data.candidates.entries()){
   self.postMessage({type:'progress',index});
   try{self.postMessage({type:'result',index,...build(positions)});return;}catch(error){lastError=error.message;}
  }
  self.postMessage({type:'error',message:lastError});
 }catch(error){self.postMessage({type:'error',message:error.message});}
};
