import test from 'node:test';
import assert from 'node:assert/strict';
import {generateGeneralPlan,planPlacements} from '../../public/js/domain/general-plan.mjs';
import {hole,boardProfile,boardProfileId} from '../../public/js/domain/board-profile.mjs';
// User report: moving an LDR sent its divider resistor next to unrelated LEDs.
const draft={title:'조도',behavior:'어두우면 LED',board:'uno-r3',parts:[
  {id:'LDR1',catalogId:'ldr',name:'조도센서',pinOrder:['1','2']},{id:'R1',catalogId:'resistor',value:'10000',pinOrder:['1','2']},
  {id:'LED1',catalogId:'led-green',pinOrder:['A','K']},{id:'R2',catalogId:'resistor',value:'220',pinOrder:['1','2']},
  {id:'LED2',catalogId:'led-blue',pinOrder:['A','K']},{id:'R3',catalogId:'resistor',value:'220',pinOrder:['1','2']}],
  nets:[{id:'5V',endpoints:['LDR1:1','UNO:5V']},{id:'sense',endpoints:['LDR1:2','R1:1','UNO:A0']},{id:'GND',endpoints:['R1:2','UNO:GND','LED1:K','LED2:K']},
  {id:'d1',endpoints:['UNO:D2','R2:1']},{id:'a1',endpoints:['R2:2','LED1:A']},{id:'d2',endpoints:['UNO:D3','R3:1']},{id:'a2',endpoints:['R3:2','LED2:A']}]};
const gap=plan=>{const board=boardProfile(boardProfileId(plan)),leg=(id,i)=>hole(plan.components.find(c=>c.id===id).terminals[i].hole.split(':')[1],board);
  const a=leg('LDR1',1),b=[leg('R1',0),leg('R1',1)];return Math.min(...b.map(p=>Math.abs(a.x-p.x)+Math.abs(a.y-p.y)));};

test('a sensor divider resistor is placed next to its sensor',()=>{
  assert.ok(gap(generateGeneralPlan(draft))<=12);
});
test('the divider resistor follows the sensor when it is moved',()=>{
  const plan=generateGeneralPlan(draft),pos=planPlacements(plan);let tried=0;
  for(const col of [3,15,22])for(const row of ['C','G','H']){
    let next;try{next=generateGeneralPlan(draft,2,{...pos,LDR1:{...pos.LDR1,col,row}});}catch{continue;}
    tried++;assert.ok(gap(next)<=20,`${row}${col}: ${gap(next)}mm`);
  }
  assert.ok(tried>=5);
});
