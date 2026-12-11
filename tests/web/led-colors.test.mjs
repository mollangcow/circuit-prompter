// LED colours: the app asks with a choice card for LED colours the user has not chosen.
// Behaviour options are three different ideas.
import test from 'node:test';
import assert from 'node:assert/strict';
import {requestLedColors,recordLedColorSelection,namedLedColors,ledColorOptions,ledColorNote} from '../../public/js/domain/led-colors.mjs';
import {prepareDetailResult,resolveDetailResult,BEHAVIOR_OPTION_COUNT} from '../../public/js/domain/planning.mjs';

const draft=()=>({title:'t',behavior:'b',board:'uno-r4-wifi',parts:[
  {id:'L1',catalogId:'led-red',name:'빨강 LED',purpose:'가변저항으로 밝기 조절',pinOrder:['A','K']},
  {id:'L2',catalogId:'led-yellow',name:'노랑 LED',purpose:'어두우면 켜짐',pinOrder:['A','K']},
  {id:'L3',catalogId:'led-green',pinOrder:['A','K']},
  {id:'R1',catalogId:'resistor',value:'220',pinOrder:['1','2']}],nets:[]});
const ready=()=>({readyForApproval:true,circuit:draft(),choices:[],questions:[]});
const say=text=>({role:'user',text});

test('three LEDs named without colours get a colour card per LED with the kit\'s five colours',()=>{
  const state={},result=ready();
  assert.equal(requestLedColors(result,state,namedLedColors([say('버튼1개, 조도센서1개, 가변저항1개, LED 3개로 뭘 만들고싶어.')])),true);
  assert.equal(result.readyForApproval,false);
  assert.deepEqual(result.choices.map(c=>c.question),['LED 1 색상','LED 2 색상','LED 3 색상']);
  assert.equal(result.choices[0].subtitle,'역할: 가변저항으로 밝기 조절');
  assert.deepEqual(result.choices[0].options.map(o=>o.label),['빨강','노랑','초록','파랑','흰색']);
  assert.ok(result.choices[0].options.every(o=>o.catalogId?.startsWith('led-')&&!o.recommended));
});
test('the card\'s answers go into the circuit and are not asked again (part names change colour too)',()=>{
  const state={};requestLedColors(ready(),state,{});
  const opt=ledColorOptions(),blue=opt.find(o=>o.label==='파랑'),white=opt.find(o=>o.label==='흰색');
  recordLedColorSelection(state,[{question:'LED 1 색상',optionId:blue.id,catalogId:blue.catalogId},{question:'LED 2 색상',optionId:white.id,catalogId:white.catalogId},{question:'LED 3 색상',optionId:'other',text:'빨간색으로 할게요'}]);
  assert.deepEqual(state.ledColors,{L1:'led-blue',L2:'led-white',L3:'led-red'});
  const again=ready();
  assert.equal(requestLedColors(again,state,{}),false);
  assert.deepEqual(again.circuit.parts.slice(0,3).map(p=>p.catalogId),['led-blue','led-white','led-red']);
  assert.equal(again.circuit.parts[0].name,'파랑 LED');
  assert.equal(ledColorNote(state),JSON.stringify({L1:'led-blue',L2:'led-white',L3:'led-red'}));
});
test('colours the user named are not asked; only the other LEDs are',()=>{
  const all=ready(),s1={};
  assert.equal(requestLedColors(all,s1,namedLedColors([say('빨강, 노랑, 초록 LED로 만들어 줘')])),false);
  const some=ready(),s2={};
  assert.equal(requestLedColors(some,s2,namedLedColors([say('빨간 LED 하나 포함해서 LED 3개')])),true);
  assert.deepEqual(some.choices.map(c=>c.question),['LED 2 색상','LED 3 색상']);
});
test('a colour word counts only when it goes with an LED',()=>{
  assert.deepEqual(namedLedColors([say('led가 파란 점선 줄에 맞게 꽂혔다는 말이 무슨 말이야')]),{});
  assert.deepEqual(namedLedColors([say('빨간 LED 2개, 파란 LED 1개')]),{'led-red':2,'led-blue':1});
  assert.deepEqual(namedLedColors([say('빨강, 노랑, 초록 LED 3개')]),{'led-red':1,'led-yellow':1,'led-green':1});
  // AI가 쓴 선택지 글(— 뒤의 역할)과 다른 사람의 말은 세지 않음
  assert.deepEqual(namedLedColors([say('동작 방식\n→ 버튼으로 바꾸기 — 빨강 LED: 켜짐'),{role:'assistant',text:'빨강 LED를 씁니다'}]),{});
  assert.deepEqual(namedLedColors([say('LED 2 색상\n→ 파랑')]),{'led-blue':1});
});
test('waits while other questions remain, and never asks again for an approved circuit\'s LEDs',()=>{
  const busy={...ready(),readyForApproval:false,choices:[{question:'동작 방식',options:[{id:'a',label:'a'},{id:'b',label:'b'}]}],questions:['동작 방식']};
  assert.equal(requestLedColors(busy,{},{}),false);
  assert.equal(requestLedColors(ready(),{approvedCircuit:draft()},{}),false);
});
test('planning keeps the draft while the LED colour card is open',()=>{
  const state={},r=prepareDetailResult(state,ready());
  assert.equal(r.choices[0].question,'LED 1 색상');assert.equal(r.circuit,undefined);assert.equal(state.circuitDraft.parts[0].id,'L1');
});

const behaviour=n=>({readyForApproval:false,choices:[{question:'동작 방식',options:Array.from({length:n},(_,i)=>({id:'b'+i,label:'아이디어 '+i,controls:[{component:'택트 스위치',action:'누르면 바꾸기'}]}))}],questions:['동작 방식']});
test('behaviour questions with fewer than three options are sent back once; more are cut to three',async()=>{
  const prompts=[];
  const r=await resolveDetailResult(async fb=>{prompts.push(fb);return prompts.length===1?behaviour(2):behaviour(5);},{});
  assert.equal(prompts.length,2);assert.match(prompts[1],/exactly 3 options/);
  assert.equal(r.choices[0].options.length,BEHAVIOR_OPTION_COUNT);
  const once=[];await resolveDetailResult(async fb=>{once.push(fb);return behaviour(3);},{});
  assert.equal(once.length,1);
});
