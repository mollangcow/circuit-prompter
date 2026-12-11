import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {generateGeneralPlan} from '../../public/js/domain/general-plan.mjs';
import {deviceTests} from '../../public/js/domain/device-test.mjs';
import {failureReport,failurePrompt,failureIntro} from '../../public/js/domain/device-failure.mjs';

// 작동오류: the failed device's log next to every other device's, for the AI
// to tell this part's fault from one all the parts share.
const load=p=>JSON.parse(fs.readFileSync(new URL(p,import.meta.url)));
const plan=generateGeneralPlan(load('./traffic.fixture.json'));
const [input]=deviceTests(plan).filter(t=>t.role==='input'),[a,b]=deviceTests(plan).filter(t=>t.role==='output');

test('the report holds the failed device, the others, the readings and its wiring',()=>{
  const test={status:'running',values:{[input.id]:[1,1,0,1]},logs:{[a.id]:[{text:'재생'},{text:'작동오류'}],[b.id]:[{text:'재생'},{text:'작동'}]},played:{[a.id]:true,[b.id]:true}};
  const record={results:{[a.id]:'fail',[b.id]:'pass',[input.id]:'pass'}};
  const r=failureReport({plan,record,test,id:a.id,name:c=>c.id,pins:()=>['D3']});
  assert.equal(r.failed.id,a.id);assert.equal(r.failed.result,'fail');assert.deepEqual(r.failed.log,['재생','작동오류']);assert.equal(r.failed.playedOnBoard,true);
  assert.ok(r.others.every(o=>o.id!==a.id));
  assert.equal(r.others.find(o=>o.id===b.id).result,'pass');
  assert.deepEqual([r.others.find(o=>o.id===input.id).readings,r.others.find(o=>o.id===input.id).min,r.others.find(o=>o.id===input.id).max],[4,0,1]);
  assert.equal(r.boardSentAnyReading,true);
  assert.ok(r.wiring.length>0&&r.wiring.every(n=>n.some(e=>e.startsWith(a.id+':'))||n.some(e=>/^R/.test(e))));
});

test('no readings from any input is told to the AI as such',()=>{
  const r=failureReport({plan,record:{results:{[a.id]:'fail'}},test:{status:'running',values:{},logs:{}},id:a.id,name:c=>c.id,pins:()=>[]});
  assert.equal(r.boardSentAnyReading,false);
  const text=failurePrompt(r);
  assert.match(text,/this part alone/);assert.match(text,/shared by all the parts/);assert.match(text,/합니다체/);
  assert.match(text,/plain text \(no JSON\)/);
  assert.equal(failureIntro('빨강 LED'),'빨강 LED의 작동오류 원인을 찾고 있습니다. 잠시만 기다려 주세요.');
});
