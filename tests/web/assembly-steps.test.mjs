import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {generateGeneralPlan} from '../../public/js/domain/general-plan.mjs';
import {assemblySteps,assemblyStages,josa} from '../../public/js/domain/assembly-stages.mjs';
const load=f=>generateGeneralPlan(JSON.parse(fs.readFileSync(new URL(f,import.meta.url))));
const ldr=load('./ldr.fixture.json'),traffic=load('./traffic.fixture.json');

test('the guide has one step per phase: low parts, small parts, jumper wires, Arduino wires',()=>{
  for(const plan of [ldr,traffic]){
    const {stages:steps}=assemblySteps(plan);
    assert.equal(steps.reduce((n,s)=>n+s.items.length,0),plan.components.length+plan.wires.length,'every part and wire once');
    assert.deepEqual(steps.map(s=>s.id),assemblyStages(plan).stages.map(s=>s.id));
    for(const s of steps){assert.equal(s.lines.length,s.items.length);assert.ok(!/얇고|높은 부품/.test(s.title+s.description));}
    // Small parts: devices first, then their resistors in the same order.
    const thin=steps.find(s=>s.id==='tall-thin').items.map(i=>i.component),io=thin.filter(c=>/^(led-|ldr)/.test(c.type)).map(c=>c.id);
    assert.deepEqual(thin.slice(0,io.length).map(c=>c.id),io);
  }
  const thin=assemblySteps(traffic).stages.find(s=>s.id==='tall-thin');
  assert.deepEqual(thin.lines.slice(3).map(l=>l.split(' ')[0]),thin.lines.slice(0,3).map(l=>l.split(' ')[0]));
});
test('lines are short, point at what is already on the board, and name look-alike legs by their hole',()=>{
  const {stages:steps}=assemblySteps(ldr),lines=steps.flatMap(s=>s.lines);
  // Never where a leg sits on the part (that depends on how you hold it): a
  // resistor's legs by their hole, which the breadboard prints.
  assert.doesNotMatch(lines.join('\n'),/왼쪽|오른쪽|가운데|한쪽|반대쪽|한 다리|[좌우](상단|하단)/);
  assert.ok(lines.every(l=>l.length<=40&&!/세요|꽂습니다/.test(l)),'no full sentences');
  const thin=steps.find(s=>s.id==='tall-thin').lines;
  // Parts go in left to right; the 조도센서 sits leftmost (its disc keeps the 10kΩ off it).
  assert.equal(thin[0],'조도센서');assert.ok(thin.includes('초록 LED'));
  // Two 220Ω resistors are told apart by the LED they serve.
  assert.ok(thin.some(l=>/^초록 LED 저항 220Ω: [A-J]\d+ 다리는 초록 LED \+ 줄에$/.test(l)));
  assert.ok(thin.some(l=>/^파랑 LED 저항 220Ω: [A-J]\d+ 다리는 파랑 LED \+ 줄에$/.test(l)));
  const arduino=steps.find(s=>s.id==='arduino-power').lines;
  // 5V for one part only goes straight to it, named by its hole.
  assert.ok(arduino.some(l=>/^아두이노 5V ↔ 조도센서 [A-J]\d+ 줄$/.test(l)));
  // The resistor's free leg is named by its hole.
  assert.ok(arduino.some(l=>/^아두이노 D2 ↔ 초록 LED 저항 220Ω [A-J]\d+ 줄$/.test(l)));
});
test('tact switch legs are named by their hole, never by where they sit; the first one straddles the groove',()=>{
  const {stages:steps}=assemblySteps(traffic),lines=steps.flatMap(s=>s.lines);
  assert.equal(lines[0],'택트 스위치: E줄과 F줄 사이 홈에 걸쳐서');
  assert.ok(lines.some(l=>/택트 스위치 [A-J]\d+ 줄$/.test(l)));
  // No leg is named by its position on the part (왼쪽, 가운데, 좌상단…).
  assert.ok(!steps.flatMap(s=>s.guides).some(g=>/왼쪽|오른쪽|가운데 다리|[좌우](상단|하단)/.test(JSON.stringify(g))));
});
test('particles follow the final consonant',()=>{
  assert.equal(josa('초록 LED',['을','를']),'초록 LED를');
  assert.equal(josa('저항 220Ω',['과','와']),'저항 220Ω과');
  assert.equal(josa('조도센서',['을','를']),'조도센서를');
  assert.equal(josa('+ 긴 다리',['과','와']),'+ 긴 다리와');
});
