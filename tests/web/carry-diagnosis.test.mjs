// Carried diagnosis: a pin-only change is not diagnosed again; with changed parts only
// the new or changed devices are.
import test from 'node:test';
import assert from 'node:assert/strict';
import {carryDiagnosis,diagnosisPassed} from '../../public/js/domain/run-code.mjs';
import {ensureAssembly} from '../../public/js/domain/assembly-state.mjs';
import {generateGeneralPlan} from '../../public/js/domain/general-plan.mjs';

const circuit=(pin='D9',second='led-yellow')=>({title:'t',behavior:'x',board:'uno-r3',parts:[
  {id:'LED1',catalogId:'led-red',pinOrder:['A','K']},{id:'R1',catalogId:'resistor',value:'220',pinOrder:['1','2']},
  {id:'LED2',catalogId:second,pinOrder:['A','K']},{id:'R2',catalogId:'resistor',value:'220',pinOrder:['1','2']}],
  nets:[{id:'a',endpoints:['UNO:'+pin,'R1:1']},{id:'b',endpoints:['R1:2','LED1:A']},{id:'c',endpoints:['UNO:D10','R2:1']},{id:'d',endpoints:['R2:2','LED2:A']},{id:'g',endpoints:['UNO:GND','LED1:K','LED2:K']}]});
const passed=plan=>({planId:plan.id,revision:plan.revision,results:{LED1:'pass',LED2:'pass'}});

test('a pin-only change keeps every 정상, so no 진단 is needed',()=>{
  const old=generateGeneralPlan(circuit()),next=generateGeneralPlan(circuit('D6'),2);
  const carried=carryDiagnosis(old,passed(old),next);
  assert.deepEqual(carried.results,{LED1:'pass',LED2:'pass'});
  const s={plan:next,carriedDiagnosis:carried};ensureAssembly(s);
  assert.equal(s.carriedDiagnosis,undefined);assert.ok(diagnosisPassed(s),'all passed: straight to 동작 코드');
});
test('a changed part (another colour) and an added one are diagnosed again; the rest keep 정상',()=>{
  const old=generateGeneralPlan(circuit()),next=generateGeneralPlan(circuit('D9','led-green'),2);
  assert.deepEqual(carryDiagnosis(old,passed(old),next).results,{LED1:'pass'});
  const s={plan:next,carriedDiagnosis:carryDiagnosis(old,passed(old),next)};ensureAssembly(s);
  assert.equal(diagnosisPassed(s),false);assert.equal(s.assembly.deviceTest.results.LED2,undefined);
});
test('nothing carried from a record of another plan, or a device not passed',()=>{
  const old=generateGeneralPlan(circuit()),next=generateGeneralPlan(circuit('D6'),2);
  assert.equal(carryDiagnosis(old,{planId:'x',revision:1,results:{LED1:'pass'}},next),null);
  assert.deepEqual(carryDiagnosis(old,{planId:old.id,revision:old.revision,results:{LED1:'fail',LED2:'pass'}},next).results,{LED2:'pass'});
});
