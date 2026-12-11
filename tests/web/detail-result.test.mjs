import test from 'node:test';
import assert from 'node:assert/strict';
import {validateDetailResult} from '../../public/js/domain/planning.mjs';
test('rejects silent empty detail responses',()=>{
  for(const result of [null,{}, {choices:[],questions:[],readyForApproval:false}, {choices:[],questions:[],readyForApproval:true}])assert.throws(()=>validateDetailResult(result));
});
test('accepts follow-up choices and unresolved questions',()=>{
  for(const result of [{choices:[{question:'초기 상태',options:[{id:'red',label:'빨강'}]}]},{questions:['전원은 어떻게 연결할까요?']}])assert.equal(validateDetailResult(result),result);
});
test('allows a ready circuit to proceed to electrical validation',()=>{
 const result={choices:[],questions:[],readyForApproval:true,circuit:{parts:[]}};
 assert.equal(validateDetailResult(result),result);
});

import {prepareDetailResult,resolveDetailResult,acceptDraft} from '../../public/js/domain/planning.mjs';
import {buttonInputQuestion} from '../../public/js/domain/button-configuration.mjs';
const partialButtonDraft=()=>({message:'',readyForApproval:false,choices:[],questions:[],circuit:{title:'3색 순환',behavior:'버튼을 눌러 다음 LED 점등',parts:[{id:'button1',catalogId:'pushbutton',purpose:'다음 색상으로 순환'}],nets:[]}});
test('partial circuit waiting for button wiring becomes the local choice card before validation',()=>{
 const state={};const result=prepareDetailResult(state,partialButtonDraft());
 assert.equal(result.choices[0].question,buttonInputQuestion);
 assert.equal(result.choices[0].options.length,3);
 assert.deepEqual(state.buttonQuestionParts,['button1']);
 assert.equal(state.circuitDraft.parts[0].purpose,'다음 색상으로 순환');
 assert.equal(result.circuit,undefined);assert.equal(result.readyForApproval,false);
 acceptDraft(state,result,'USB 전원');
 assert.equal(state.choices[0].question,buttonInputQuestion);
 assert.equal(state.pendingCircuit,null);
});
test('an empty detail response is repaired once without requesting another user answer',async()=>{
 const feedback=[];const state={};
 const result=await resolveDetailResult(async f=>{feedback.push(f);return feedback.length===1?{choices:[],questions:[],readyForApproval:false}:partialButtonDraft();},state);
 assert.equal(feedback.length,2);assert.match(feedback[1],/no actionable next step/);
 assert.equal(result.choices[0].question,buttonInputQuestion);
});
test('repeated empty responses stop after one repair and do not approve a circuit',async()=>{
 let count=0;const state={};
 await assert.rejects(resolveDetailResult(async()=>{count++;return {};},state),/선택지나 회로 정보가 없습니다/);
 assert.equal(count,2);assert.equal(state.pendingCircuit,undefined);
});
test('cancelled or failed requests are not retried as missing content',async()=>{
 let count=0;const controller=new AbortController();
 await assert.rejects(resolveDetailResult(async()=>{count++;controller.abort();return {};},{},{signal:controller.signal}),{name:'AbortError'});
 assert.equal(count,1);count=0;
 await assert.rejects(resolveDetailResult(async()=>{count++;throw Error('network');},{}),/network/);
 assert.equal(count,1);
});
