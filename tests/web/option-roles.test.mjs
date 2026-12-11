// Behaviour cards: no 추천 on what the circuit does, and each part's role shown.
import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeQuestionChoices} from '../../public/js/domain/choices.mjs';
import {roleLines,partOfRole,keyRoleLines} from '../../public/js/domain/option-roles.mjs';
import {buttonInputOptions,buttonInputQuestion} from '../../public/js/domain/button-configuration.mjs';

test('a behaviour question loses its 추천 and keeps the AI order; the wiring card keeps its pick',()=>{
  const [q]=normalizeQuestionChoices([{question:'동작 방식',options:[{id:'b',label:'B',controls:[{component:'택트 스위치',action:'x'}]},{id:'a',label:'A',recommended:true,controls:[{component:'택트 스위치',action:'y'}]}]}]);
  assert.deepEqual(q.options.map(o=>[o.id,!!o.recommended]),[['b',false],['a',false]]);
  const [r]=normalizeQuestionChoices([{question:'LED가 어떻게 반응할까요?',options:[{id:'a',label:'A',recommended:true},{id:'b',label:'B'}]}]);
  assert.ok(r.options.every(o=>!o.recommended));
  const [w]=normalizeQuestionChoices([{question:buttonInputQuestion,options:buttonInputOptions.map(o=>({...o,controls:[{component:'택트 스위치 1',action:'전원 전환'}]}))}]);
  assert.ok(w.options[0].recommended&&w.options[0].id==='button-internal-pullup');
});
test('roles: the app part names, same action on one line, a drawing for each part',()=>{
  const lines=roleLines([{component:'버튼 1',action:'자동과 수동 전환'},{component:'조도센서 1',action:'어두울수록 LED 개수 증가'},{component:'LED 1',action:'밝기 단계 표시'},{component:'LED 2',action:'밝기 단계 표시'},{component:'LED 3',action:'밝기 단계 표시'}]);
  assert.deepEqual(lines.map(l=>[l.name,l.action,l.partId]),[['택트 스위치','자동과 수동 전환','pushbutton'],['조도센서','어두울수록 LED 개수 증가','ldr'],['LED 3개','밝기 단계 표시','led-red']]);
  const two=roleLines([{component:'택트 스위치 1',action:'증가'},{component:'택트 스위치 2',action:'감소'},{component:'초록 단색 LED',action:'켜짐'}]);
  assert.deepEqual(two.map(l=>l.name),['택트 스위치 1','택트 스위치 2','초록 LED']);
  assert.equal(partOfRole('노랑 LED'),'led-yellow');assert.equal(partOfRole('가변저항'),'potentiometer');assert.equal(partOfRole('RGB LED'),'rgb-led');
});

// Essentials only: only the input parts' lines; the LEDs are said by the sentence.
test('the card keeps only the input parts, or every line when there is no input',()=>{
  const c=[{component:'택트 스위치',action:'누르면 켜고 끄기'},{component:'조도센서',action:'어두울수록 더 켜짐'},{component:'가변저항',action:'돌리면 밝기 조절'},{component:'빨강 LED',action:'1단계'},{component:'노랑 LED',action:'2단계'}];
  assert.deepEqual(keyRoleLines(c).map(l=>l.name),['택트 스위치','조도센서','가변저항']);
  assert.deepEqual(keyRoleLines([{component:'빨강 LED',action:'깜빡임'}]).map(l=>l.name),['빨강 LED']);
});
