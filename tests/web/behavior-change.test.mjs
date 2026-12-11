import test from 'node:test';
import assert from 'node:assert/strict';
import {behaviorOnlyChange,applyBehaviorChange} from '../../public/js/domain/planning.mjs';
import {codeSignature} from '../../public/js/domain/run-code.mjs';

const circuit={title:'신호등',behavior:'빨강, 노랑, 초록 순서로 2초씩 켭니다',board:'uno-r4-wifi',
  parts:[{id:'led1',catalogId:'led-red',name:'빨강 LED',purpose:'정지 신호'},{id:'led2',catalogId:'led-yellow',name:'노랑 LED',purpose:'주의 신호'},{id:'led3',catalogId:'led-green',name:'초록 LED',purpose:'진행 신호'}],
  nets:[{id:'n1',endpoints:['led1:A','UNO:D9']},{id:'n2',endpoints:['led2:A','UNO:D10']},{id:'n3',endpoints:['led3:A','UNO:D11']},{id:'g',endpoints:['led1:K','led2:K','led3:K','UNO:GND']}],notes:[]};
const plan={id:'p1',revision:3,title:'신호등',intent:{description:circuit.behavior},hardware:{board:'uno-r4-wifi'},
  components:circuit.parts.map(p=>({...p,pins:{A:'D'+({led1:9,led2:10,led3:11})[p.id]}})),nets:structuredClone(circuit.nets),wires:[{id:'w1',from:'B1:A1',to:'UNO:D9'}]};

test('a reply that only changes behaviour is the same circuit',()=>{
  const next={...structuredClone(circuit),behavior:'초록, 노랑, 빨강 순서로 1초씩 켭니다',parts:circuit.parts.map(p=>({...p,purpose:p.purpose+' (역순)'}))};
  assert.equal(behaviorOnlyChange(circuit,next),true);
});

test('a moved Arduino pin is a wiring change',()=>{
  // Brightness needs PWM, so the LEDs move pins; the board must be rewired.
  const moved={...structuredClone(circuit),nets:circuit.nets.map(n=>n.id==='n2'?{...n,endpoints:['led2:A','UNO:D5']}:n)};
  assert.equal(behaviorOnlyChange(circuit,moved),false);
});

test('another part or connection is a new circuit',()=>{
  const more={...structuredClone(circuit),parts:[...circuit.parts,{id:'btn1',catalogId:'pushbutton'}]};
  assert.equal(behaviorOnlyChange(circuit,more),false);
  const recolored={...structuredClone(circuit),parts:circuit.parts.map(p=>p.id==='led2'?{...p,catalogId:'led-blue'}:p)};
  assert.equal(behaviorOnlyChange(circuit,recolored),false);
  const rewired={...structuredClone(circuit),nets:circuit.nets.map(n=>n.id==='g'?{...n,endpoints:['led1:K','led2:K','UNO:GND']}:n)};
  assert.equal(behaviorOnlyChange(circuit,rewired),false);
});

test('applying it keeps the plan, its pins and wires, and asks for new code',()=>{
  const s={plan:structuredClone(plan),approvedCircuit:structuredClone(circuit),intentUploaded:true,assembly:{deviceTest:{planId:'p1',revision:3}}};
  const before=codeSignature(s.plan);
  const next={...structuredClone(circuit),behavior:'초록부터 켭니다',parts:circuit.parts.map(p=>({...p,purpose:'바뀐 역할'}))};
  applyBehaviorChange(s,next);
  assert.equal(s.plan.id,'p1');assert.equal(s.plan.revision,3);
  assert.equal(s.plan.intent.description,'초록부터 켭니다');
  assert.deepEqual(s.plan.nets,plan.nets);assert.deepEqual(s.approvedCircuit.nets,circuit.nets);
  assert.deepEqual(s.plan.wires,plan.wires);
  assert.equal(s.plan.components.find(c=>c.id==='led2').pins.A,'D10');
  assert.equal(s.plan.components[0].purpose,'바뀐 역할');
  assert.equal(s.intentUploaded,false);
  assert.notEqual(codeSignature(s.plan),before);
});
