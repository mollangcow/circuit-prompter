import test from 'node:test';
import assert from 'node:assert/strict';
import {shiftPlacement} from '../../public/js/domain/placement-move.mjs';
test('tact crosses centre as a complete footprint in both directions',()=>{
 const p={mount:'tact'},pos={board:1,row:'C',col:4};
 assert.equal(shiftPlacement(p,pos,0,1).row,'D');
 assert.equal(shiftPlacement(p,{...pos,row:'D'},0,-1).row,'C');
 assert.throws(()=>shiftPlacement(p,{...pos,row:'E'},0,1));
});
test('single-row parts cross E/F; DIP keeps its straddling row',()=>{
 assert.equal(shiftPlacement({}, {row:'E',col:3},0,1).row,'F');
 assert.throws(()=>shiftPlacement({mount:'dip'},{row:'E',col:3},1,1));
});

import {rotatePlacement} from '../../public/js/domain/placement-move.mjs';
import {boardProfile} from '../../public/js/domain/board-profile.mjs';
test('rotation preserves terminal identities and half-turn reverses LED polarity locations',()=>{
 const board=boardProfile('measured-830-v1'),part={terminals:[{label:'A',hole:'B1:C10'},{label:'K',hole:'B1:C13'}]};
 const rotated=rotatePlacement(part,{},2,board);
 assert.deepEqual(rotated.terminals,[{label:'A',hole:'B1:C13'},{label:'K',hole:'B1:C10'}]);
});
import {readFileSync} from 'node:fs';
import {generateGeneralPlan,planPlacements} from '../../public/js/domain/general-plan.mjs';
test('rotated LED keeps connections and survives placement restoration; shorting rotation rejected',()=>{
 const d=JSON.parse(readFileSync(new URL('./traffic.fixture.json',import.meta.url)));d.breadboardProfile='measured-830-v1';
 const base=generateGeneralPlan(d),led=base.components.find(c=>c.type==='led-red'),positions=planPlacements(base),board=boardProfile(d.breadboardProfile);
 positions[led.id]=rotatePlacement(led,positions[led.id],2,board);
 const rotated=generateGeneralPlan(d,2,positions),again=generateGeneralPlan(d,3,planPlacements(rotated));
 assert.deepEqual(again.components.find(c=>c.id===led.id).terminals,rotated.components.find(c=>c.id===led.id).terminals);
 assert.deepEqual(rotated.nets,base.nets);
 assert.throws(()=>generateGeneralPlan(d,2,{...planPlacements(base),[led.id]:rotatePlacement(led,positions[led.id],1,board)}));
});
import {nearbyRotations,placeNearbyRotation} from '../../public/js/domain/placement-move.mjs';
test('rotation searches nearby centre-gap sockets and retains labels',()=>{
 const board=boardProfile('measured-830-v1'),part={id:'led',terminals:[{label:'A',hole:'B1:C10'},{label:'K',hole:'B1:C13'}]},positions={led:{board:1,row:'C',col:10}};
 const result=placeNearbyRotation([part],positions,1,board,next=>{
  const [a,k]=next.led.terminals.map(t=>t.hole[3]);if((a<='E')===(k<='E'))throw Error('shorted strip');return next;
 });
 assert.equal(result.positions.led.terminals[0].label,'A');assert.equal(result.positions.led.terminals[1].label,'K');
 assert.deepEqual(positions,{led:{board:1,row:'C',col:10}});
 assert(nearbyRotations(part,positions.led,1,board).length>1);
});

test('upright tact rotation explains strip shorting instead of reporting lack of space',async()=>{
 const {tactTerminals}=await import('../../public/js/domain/footprints.mjs');
 const {withBoardProfile}=await import('../../public/js/domain/board-profile.mjs');
 const {placeNearbyRotation}=await import('../../public/js/domain/placement-move.mjs');
 const board=boardProfile('measured-830-v1');
 const part=withBoardProfile(board.id,()=>({id:'SW',type:'pushbutton',terminals:tactTerminals(10,'D').map(t=>({...t,hole:'B1:'+t.hole}))}));
 assert.throws(()=>placeNearbyRotation([part],{SW:{board:1,col:10,row:'D'}},1,board,()=>{throw Error('invalid');}),/같은 연결 줄/);
});
