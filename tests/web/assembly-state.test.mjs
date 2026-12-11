import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {freshAssembly,assemblyCurrent,ensureAssembly,assemblyDone,leaveGuide,guidePaused} from '../../public/js/domain/assembly-state.mjs';
import {generateGeneralPlan} from '../../public/js/domain/general-plan.mjs';
const draft=JSON.parse(fs.readFileSync(new URL('./traffic.fixture.json',import.meta.url)));
const plan=generateGeneralPlan(draft);
const lastCheck=(a,i)=>a.stages[i]?.checks.at(-1)||null;

test('fresh progress starts at the first stage with the camera off by default',()=>{
  const a=freshAssembly(plan);
  assert.equal(a.stageIndex,0);
  assert.equal(a.cameraId,'');
  // One step per phase, in assembly order.
  assert.deepEqual(a.stages.map(s=>s.id),['low-large','tall-thin','board-wires','arduino-power']);
  assert.ok(a.stages.every(s=>s.checks.length===0));
  assert.equal(a.completedAt,null);
});
test('progress survives a reload but restarts when the plan changes',()=>{
  const s={plan,assembly:null};
  ensureAssembly(s);s.assembly.stageIndex=2;s.assembly.stages[0].checks.push({status:'ready'});
  const saved=JSON.parse(JSON.stringify(s));
  assert.ok(assemblyCurrent(saved));
  assert.equal(ensureAssembly(saved).stageIndex,2,'reloaded progress is kept');
  assert.equal(lastCheck(saved.assembly,0).status,'ready');
  const moved={...s,plan:{...plan,id:plan.id+'-moved'}};
  assert.equal(assemblyCurrent(moved),false);
  assert.equal(ensureAssembly(moved).stageIndex,0,'a new plan restarts assembly');
});
// 조립 시작 전으로 keeps a finished assembly: clearing it lost the scan's part
// boxes, as finishing it again registered the circuit anew.
test('조립 시작 전으로 keeps a finished assembly and only marks the guide as not started',()=>{
  const results={LED1:'pass'},s={plan,assembly:{...freshAssembly(plan),stageIndex:2,open:true,completedAt:123,deviceTest:{planId:plan.id,revision:plan.revision,results}},assemblyStarted:true,workspaceView:'guide',review:{status:'ok'},regions:{LED1:{x:1}},test:{port:'p'}};
  assert.equal(leaveGuide(s),true);
  assert.ok(assemblyDone(s),'still finished, so going to 프로그래밍 again does not register the circuit anew');
  assert.equal(s.assembly.deviceTest.results,results,'진단 results kept');assert.deepEqual(s.regions,{LED1:{x:1}});assert.deepEqual(s.review,{status:'ok'});assert.equal(s.assemblyStarted,true);
  // The circuit shows with 조립 가이드 시작 (not its steps), and the guide starts from step 1.
  assert.equal(guidePaused(s),true);assert.equal(s.assembly.stageIndex,0);assert.equal(s.assembly.open,false);assert.equal(s.workspaceView,'guide');
  // The mark only counts with that finished assembly: a new layout or circuit drops it.
  assert.equal(guidePaused({...s,assembly:freshAssembly(plan)}),false);assert.equal(guidePaused({...s,assembly:null}),false);assert.equal(guidePaused({...s,guidePaused:false}),false);
});
test('조립 시작 전으로 clears an unfinished assembly as before',()=>{
  const s={plan,assembly:{...freshAssembly(plan),stageIndex:1},assemblyStarted:true,workspaceView:'guide',review:{status:'ok'},regions:{a:1},test:{port:'p'},guidePaused:true};
  assert.equal(leaveGuide(s),false);
  assert.equal(s.assembly,undefined);assert.equal(s.assemblyStarted,false);assert.equal(s.review,null);assert.equal(s.test,null);assert.deepEqual(s.regions,{});assert.equal(guidePaused(s),false);assert.equal(s.workspaceView,'guide');
});
