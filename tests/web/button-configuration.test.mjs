import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {requestButtonConfiguration,recordButtonSelection,buttonInputQuestion,applyButtonConfiguration} from '../../public/js/domain/button-configuration.mjs';
import {validateCircuit,generateGeneralPlan} from '../../public/js/domain/general-plan.mjs';
const fixture=()=>JSON.parse(readFileSync(new URL('./actual-pulldown.fixture.json',import.meta.url)));
const result=()=>({circuit:fixture(),choices:[],questions:[],readyForApproval:true});
test('model-created button wiring cannot skip explicit user choice',()=>{
 const r=result(),s={};r.circuit.parts.filter(p=>p.catalogId==='pushbutton').forEach(p=>p.inputMode='internal-pullup');
 assert.ok(requestButtonConfiguration(r,s));assert.equal(r.readyForApproval,false);assert.equal(r.choices[0].question,buttonInputQuestion);assert.equal(r.choices[0].options.length,3);assert.deepEqual(s.buttonQuestionParts,['btn1','btn2']);
});
test('internal pullup selection removes only dedicated button bias parts and button supply',()=>{
 const r=result(),s={};requestButtonConfiguration(r,s);recordButtonSelection(s,[{question:buttonInputQuestion,optionId:'button-internal-pullup'}]);
 const next=result();assert.equal(requestButtonConfiguration(next,s),false);const d=next.circuit;validateCircuit(d);
 assert.equal(d.parts.filter(p=>p.catalogId==='resistor').length,4);assert.ok(d.parts.filter(p=>p.catalogId==='resistor').every(p=>p.value==='220'));
 assert.ok(!d.nets.some(n=>n.endpoints.includes('UNO:5V')));assert.ok(d.parts.filter(p=>p.catalogId==='pushbutton').every(p=>p.inputMode==='internal-pullup'&&p.activeLevel==='LOW'));
 const before=structuredClone(d);applyButtonConfiguration(d,s.buttonPreferences);assert.deepEqual(d,before,'topology rewrite is idempotent');
 for(const breadboardProfile of ['measured-400-v1','measured-830-v1']){const plan=generateGeneralPlan({...d,breadboardProfile});assert.equal(plan.components.filter(p=>p.type==='pushbutton'&&p.inputMode==='internal-pullup').length,2);}
});
for(const mode of ['external-pullup','external-pulldown'])test(mode+' preserves LED protection and installs confirmed 10k bias',()=>{
 const d=fixture();applyButtonConfiguration(d,{btn1:mode,btn2:mode});validateCircuit(d);assert.equal(d.parts.filter(p=>p.catalogId==='resistor'&&p.value==='10000').length,2);assert.equal(d.parts.filter(p=>p.catalogId==='resistor'&&p.value==='220').length,4);
 assert.ok(d.parts.filter(p=>p.catalogId==='pushbutton').every(p=>p.activeLevel===(mode==='external-pulldown'?'HIGH':'LOW')));
 const before=structuredClone(d);applyButtonConfiguration(d,{btn1:mode,btn2:mode});assert.deepEqual(d,before);
});
test('custom input is retained, and newly added buttons require their own choice',()=>{
 const r=result(),s={};requestButtonConfiguration(r,s);recordButtonSelection(s,[{question:buttonInputQuestion,optionId:'other',text:'버튼별로 다른 방식을 쓰고 싶어요'}]);assert.equal(s.buttonInputCustom,'버튼별로 다른 방식을 쓰고 싶어요');
 const next=result();assert.equal(requestButtonConfiguration(next,s),false);assert.deepEqual(next.circuit,fixture());next.circuit.parts.push({...next.circuit.parts.find(p=>p.id==='btn1'),id:'btn3'});assert.ok(requestButtonConfiguration(next,s));assert.deepEqual(s.buttonQuestionParts,['btn3']);
});

// When the AI asks "버튼 배선 방식" itself with no options, the app's card takes its place.
test('the AI asking the switch wiring itself gets the app card instead',()=>{
 for(const asked of [{questions:['버튼 배선 방식'],choices:[]},{questions:['풀업 저항 사용 여부'],choices:[{question:'풀업 저항 사용 여부',options:[]}]}]){
  const r={...result(),...asked},s={};
  assert.ok(requestButtonConfiguration(r,s));assert.equal(r.choices.length,1);assert.equal(r.choices[0].question,buttonInputQuestion);assert.deepEqual(r.questions,[buttonInputQuestion]);
 }
 // A question about what the switch does is the AI's and stays.
 const keep={...result(),questions:['버튼 동작 방식'],choices:[{question:'버튼 동작 방식',options:[{id:'a',label:'누를 때마다 모드 순환'}]}]},s={};
 assert.equal(requestButtonConfiguration(keep,s),false);assert.equal(keep.choices[0].question,'버튼 동작 방식');
});
