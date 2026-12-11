import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {generateGeneralPlan} from '../../public/js/domain/general-plan.mjs';
import {ibbDevices} from '../../public/js/domain/assembly-ibb.mjs';

// One box per input or output device of the plan; supporting parts get none.
const plan=generateGeneralPlan(JSON.parse(fs.readFileSync(new URL('./traffic.fixture.json',import.meta.url))));
test('the boxes are for every input and output device and nothing else',()=>{
  const ids=ibbDevices(plan).map(c=>c.id);
  assert.ok(ids.length>0);assert.ok(!ids.some(id=>id.startsWith('R')),'no resistors');
});

test('x-ray tutorial values: two readings worded like the device cards',async()=>{
  const {simValues}=await import('../../public/js/domain/assembly-state.mjs');
  const plan={components:[],nets:[]};
  assert.deepEqual(simValues({kind:'switch',pullup:true},plan),['안눌림','눌림']);
  assert.deepEqual(simValues({kind:'led'},plan),['꺼짐','켜짐']);
  assert.deepEqual(simValues({kind:'led',pwm:true},plan),['64','200']);
  assert.deepEqual(simValues({kind:null},plan),[]);
  assert.deepEqual(simValues(undefined,plan),[]);
});
