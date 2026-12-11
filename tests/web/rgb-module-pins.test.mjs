import test from 'node:test';
import assert from 'node:assert/strict';
import {requestRgbPinOrder,recordRgbPinSelection,rgbPinQuestion,rgbPinOptions} from '../../public/js/domain/rgb-module-pins.mjs';
import {prepareDetailResult} from '../../public/js/domain/planning.mjs';

const draft=()=>({title:'t',behavior:'b',board:'uno-r3',parts:[{id:'RGB1',catalogId:'rgb-led-module',pinOrder:['R','COM','G','B']}],nets:[]});
test('RGB 모듈 핀 배열: asked by the app once nothing else is open, then written into the circuit',()=>{
  const state={};
  const result={readyForApproval:true,circuit:draft(),choices:[],questions:[]};
  assert.equal(requestRgbPinOrder(result,state),true);
  assert.equal(result.readyForApproval,false);
  assert.equal(result.choices[0].question,rgbPinQuestion);
  assert.deepEqual(result.choices[0].options.map(o=>o.label),['R, G, B, −','B, G, R, −','−, R, G, B','−, B, G, R']);
  recordRgbPinSelection(state,[{question:rgbPinQuestion,optionId:rgbPinOptions()[1].id}]);
  assert.deepEqual(state.rgbPinOrders.RGB1,['B','G','R','COM']);
  const again={readyForApproval:true,circuit:draft(),choices:[],questions:[]};
  assert.equal(requestRgbPinOrder(again,state),false);
  assert.deepEqual(again.circuit.parts[0].pinOrder,['B','G','R','COM']);
  assert.equal(again.circuit.parts[0].variant,'cathode');
});
test('RGB 모듈 핀 배열 waits while the AI still asks something else, and the planning step holds the draft',()=>{
  const state={},busy={readyForApproval:false,circuit:draft(),choices:[{question:'LED 색',options:[{id:'a',label:'a'},{id:'b',label:'b'}]}],questions:['LED 색']};
  assert.equal(requestRgbPinOrder(busy,state),false);
  const s2={},r=prepareDetailResult(s2,{readyForApproval:true,circuit:draft(),choices:[],questions:[]});
  assert.equal(r.choices[0].question,rgbPinQuestion);assert.equal(r.circuit,undefined);assert.equal(s2.circuitDraft.parts[0].id,'RGB1');
});

// Behaviour intent: after 코드를 생성했습니다, each input and output device with its confirmed purpose, no pins.
import fs from 'node:fs';
import {generateGeneralPlan} from '../../public/js/domain/general-plan.mjs';
import {intentMessage,INTENT_TITLE,codeMessage,CODE_MESSAGE} from '../../public/js/domain/run-code.mjs';
test('intent message: one line per input or output device with its purpose; none without purposes',()=>{
  const spec=JSON.parse(fs.readFileSync(new URL('./traffic.fixture.json',import.meta.url)));
  const plan=generateGeneralPlan(spec),io=plan.components.filter(c=>c.type!=='resistor');
  io.forEach((c,i)=>{c.purpose='역할 '+(i+1);});
  const text=intentMessage(plan,null,c=>c.id);
  assert.equal(text.split('\n')[0],INTENT_TITLE);
  assert.equal(text.split('\n').length,1+io.length);
  assert.ok(io.every((c,i)=>text.includes(`- ${c.id}: 역할 ${i+1}`)));
  assert.doesNotMatch(text,/\bD\d+\b/);
  io.forEach(c=>{delete c.purpose;});
  assert.equal(intentMessage(plan,null),'');
});

test('code message: 현재 동작 의도 in the same bubble, under 코드를 생성했습니다',()=>{
  const spec=JSON.parse(fs.readFileSync(new URL('./traffic.fixture.json',import.meta.url)));
  const plan=generateGeneralPlan(spec),io=plan.components.filter(c=>c.type!=='resistor');
  assert.equal(INTENT_TITLE,'현재 동작 의도');
  assert.equal(codeMessage(plan,null),CODE_MESSAGE);
  io.forEach((c,i)=>{c.purpose='역할 '+(i+1);});
  const text=codeMessage(plan,null,c=>c.id);
  assert.ok(text.startsWith(CODE_MESSAGE+'\n\n'+INTENT_TITLE+'\n- '));
});
