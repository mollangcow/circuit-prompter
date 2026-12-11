import test from 'node:test';
import assert from 'node:assert/strict';
import {pinMoves} from '../../public/js/domain/planning.mjs';
import {movedDevices,pinMoveCard,PIN_QUESTION} from '../../public/js/domain/pin-move.mjs';

// Brightness needs PWM, so yellow D4 → D5 and green D5 → D6.
const built={board:'uno-r4-wifi',parts:[{id:'led-yellow',catalogId:'led-yellow'},{id:'r-yellow',catalogId:'resistor',value:'220'},{id:'led-green',catalogId:'led-green'},{id:'r-green',catalogId:'resistor',value:'220'}],
  nets:[{id:'y',endpoints:['r-yellow:1','UNO:D4']},{id:'y2',endpoints:['r-yellow:2','led-yellow:A']},{id:'g',endpoints:['r-green:1','UNO:D5']},{id:'g2',endpoints:['r-green:2','led-green:A']},{id:'gnd',endpoints:['led-yellow:K','led-green:K','UNO:GND']}]};
const moved=structuredClone(built);moved.nets[0].endpoints=['r-yellow:1','UNO:D5'];moved.nets[2].endpoints=['r-green:1','UNO:D6'];

test('moved Arduino pins with the same parts and wiring are a pin move',()=>{
  assert.deepEqual(pinMoves(built,moved).map(m=>[m.from,m.to]),[['D4','D5'],['D5','D6']]);
  assert.equal(pinMoves(built,built),null);
  const extra=structuredClone(moved);extra.parts.push({id:'btn',catalogId:'pushbutton'});
  assert.equal(pinMoves(built,extra),null);
  const rewired=structuredClone(moved);rewired.nets[4].endpoints=['led-yellow:K','UNO:GND'];
  assert.equal(pinMoves(built,rewired),null);
});

test('the card names each device and its pins',()=>{
  const plan=pins=>({components:[{id:'led-yellow',catalogId:'led-yellow',name:'노랑 LED',pins:{A:pins[0]}},{id:'led-green',catalogId:'led-green',name:'초록 LED',pins:{A:pins[1]}},{id:'r-yellow',catalogId:'resistor',pins:{1:pins[0]}}]});
  const devices=movedDevices(plan(['D4','D5']),plan(['D5','D6']));
  assert.deepEqual(devices.map(d=>[d.name,d.from,d.to]),[['노랑 LED','D4','D5'],['초록 LED','D5','D6']]);
  const card=pinMoveCard(devices);
  assert.equal(card.question,PIN_QUESTION);
  assert.equal(card.subtitle,'노랑 LED를 D4에서 D5로, 초록 LED를 D5에서 D6으로 옮겨야 합니다.');
  assert.deepEqual(card.options.map(o=>o.id),['pin-move','pin-keep']);
});
