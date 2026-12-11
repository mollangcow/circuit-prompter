import test from 'node:test';
import assert from 'node:assert/strict';
import {generateGeneralPlan} from '../../public/js/domain/general-plan.mjs';
import {jumperCounts,reviewPartChips} from '../../public/js/domain/review-parts.mjs';

const draft={title:'t',behavior:'b',board:'uno-r3',parts:[
  {id:'P1',catalogId:'servo',pinOrder:['VCC','GND','SIGNAL']},
  {id:'P2',catalogId:'potentiometer',pinOrder:['VCC','WIPER','GND']},
  {id:'L1',catalogId:'led-red',pinOrder:['A','K']},
  {id:'R1',catalogId:'resistor',value:220,pinOrder:['1','2']},
  {id:'D1',catalogId:'lcd1602-i2c',pinOrder:['GND','VCC','SDA','SCL']}],
 nets:[{id:'gnd',endpoints:['P1:GND','P2:GND','L1:K','D1:GND','UNO:GND']},{id:'vcc',endpoints:['P1:VCC','P2:VCC','D1:VCC','UNO:5V']},{id:'sda',endpoints:['D1:SDA','UNO:A4']},{id:'scl',endpoints:['D1:SCL','UNO:A5']},{id:'s',endpoints:['P1:SIGNAL','UNO:D9']},{id:'w',endpoints:['P2:WIPER','UNO:A0']},{id:'l',endpoints:['UNO:D3','R1:1']},{id:'l2',endpoints:['R1:2','L1:A']}]};

test('review counts jumper wires by their ends',()=>{
  const plan=generateGeneralPlan(draft),counts=jumperCounts(plan);
  // Board wires and the servo plug take male ends; the LCD module's header
  // pins (it sits beside the board) take female ends. The potentiometer plugs
  // straight into the board.
  assert.equal(counts['수-수'],plan.wires.length+3);
  assert.equal(counts['암-수'],4);
  assert.equal(counts['암-암'],0);
  const html=reviewPartChips(draft,'Arduino Uno R3',plan);
  // (Each jumper tile also says what it is for, between its name and its count.)
  assert.match(html,/점퍼선 \(수-수\)<\/span><small class="cp2-review-chip-use">[^<]+<\/small><\/span><b class="cp2-review-qty">×\d+/);
  assert.match(html,/점퍼선 \(암-수\)<\/span><small class="cp2-review-chip-use">[^<]+<\/small><\/span><b class="cp2-review-qty">×4/);
  assert.doesNotMatch(html,/암-암/);
});
test('review shows no jumper tiles before the parts are laid out',()=>{
  assert.doesNotMatch(reviewPartChips(draft,'Arduino Uno R3',null),/점퍼선/);
});
test('review groups parts into 보드, 입력장치, 출력장치 and 보조부품',async()=>{
  const {reviewPartSections}=await import('../../public/js/domain/review-parts.mjs');
  const plan=generateGeneralPlan(draft),sections=reviewPartSections(draft,'Arduino Uno R3',plan);
  const names=title=>sections.find(s=>s.title===title)?.tiles.map(t=>/chip-name">([^<]*)/.exec(t)[1]);
  assert.deepEqual(sections.map(s=>s.title),['보드','입력장치','출력장치','보조부품']);
  assert.deepEqual(names('보드'),['Uno R3','브레드보드']);
  assert.deepEqual(names('입력장치'),['가변저항']);
  assert.deepEqual(names('출력장치'),['서보모터','빨강 LED','16×2 LCD (I2C)']);
  assert.deepEqual(names('보조부품'),['저항 220Ω','점퍼선 (수-수)','점퍼선 (암-수)']);
  // A group with no parts is left out.
  assert.deepEqual(reviewPartSections({parts:[{catalogId:'led-red'}]},'').map(s=>s.title),['출력장치']);
});
