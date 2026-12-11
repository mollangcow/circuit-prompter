import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {findDraftLayout} from '../../public/js/domain/draft-layout.mjs';
import {acceptDraft,emptyProjectState,canReviewProposal,projectState,needsLayoutRecovery} from '../../public/js/domain/planning.mjs';
import {choicesOpen} from '../../public/js/domain/choices.mjs';
import {routeWires} from '../../public/js/domain/wire-routing.mjs';
const base=()=>JSON.parse(readFileSync(new URL('./traffic.fixture.json',import.meta.url)));
const twoButtons=()=>{const d=base();d.parts.push({id:'SW2',catalogId:'pushbutton',name:'버튼2',pinOrder:['A1','B1','A2','B2']});d.nets.push({id:'button1',endpoints:['SW2:A1','UNO:D7']});d.nets.find(n=>n.id==='ground').endpoints.push('SW2:B1');return d;};
test('draft packing finds routes with unchanged intent and connections',()=>{
 const d=twoButtons(),original=structuredClone(d),attempts=[];
 const plan=findDraftLayout(d,{revision:2,onAttempt:n=>attempts.push(n)});
 assert.ok(attempts.length>=1);assert.ok(attempts.length<=8);assert.ok(routeWires(plan).every(r=>r.points));
 assert.deepEqual(d,original);assert.deepEqual(plan.nets,d.nets);assert.deepEqual(plan.components.map(c=>c.id),d.parts.map(c=>c.id));assert.equal(plan.intent.description,d.behavior);
 const s=emptyProjectState();acceptDraft(s,{circuit:d,readyForApproval:true,choices:[],questions:[]},'요청',{plan});
 assert.ok(canReviewProposal(s));assert.equal(s.preparedCircuitPlan,plan);assert.equal(s.preparedCircuitKey,JSON.stringify(d));assert.equal(s.plan,null);
});
test('failed preparation preserves the circuit without asking the user to redesign it',()=>{
 const s=emptyProjectState(),approved={id:'approved'};s.plan=approved;
 const d=base(),error=Object.assign(new Error('배선 탐색 실패'),{code:'LAYOUT_SEARCH_EXHAUSTED'});
 acceptDraft(s,{circuit:d,readyForApproval:true,questions:[],choices:[]},'요청',{error});
 assert.equal(s.plan,approved);assert.deepEqual(s.circuitDraft,d);assert.equal(s.pendingCircuit,null);assert.equal(canReviewProposal(s),false);assert.equal(choicesOpen(s),false);assert.equal(s.draftRecovery,false);assert.equal(s.draftFailureCode,'LAYOUT_SEARCH_EXHAUSTED');
});
test('saved failed drafts resume once with a new solver, without recovery choices',()=>{
 const s=projectState({cp2:{...emptyProjectState(),circuitDraft:base(),draftError:'점퍼 삽입 공간이 부족합니다',draftRecovery:true,choices:[{options:[{id:'revise-layout-request'}]}]}});assert.equal(choicesOpen(s),false);assert.ok(needsLayoutRecovery(s,'new'));s.layoutAttemptVersion='new';assert.equal(needsLayoutRecovery(s,'new'),false);
 const d=base();d.parts[0].catalogId='invalid';let attempts=0;assert.throws(()=>findDraftLayout(d,{onAttempt:()=>attempts++}));assert.equal(attempts,0);
});

for(const buttons of [1,2])for(const count of [3,4])for(const reverse of [false,true])test(`${buttons} buttons with ${count} inline LEDs route without altering the circuit (${reverse?'K/A':'A/K'})`,()=>{
 const d=JSON.parse(readFileSync(new URL('./four-led.fixture.json',import.meta.url)));d.board='uno-r4-wifi';d.layoutPreference='row';
 const removed=new Set([...(buttons===1?['SW1']:[]),...(count===3?['L3','R3']:[])]);
 d.parts=d.parts.filter(p=>!removed.has(p.id));
 d.nets=d.nets.map(n=>({...n,endpoints:n.endpoints.filter(e=>!removed.has(e.split(':')[0]))})).filter(n=>n.endpoints.length>1);
 if(reverse)for(const p of d.parts.filter(p=>p.catalogId==='led-white'))p.pinOrder.reverse();
 const before=structuredClone(d),plan=findDraftLayout(d),routes=routeWires(plan);
 assert.deepEqual(d,before);assert.deepEqual(plan.nets,d.nets);assert.ok(routes.every(r=>r.points));
 if(count===4&&buttons===1)assert.ok(routes.flatMap(r=>r.ports).some(p=>p.label==='D2'&&p.side==='bottom'));
 const leds=plan.components.filter(c=>c.type==='led-white');assert.equal(new Set(leds.map(c=>c.terminals[0].hole.match(/[A-J]/)[0])).size,1);
});
