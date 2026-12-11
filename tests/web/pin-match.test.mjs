import test from 'node:test';
import assert from 'node:assert/strict';
import {generateGeneralPlan} from '../../public/js/domain/general-plan.mjs';
import {matchBoardPin} from '../../public/js/domain/pin-assignment.mjs';
import {patchCodePins} from '../../public/js/domain/run-code.mjs';

// Matching the pins as plugged: a device found on another Arduino pin takes that pin in
// the circuit and the code; no breadboard hole moves.
const draft={title:'k',behavior:'x',board:'uno-r4-wifi',parts:[
  {id:'POT1',catalogId:'potentiometer',pinOrder:['VCC','WIPER','GND']},{id:'LDR1',catalogId:'ldr',pinOrder:['1','2']},{id:'R1',catalogId:'resistor',value:'10000',pinOrder:['1','2']},
  {id:'LED1',catalogId:'led-red',pinOrder:['A','K']},{id:'R2',catalogId:'resistor',value:'220',pinOrder:['1','2']}],
  nets:[{id:'5V',endpoints:['POT1:VCC','LDR1:1','UNO:5V']},{id:'w',endpoints:['POT1:WIPER','UNO:A0']},{id:'s',endpoints:['LDR1:2','R1:1','UNO:A1']},
    {id:'d',endpoints:['UNO:D9','R2:1']},{id:'a',endpoints:['R2:2','LED1:A']},{id:'GND',endpoints:['POT1:GND','R1:2','LED1:K','UNO:GND']}]};
const plan=generateGeneralPlan(draft);
const holes=p=>JSON.stringify(p.components.map(c=>c.terminals.map(t=>t.hole)));
test('the knob in the 조도센서\'s pin: the two swap, no hole moves',()=>{
  const r=matchBoardPin(draft,plan,'UNO:A0','UNO:A1');
  assert.ok(r.swapped);assert.deepEqual(r.moves,{A0:'A1',A1:'A0'});
  assert.equal(r.plan.components.find(c=>c.id==='POT1').pins.WIPER,'A1');
  assert.equal(r.plan.components.find(c=>c.id==='LDR1').pins['2'],'A0');
  assert.ok(r.draft.nets.find(n=>n.id==='w').endpoints.includes('UNO:A1'));
  assert.equal(holes(r.plan),holes(plan));assert.equal(r.plan.revision,plan.revision+1);
});
test('a spare pin: the device moves there alone',()=>{
  const r=matchBoardPin(draft,plan,'UNO:D9','UNO:D7');
  assert.ok(!r.swapped);assert.ok(r.plan.wires.some(w=>[w.from,w.to].includes('UNO:D7'))&&!r.plan.wires.some(w=>[w.from,w.to].includes('UNO:D9')));
});
test('a pin that cannot do the job is refused (a knob on a digital pin)',()=>{
  assert.throws(()=>matchBoardPin(draft,plan,'UNO:A0','UNO:D7'));
});
test('the code follows: analog by name, digital only where a pin is named',()=>{
  assert.equal(patchCodePins('const int potPin = A0;\nconst int ldrPin = A1;',{A0:'A1',A1:'A0'}),'const int potPin = A1;\nconst int ldrPin = A0;');
  assert.equal(patchCodePins('const int ledPin = 9;\nint x=9;\nanalogWrite(9, 10);',{D9:'D3'}),'const int ledPin = 3;\nint x=9;\nanalogWrite(3, 10);');
  assert.equal(patchCodePins('int x=1;',{A0:'A1'}),null,'nothing to change safely: made anew');
});
