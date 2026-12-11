import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {generateGeneralPlan} from '../../public/js/domain/general-plan.mjs';
import {legColor,renderBoard} from '../../public/js/domain/assembly-guide.mjs';
const load=name=>generateGeneralPlan(JSON.parse(fs.readFileSync(new URL(`./${name}.fixture.json`,import.meta.url))));
const RED='#dc2626',BLACK='#111827';
test('LED legs: anode red, cathode black; no plus glyph is drawn',()=>{
  const plan=load('traffic'),led=plan.components.find(c=>c.type.startsWith('led-'));
  assert.equal(legColor(plan,led,{label:'A'}),RED);
  assert.equal(legColor(plan,led,{label:'K'}),BLACK);
  assert.ok(!renderBoard(plan,1,{connections:true}).includes('cp2-polarity-mark'));
});
test('RGB module legs follow their channel, the common pin follows its net',()=>{
  const plan=load('rgb-module'),rgb=plan.components.find(c=>c.type==='rgb-led-module');
  assert.deepEqual(['R','G','B'].map(label=>legColor(plan,rgb,{label})),['#e5484d','#30a46c','#3e63dd']);
  assert.equal(legColor(plan,rgb,{label:'COM'}),BLACK);
  const anode={...plan,nets:plan.nets.map(n=>n.endpoints.includes(rgb.id+':COM')?{...n,endpoints:[...n.endpoints.filter(e=>!e.startsWith('UNO:')),'UNO:5V']}:n)};
  assert.equal(legColor(anode,rgb,{label:'COM'}),RED);
});
test('supply-labelled legs: VCC red, GND black, others neutral',()=>{
  const plan={nets:[]},sensor={id:'T1',type:'tmp36'};
  assert.equal(legColor(plan,sensor,{label:'VCC'}),RED);
  assert.equal(legColor(plan,sensor,{label:'GND'}),BLACK);
  assert.equal(legColor(plan,sensor,{label:'OUT'}),null);
  assert.equal(legColor(plan,{id:'R1',type:'resistor'},{label:'1'}),null);
});
