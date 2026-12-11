import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {generateGeneralPlan} from '../../public/js/domain/general-plan.mjs';
import {deviceTests} from '../../public/js/domain/device-test.mjs';
import {codeSignature,currentRunCode,diagnosisPassed,runReady,CODE_MESSAGE} from '../../public/js/domain/run-code.mjs';

// 코드 실행: the code made with the circuit stays while only positions move,
// is made again when the circuit or the wanted behaviour changes, and the
// button opens only after the assembly and a full 동작 진단.
const load=p=>JSON.parse(fs.readFileSync(new URL(p,import.meta.url)));
const plan=generateGeneralPlan(load('./traffic.fixture.json'));
const passAll=p=>({planId:p.id,revision:p.revision,results:Object.fromEntries(deviceTests(p).map(t=>[t.id,'pass']))});

test('wording is the one the user chose',()=>{
  assert.equal(CODE_MESSAGE,'코드를 생성했습니다.');
});

test('moving parts keeps the code; another pin or behaviour asks for new code',()=>{
  const sig=codeSignature(plan);
  const moved=structuredClone(plan);moved.components[0].terminals=moved.components[0].terminals.map(t=>({...t,hole:'Z99'}));
  assert.equal(codeSignature(moved),sig);
  const behaviour=structuredClone(plan);behaviour.intent={description:'다른 동작'};
  assert.notEqual(codeSignature(behaviour),sig);
  const pin=structuredClone(plan);const net=pin.nets.find(n=>n.endpoints.some(e=>/^UNO:D\d+$/.test(e)));net.endpoints=net.endpoints.map(e=>/^UNO:D\d+$/.test(e)?'UNO:D13':e);
  assert.notEqual(codeSignature(pin),sig);
  const s={plan,runCode:{signature:sig,code:'void setup(){} void loop(){}'}};
  assert.ok(currentRunCode(s));assert.equal(currentRunCode({...s,plan:behaviour}),null);
});

test('the button opens only after the assembly and every device passing',()=>{
  const runCode={signature:codeSignature(plan),code:'void setup(){} void loop(){}'};
  const done=s=>!!s.assembly?.completedAt;
  const all=passAll(plan),one=structuredClone(all);one.results[Object.keys(one.results)[0]]='fail';
  assert.ok(deviceTests(plan).length>0);
  assert.equal(runReady({plan,runCode,assembly:{deviceTest:all}},done),false);                 // not assembled
  assert.equal(runReady({plan,runCode,assembly:{completedAt:1,deviceTest:one}},done),false);   // a device failed
  assert.equal(runReady({plan,runCode,assembly:{completedAt:1}},done),false);                  // not diagnosed
  assert.equal(runReady({plan,assembly:{completedAt:1,deviceTest:all}},done),false);           // no code yet
  assert.equal(runReady({plan,runCode,assembly:{completedAt:1,deviceTest:all}},done),true);
  assert.equal(diagnosisPassed({plan,assembly:{deviceTest:{...all,revision:plan.revision+1}}}),false);  // results of another revision
});
