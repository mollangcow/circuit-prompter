import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {generateGeneralPlan} from '../../public/js/domain/general-plan.mjs';
import {deviceStepGroups} from '../../public/js/domain/assembly-state.mjs';

const fx=JSON.parse(fs.readFileSync(new URL('./traffic.fixture.json',import.meta.url)));

// Top parts first: the LEDs and their resistors in the order they sit from the top (resistors in
// row C before LEDs in row E), then the wires.
test('three LEDs: the higher of LEDs and resistors first, then the other, then their wires',()=>{
  const plan=generateGeneralPlan(fx,1),steps=deviceStepGroups(plan);
  const byId=new Map(plan.components.map(c=>[c.id,c])),wires=new Set(plan.wires.map(w=>w.id));
  const titles=steps.map(s=>s.title);
  const parts=steps.find(s=>/^LED \d+개 장착$/.test(s.title)),support=steps.find(s=>/^저항 \d+개 장착$/.test(s.title)),wire=steps.find(s=>/^LED 점퍼선 \d+개 연결$/.test(s.title));
  assert.ok(parts&&support&&wire,titles.join(' / '));
  const y=st=>Math.min(...st.ids.map(id=>byId.get(id)).flatMap(c=>c.terminals.map(t=>'ABCDEFGHIJ'.indexOf(t.hole.split(':')[1][0]))));
  const [first,second]=y(support)<y(parts)?[support,parts]:[parts,support];
  assert.ok(titles.indexOf(first.title)<titles.indexOf(second.title)&&titles.indexOf(second.title)<titles.indexOf(wire.title),titles.join(' / '));
  assert.equal(parts.ids.length,3);assert.ok(parts.ids.every(id=>byId.get(id).catalogId.startsWith('led-')));
  assert.equal(support.ids.length,3);assert.ok(support.ids.every(id=>byId.get(id).catalogId==='resistor'));
  assert.ok(wire.ids.length>0&&wire.ids.every(id=>wires.has(id)));
  // The single button keeps its own step.
  assert.ok(titles.some(t=>/택트 스위치 연결|버튼 연결/.test(t)),titles.join(' / '));
  // Every item is in exactly one step.
  const all=steps.flatMap(s=>s.ids);assert.equal(new Set(all).size,all.length);
});

// Top parts first: the device steps go from the top of the board down, then left to right.
test('the device steps go from the top of the board down',async()=>{
  const {readFileSync}=await import('node:fs');
  const d=JSON.parse(readFileSync(new URL('./user-layout.fixture.json',import.meta.url),'utf8'));
  const plan=generateGeneralPlan(d),titles=deviceStepGroups(plan).map(s=>s.title);
  assert.deepEqual(titles,['공통 연결','저항 3개 장착','LED 3개 장착','LED 점퍼선 6개 연결','택트 스위치 연결','조도센서 연결','가변저항 연결']);
});
