import test from 'node:test';
import assert from 'node:assert/strict';
import {packGeneralPlan,planPlacements} from '../../public/js/domain/general-plan.mjs';
import {withBoardProfile} from '../../public/js/domain/board-profile.mjs';
import {hole} from '../../public/js/domain/circuit.mjs';
export function ledSets(profile='830',side='cathode'){
 const colors=['red','green','blue'];
 return {title:'세 LED 순환',behavior:'빨강부터 버튼을 누를 때마다 다음 LED',board:'uno-r4-wifi',breadboardProfile:`measured-${profile}-v1`,layoutPreference:'row',notes:[],parts:[{id:'SW',catalogId:'pushbutton',pinOrder:['A1','B1','A2','B2']},...colors.map((c,i)=>({id:'L'+i,catalogId:'led-'+c,pinOrder:['A','K']})),...colors.map((_,i)=>({id:'R'+i,catalogId:'resistor',value:'220',pinOrder:['1','2']}))],nets:[{id:'button',endpoints:['SW:A1','SW:A2','UNO:D2']},{id:'ground',endpoints:['SW:B1','SW:B2','UNO:GND',...colors.map((_,i)=>side==='cathode'?'R'+i+':2':'L'+i+':K')]},...colors.flatMap((_,i)=>[{id:'drive'+i,endpoints:['UNO:D'+(i+3),side==='cathode'?'L'+i+':A':'R'+i+':1']},{id:'series'+i,endpoints:['R'+i+(side==='cathode'?':1':':2'),'L'+i+(side==='cathode'?':K':':A')]}])]};
}
function checkPairs(plan,side){
 withBoardProfile(plan.breadboardProfile,()=>{
  for(let i=0;i<3;i++){
   const led=plan.components.find(c=>c.id==='L'+i),resistor=plan.components.find(c=>c.id==='R'+i);
   const a=hole(led.terminals.find(t=>t.label===(side==='cathode'?'K':'A')).hole.slice(3));
   const b=hole(resistor.terminals.find(t=>t.label===(side==='cathode'?'1':'2')).hole.slice(3));
   assert.ok(Math.abs(a.x-b.x)<=2.6,`R${i} must stay within one column of its own LED series terminal`);
   if(i===1)assert.equal(b.bus,a.bus,'the middle LED has room for a direct strip connection');
   assert.ok(Math.abs(a.y-b.y)<11,`R${i} must stay next to its own LED`);
  }
 });
}
for(const profile of ['400','830'])for(const side of ['cathode','anode'])test(`${profile} ${side}: each series resistor stays next to its LED`,()=>{
 const draft=ledSets(profile,side);checkPairs(packGeneralPlan(draft),side);
});
test('moving an LED re-packs its resistor while keeping the other devices fixed',()=>{
 const draft=ledSets('830'),original=packGeneralPlan(draft),positions=planPlacements(original);
 positions.L1={...positions.L1,col:positions.L1.col+5};
 const moved=packGeneralPlan(draft,2,positions);checkPairs(moved,'cathode');
 for(const id of ['L0','L2','SW'])assert.deepEqual(moved.components.find(p=>p.id===id).terminals,original.components.find(p=>p.id===id).terminals);
});

import {generateGeneralPlan,ledSetColumnBounds} from '../../public/js/domain/general-plan.mjs';
import {routeWires} from '../../public/js/domain/wire-routing.mjs';
test('D3, D4 and D5 all exit vertically without bends or extra series jumpers',{skip:'Arduino wires end on Uno header pins; 400-hole board only'},()=>{
 const draft=ledSets('830'),plan=generateGeneralPlan(draft),routes=routeWires(plan);
 for(const label of ['D3','D4','D5']){
  const route=routes.find(r=>r.ports.some(p=>p.label===label));
  assert.equal(route.points.length,2,label+' should be straight');
  assert.equal(route.points[0].x,route.points[1].x,label+' should be vertical');
 }
 assert.equal(plan.wires.filter(w=>w.net.startsWith('series')).length,0);
});
test('saved edge placements can be moved inward without changing row, center LED or switch',{skip:'Arduino wires end on Uno header pins; 400-hole board only'},()=>{
 const draft=ledSets('830'),positions={SW:{board:1,row:'D',col:20},L0:{board:1,row:'E',col:3},L1:{board:1,row:'E',col:37},L2:{board:1,row:'E',col:58}};
 for(const part of draft.parts.filter(p=>p.catalogId.startsWith('led-'))){const bounds=ledSetColumnBounds(draft,part);positions[part.id].col=Math.max(bounds.min,Math.min(bounds.max,positions[part.id].col));}
 const plan=generateGeneralPlan(draft,2,positions);
 assert.equal(planPlacements(plan).L1.col,37);assert.equal(planPlacements(plan).SW.col,20);
 for(const label of ['D3','D4','D5']){
  const route=routeWires(plan).find(r=>r.ports.some(p=>p.label===label));
  assert.equal(route.points.length,2,label);assert.equal(route.points[0].x,route.points[1].x,label);
 }
});

import {componentBox} from '../../public/js/domain/footprints.mjs';
import {isRailBridge} from '../../public/js/domain/wire-routing.mjs';
import {segmentDistance} from '../../public/js/domain/route-geometry.mjs';
import {boardProfile} from '../../public/js/domain/board-profile.mjs';
test('automatic lower switch avoids the horizontal span of upper LED/resistor sets',()=>{
 const plan=packGeneralPlan(ledSets());
 const button=componentBox(plan.components.find(c=>c.id==='SW'));
 for(const part of plan.components.filter(c=>c.id!=='SW')){const b=componentBox(part);assert.ok(button.x2<=b.x1||button.x1>=b.x2,part.id+' should not stack over the switch');}
});
test('rail bridge clearance applies to other colors and rounded paths',{skip:'obstacle-avoiding routing replaced by straight/45° shortest paths'},()=>{
 const profile='measured-830-v1';
 const plan={breadboardProfile:profile,components:[],nets:[],wires:[{id:'data',net:'data',from:'UNO:D4',to:'B1:A33'},{id:'bridge',net:'ground',from:'B1:R1H24',to:'B1:R1H27'}]};
 assert.ok(isRailBridge(plan.wires[1],boardProfile(profile)));
 const routes=routeWires(plan);assert.ok(routes.every(r=>r.points));
 for(const field of ['points','renderPoints']){
  const a=routes[0][field],b=routes[1][field];
  for(let i=1;i<a.length;i++)for(let j=1;j<b.length;j++)assert.ok(segmentDistance(a[i-1],a[i],b[j-1],b[j])>=1.049,'bridge must not be crossed');
 }
});

import {tactTerminals} from '../../public/js/domain/footprints.mjs';
import {migrateTactPositions} from '../../public/js/domain/tact-migration.mjs';
test('upright 3 by 6 switch uses separate upper sockets for data and ground',()=>{
 const draft=ledSets(),terminals=withBoardProfile(draft.breadboardProfile,()=>tactTerminals(6,'D').map(t=>({...t,hole:'B1:'+t.hole})));
 const plan=generateGeneralPlan(draft,2,{SW:{board:1,row:'D',col:6,terminals}});
 const branch=plan.wires.find(w=>w.net==='ground'&&[w.from,w.to].some(a=>/^B1:[A-J]8$/.test(a)));
 assert.ok(branch);
 assert.ok([branch.from,branch.to].some(a=>/^B1:[A-E]8$/.test(a)));
 const data=plan.wires.find(w=>w.from==='UNO:D2'||w.to==='UNO:D2');
 assert.ok([data.from,data.to].some(a=>/^B1:[A-E]6$/.test(a)));
});
test('legacy upright switch keeps its physical position but repairs the contact axis',()=>{
 const old={components:[{id:'SW',type:'pushbutton',catalogId:'pushbutton',customFootprint:true,terminals:[{label:'A1',hole:'B1:D8'},{label:'A2',hole:'B1:D6'},{label:'B1',hole:'B1:G8'},{label:'B2',hole:'B1:G6'}]}]};
 const p=migrateTactPositions(old).SW;
 assert.equal(p.terminals.find(t=>t.label==='A2').hole,'B1:G8');
 assert.equal(p.terminals.find(t=>t.label==='B1').hole,'B1:D6');
});
