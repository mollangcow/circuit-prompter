// Support part use: what each support part is for, on the 회로 계획 확인 card.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {supportUse,reviewPartChips} from '../../public/js/domain/review-parts.mjs';
import {groupParts} from '../../public/js/domain/part-colors.mjs';

const d=JSON.parse(readFileSync(new URL('./mode-switch.fixture.json',import.meta.url),'utf8'));
test('resistors say which parts they serve, in plain words',()=>{
  const uses=Object.fromEntries(groupParts(d.parts).filter(e=>e[0].part.catalogId==='resistor').map(e=>[e[0].part.value,supportUse(d,e)]));
  assert.equal(uses['10000'],'조도센서 값을 읽는 데 씀');
  assert.equal(uses['220'],'빨강 LED, 노랑 LED, 초록 LED가 타지 않게 보호');
  const html=reviewPartChips(d,'Arduino Uno R3',{counts:{'수-수':12,'암-수':0,'암-암':0}});
  assert.match(html,/class="cp2-review-chips is-support"/);assert.match(html,/부품과 아두이노를 잇는 선/);
});
test('a switch resistor keeps its signal steady',()=>{
  const sw={parts:[{id:'SW1',catalogId:'pushbutton',pinOrder:['A1','B1','A2','B2']},{id:'R1',catalogId:'resistor',value:'10000',pinOrder:['1','2']}],
    nets:[{id:'s',endpoints:['UNO:D2','SW1:A1','R1:1']},{id:'g',endpoints:['R1:2','UNO:GND']},{id:'v',endpoints:['SW1:B1','UNO:5V']}]};
  assert.equal(supportUse(sw,groupParts(sw.parts).find(e=>e[0].part.id==='R1')),'택트 스위치 신호를 안정되게 유지');
});
