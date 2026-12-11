import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {assemblyStages,componentStage,wireCategory,stagesSignature} from '../../public/js/domain/assembly-stages.mjs';
import {generateGeneralPlan} from '../../public/js/domain/general-plan.mjs';
import {CATALOG} from '../../public/js/domain/catalog.mjs';
const fixture=name=>JSON.parse(fs.readFileSync(new URL(`./${name}.fixture.json`,import.meta.url)));

test('every catalog part has an assembly stage',()=>{
  for(const c of CATALOG)assert.equal(componentStage({type:c.id,mount:c.mount}).unmapped,undefined,c.id);
});
test('parts are ordered low and wide, then tall and thin',()=>{
  assert.equal(componentStage({type:'pushbutton',mount:'tact'}).stage,'low-large');
  for(const type of ['l293d','4n35','irf520','rgb-led-module'])assert.equal(componentStage({type,mount:'inline'}).stage,'low-large',type);
  for(const type of ['led-red','rgb-led','resistor','diode','capacitor','ldr','phototransistor','tmp36','tilt-switch'])assert.equal(componentStage({type,mount:'axial'}).stage,'tall-thin',type);
});
test('potentiometer follows its mount and the battery is connected last',()=>{
  assert.equal(componentStage({type:'potentiometer',mount:'external'}).stage,'external');
  assert.equal(componentStage({type:'potentiometer',mount:'inline'}).stage,'low-large');
  for(const type of ['servo','dc-motor','lcd1602','piezo'])assert.equal(componentStage({type,mount:'external'}).stage,'external');
  assert.deepEqual(componentStage({type:'battery',mount:'external'}),{stage:'arduino-power',section:'battery'});
});
test('unknown parts fall back to the tall-part stage and are reported',()=>{
  assert.deepEqual(componentStage({type:'mystery'}),{stage:'tall-thin',unmapped:true});
});
test('wires split by where their ends are inserted',()=>{
  assert.equal(wireCategory({from:'B1:A4',to:'B1:A9'}),'jumper');
  assert.equal(wireCategory({from:'B1:R1H4',to:'B1:A4'}),'rail');
  assert.equal(wireCategory({from:'R0H2',to:'R3H2'}),'rail');
  assert.equal(wireCategory({from:'UNO:D3',to:'B1:A7'}),'arduino-signal');
  assert.equal(wireCategory({from:'UNO:A0',to:'B1:A7'}),'arduino-signal');
  for(const pin of ['GND','5V','3V3','VIN'])assert.equal(wireCategory({from:'UNO:'+pin,to:'B1:R1H1'}),'arduino-power',pin);
});
test('traffic light circuit becomes four stages in assembly order',()=>{
  const plan=generateGeneralPlan(fixture('traffic')),{stages,unmapped}=assemblyStages(plan);
  assert.deepEqual(unmapped,[]);
  assert.deepEqual(stages.map(s=>s.id),['low-large','tall-thin','board-wires','arduino-power']);
  assert.deepEqual(stages.map(s=>s.index),[0,1,2,3]);
  assert.deepEqual(stages.map(s=>s.title),['택트 스위치 장착','LED와 저항 장착','점퍼선 연결','아두이노 연결']);
  assert.deepEqual(stages[0].targetIds,['SW1']);
  assert.equal(stages[1].items.length,6);
  assert.deepEqual(stages[2].sections.map(s=>[s.id,s.items.length]),[['rail',4]]);
  assert.deepEqual(stages[3].sections.map(s=>[s.id,s.items.length]),[['arduino-signal',4],['arduino-power',1]]);
  assert.ok(stages.every(s=>s.items.every(i=>i.step?.details?.length)),'each item keeps its beginner instructions');
  const all=stages.flatMap(s=>s.targetIds);
  assert.equal(new Set(all).size,plan.components.length+plan.wires.length,'every part and wire appears exactly once');
});
test('rgb module is a low part and signature tracks the split',()=>{
  const plan=generateGeneralPlan(fixture('rgb-module')),{stages}=assemblyStages(plan);
  assert.deepEqual(stages[0].items.map(i=>i.component.type).sort(),['pushbutton','rgb-led-module']);
  assert.equal(stages.find(s=>s.id==='tall-thin'),undefined,'empty stages are skipped');
  assert.equal(stagesSignature(stages),stagesSignature(assemblyStages(plan).stages));
});
test('external servo is wired in its own stage before jumper wires',()=>{
  const plan=generateGeneralPlan({title:'servo',behavior:'서보',board:'uno-r3',parts:[{id:'P1',catalogId:'servo',pinOrder:['VCC','GND','SIGNAL']}],nets:[{id:'gnd',endpoints:['P1:GND','UNO:GND']},{id:'vcc',endpoints:['P1:VCC','UNO:5V']},{id:'signal',endpoints:['P1:SIGNAL','UNO:D9']}]});
  const {stages}=assemblyStages(plan);
  assert.equal(stages[0].id,'external');
  assert.equal(stages[0].title,'서보 연결');
  assert.deepEqual(stages[0].targetIds,['P1']);
  assert.equal(stages.at(-1).id,'arduino-power');
});

// Warnings for the steps people often get wrong: the LED's
// long leg by column number, the resistor's bands, the tact switch's direction.
test('mistake-prone parts get a warning line',async()=>{
  const {readFileSync}=await import('node:fs'),{generateGeneralPlan}=await import('../../public/js/domain/general-plan.mjs'),{assemblySteps:steps}=await import('../../public/js/domain/assembly-stages.mjs');
  const plan=generateGeneralPlan(JSON.parse(readFileSync(new URL('./traffic.fixture.json',import.meta.url))));
  const warn=new Map(steps(plan).stages.flatMap(st=>st.items.map((it,i)=>[it.id,st.guides?.[i]?.warn||''])));
  const led=plan.components.find(c=>c.type?.startsWith('led-'));
  assert.equal(warn.get(led.id),'긴 다리(+)를 회로도의 빨간 점에 꽂습니다. 반대로 꽂으면 켜지지 않습니다.');
  assert.equal(warn.get(plan.components.find(c=>c.type==='resistor').id),'330Ω 저항의 띠는 주황, 주황, 갈색, 금색 순서입니다. 어느 쪽으로 꽂아도 됩니다.');
  assert.equal(warn.get(plan.components.find(c=>c.type==='pushbutton').id),'');
});

// 위치 편집 that only moves parts keeps the assembly: same steps,
// their checks and the current step, current under the moved layout.
test('a layout-only change keeps the assembly',async()=>{
  const {readFileSync}=await import('node:fs'),{generateGeneralPlan}=await import('../../public/js/domain/general-plan.mjs');
  const {freshAssembly,keepAssembly,assemblyCurrent}=await import('../../public/js/domain/assembly-state.mjs');
  const {reviewSignature,reviewChange}=await import('../../public/js/domain/review-changes.mjs');
  const plan=generateGeneralPlan(JSON.parse(readFileSync(new URL('./traffic.fixture.json',import.meta.url))));
  const a=freshAssembly(plan);a.stageIndex=2;a.stages[1].checks.push({status:'ready'});a.completedAt=123;
  const moved=structuredClone(plan),led=moved.components.find(c=>c.id==='LED2');// One column inward (the LEDs spread to the board's end, where +1 would leave the board).
  const step=led.terminals.some(t=>+t.hole.match(/(\d+)$/)[1]>=30)?-1:1;led.terminals=led.terminals.map(t=>({...t,hole:t.hole.replace(/(\d+)$/,n=>String(+n+step))}));
  assert.equal(reviewChange(reviewSignature(plan),reviewSignature(moved)),'layout');
  assert.equal(assemblyCurrent({plan:moved,assembly:a}),false,'the old key no longer fits');
  const kept=keepAssembly(a,moved);
  assert.equal(assemblyCurrent({plan:moved,assembly:kept}),true);
  assert.equal(kept.stageIndex,2);assert.equal(kept.completedAt,123);assert.deepEqual(kept.stages[1].checks,[{status:'ready'}]);
});
