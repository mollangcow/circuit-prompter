import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {generateGeneralPlan} from '../../public/js/domain/general-plan.mjs';
import {deviceTests} from '../../public/js/domain/device-test.mjs';
import {watchFindings,watchText,readsPin,findingKey} from '../../public/js/domain/io-watch.mjs';
import {causeReport,causePrompt,normalizeCauses,FAIL_CAUSE_COPY} from '../../public/js/domain/test-failure.mjs';

// Continuous input/output watch and failure cause estimation.
const load=p=>JSON.parse(fs.readFileSync(new URL(p,import.meta.url)));
const plan=generateGeneralPlan(load('./traffic.fixture.json'));
const tests=deviceTests(plan),input=tests.find(t=>t.role==='input'),[a,b]=tests.filter(t=>t.role==='output');
const rep=(v,n)=>Array(n).fill(v);
const alt=n=>Array.from({length:n},(_,i)=>i%2);

test('a switch that changes by itself many times a second is a finding; a press is not',()=>{
  assert.equal(input.kind,'switch');
  const floating={[input.id]:alt(40)};
  assert.deepEqual(watchFindings({plan,values:floating,lastAt:1000,now:1100}),[{kind:'flicker',id:input.id}]);
  const pressed={[input.id]:[...rep(1,15),...rep(0,10),...rep(1,15)]};
  assert.deepEqual(watchFindings({plan,values:pressed,lastAt:1000,now:1100}),[]);
});

test('a board that stopped reporting is a finding, one that never reported yet is not',()=>{
  assert.deepEqual(watchFindings({plan,values:{},lastAt:1000,now:6000}),[{kind:'silent',id:''}]);
  assert.deepEqual(watchFindings({plan,values:{},lastAt:0,now:6000}),[]);
});

test('in the program, an input worked while no output changes is a finding only when the program reads it',()=>{
  const pin=input.pin,code=`const int buttonPin = ${pin};\nvoid loop(){ if(digitalRead(buttonPin)==LOW){} }`;
  const press=[...rep(1,40),...rep(0,30),...rep(1,30),...rep(0,30),...rep(1,40),...rep(0,30)];
  const values={[input.id]:press,...Object.fromEntries(tests.filter(t=>t.role==='output').map(t=>[t.id,rep(0,200)]))};
  assert.deepEqual(watchFindings({plan,values,lastAt:1000,now:1100,mode:'run',code}),[{kind:'still',id:input.id,out:a.id}]);
  assert.deepEqual(watchFindings({plan,values,lastAt:1000,now:1100,mode:'run',code:'void loop(){}'}),[]);
  assert.deepEqual(watchFindings({plan,values,lastAt:1000,now:1100,mode:'test',code}),[]);
  const lit={...values,[a.id]:[...rep(0,100),...rep(1,100)]};
  assert.deepEqual(watchFindings({plan,values:lit,lastAt:1000,now:1100,mode:'run',code}),[]);
  assert.ok(readsPin(`#define BTN ${pin}\nint v=digitalRead(BTN);`,pin));
  assert.ok(!readsPin(`int v=digitalRead(${pin}5);`,pin));
});

test('the toast lines end with the question and take the right particles',()=>{
  const name=id=>({[input.id]:'택트 스위치',[a.id]:'빨강 LED'}[id]||id);
  assert.equal(watchText({kind:'flicker',id:input.id},name),'택트 스위치 값이 저절로 바뀌고 있습니다. 문제가 생겼나요?');
  assert.equal(watchText({kind:'still',id:input.id,out:a.id},name),'택트 스위치를 바꿔도 빨강 LED가 그대로입니다. 문제가 생겼나요?');
  assert.equal(findingKey({kind:'silent',id:''}),'silent:');
});

test('the failure report carries the moved pin, the brightness seen and the LED\'s code lines',()=>{
  const code='void setup(){\n  pinMode('+a.pin+',OUTPUT);\n}\nvoid loop(){analogWrite('+a.pin+',o0);}';
  const watch=[...Array(10)].map((_,i)=>({drive:i%2,a:1,b:i%2?2:1.9}));
  const r=causeReport({plan,record:{results:{[b.id]:'pass'}},test:{values:{[input.id]:[1]}},id:a.id,name:c=>c.id,pins:()=>['D'+a.pin],moves:[{id:a.id,from:'D4',to:'D'+a.pin},{id:b.id,from:'D7',to:'D8'}],watch,view:{seen:100,tracked:90},code});
  assert.deepEqual(r.pinChangesAfterBuild,[{from:'D4',to:'D'+a.pin}]);
  assert.equal(r.camera.samplesOn,5);assert.equal(r.camera.checksWithCircuitInView,90);
  assert.equal(r.codeLines.length,2);assert.ok(r.boardSentReadings);
  assert.ok(r.otherDevices.some(d=>d.result==='pass'));
  assert.match(causePrompt(r,['x']),/pinChangesAfterBuild/);
});

test('the causes are kept short and unique, without a "don\'t know" choice',()=>{
  assert.equal(normalizeCauses({summary:'',causes:[{label:'a',works:false}]}),null);
  const n=normalizeCauses({summary:'점퍼선이 D4에 있습니다.',causes:[{label:'점퍼선 위치 오류 (D4)',works:false},{label:'점퍼선 위치 오류 (D4)'},{label:'잘 모르겠음'},{label:'카메라 인식 오류',works:true}]});
  assert.deepEqual(n.causes,[{label:'점퍼선 위치 오류 (D4)',works:false},{label:'카메라 인식 오류',works:true}]);
  assert.equal(FAIL_CAUSE_COPY.lead('빨강 LED'),'빨강 LED의 점멸을 확인하지 못했습니다.');
});

// Unsteady / dropped values (값이 불안정 / 값이 끊김): analog readings that jump about, or fall to an end at once.
import {jumpy,dropped} from '../../public/js/domain/io-watch.mjs';
const turnSlow=n=>Array.from({length:n},(_,i)=>Math.round(300+i*12));            // a hand turning the knob
const wobble=n=>Array.from({length:n},(_,i)=>Math.round(512+(i%2?1:-1)*(5+i%3*5)));     // ADC noise of a few counts
test('jumpy: a loose contact swings or spikes; a hand turning the knob or small noise does not',()=>{
  const loose=Array.from({length:40},(_,i)=>i%2?800:200);
  assert.equal(jumpy(loose,1023),true);
  const spikes=rep(500,40);spikes[10]=1000;spikes[25]=20;
  assert.equal(jumpy(spikes,1023),true);
  assert.equal(jumpy(turnSlow(40),1023),false);
  assert.equal(jumpy(wobble(40),1023),false);
  assert.equal(jumpy(loose.slice(0,10),1023),false);   // too few reports yet
});
test('dropped: from mid-range to an end in one report and kept there; turned to the end slowly is not',()=>{
  assert.equal(dropped([...rep(520,10),...rep(0,22)],1023),true);
  assert.equal(dropped([...rep(520,10),...rep(1023,22)],1023),true);
  assert.equal(dropped([...rep(520,10),...rep(0,8)],1023),false);                 // not for 1 s yet
  assert.equal(dropped([...Array.from({length:12},(_,i)=>520-i*45),...rep(0,22)],1023),false); // turned down
  assert.equal(dropped([...rep(40,10),...rep(0,22)],1023),false);                  // already near the end
});
test('watch: a light sensor that jumps or drops is named, and the toast words it as chosen',()=>{
  const ldr=generateGeneralPlan(JSON.parse(fs.readFileSync(new URL('./ldr.fixture.json',import.meta.url))));
  const sensor=deviceTests(ldr).find(t=>t.role==='input'&&t.kind==='light');
  assert.ok(sensor);
  const f1=watchFindings({plan:ldr,values:{[sensor.id]:Array.from({length:40},(_,i)=>i%2?800:200)},lastAt:1000,now:1100});
  assert.deepEqual(f1,[{kind:'jumpy',id:sensor.id}]);
  const f2=[{kind:'drop',id:sensor.id}];   // (worded for a knob; a 조도센서 is not checked for drops)
  assert.equal(watchText(f1[0],()=>'조도 센서'),'조도 센서 값이 불안정하게 바뀌고 있습니다. 문제가 생겼나요?');
  assert.equal(watchText(f2[0],()=>'조도 센서'),'조도 센서 값이 갑자기 끊겼습니다. 문제가 생겼나요?');
});

// Intent check: the AI compares the run's readings with the planned behaviour.
import {intentDue,intentTrace,intentSignature,intentPrompt,normalizeIntent,INTENT_EVERY_MS} from '../../public/js/domain/io-watch.mjs';
test('intent check: due only while the program runs with a behaviour, enough readings and time; capped',()=>{
  const values={[input.id]:rep(1,200),[a.id]:rep(0,200)},base={mode:'run',behavior:'버튼을 누르면 LED가 켜집니다',values,plan,now:20000};
  assert.equal(intentDue(base),true);
  assert.equal(intentDue({...base,mode:'test'}),false);
  assert.equal(intentDue({...base,behavior:''}),false);
  assert.equal(intentDue({...base,lastAt:20000-INTENT_EVERY_MS+1}),false);
  assert.equal(intentDue({...base,busy:true}),false);
  assert.equal(intentDue({...base,checks:30}),false);
  assert.equal(intentDue({...base,values:{[input.id]:rep(1,20)}}),false);
});
test('intent trace: few samples per device with what the numbers mean; same-looking windows share a signature',()=>{
  const values={[input.id]:[...rep(1,100),...rep(0,60)],[a.id]:rep(0,160)};
  const tr=intentTrace({plan,values,name:id=>'이름'+id});
  const sw=tr.find(d=>d.id===input.id);
  assert.equal(sw.samples.length,16);assert.equal(sw.changes,1);assert.match(sw.range,/pressed/);
  assert.equal(tr.find(d=>d.id===a.id).max,0);
  const again=intentTrace({plan,values:{[input.id]:[...rep(1,100),...rep(0,60)],[a.id]:rep(0,160)}});
  assert.equal(intentSignature(tr),intentSignature(again));
  assert.match(intentPrompt({behavior:'버튼을 누르면 켜짐',code:'void loop(){}',trace:tr}),/버튼을 누르면 켜짐/);
});
test('intent answer: unknown devices dropped, a mismatch kept, the toast worded as chosen',()=>{
  assert.deepEqual(normalizeIntent({matches:false,sure:true,device:a.id,observed:'버튼을 눌러도 꺼져 있습니다.',expected:'버튼을 누르면 켜져야 합니다.'},[a.id]),
    {matches:false,sure:true,id:a.id,observed:'버튼을 눌러도 꺼져 있습니다.',expected:'버튼을 누르면 켜져야 합니다.'});
  assert.equal(normalizeIntent({matches:false,sure:true,device:'X9'},[a.id]).id,'');
  assert.equal(normalizeIntent(null),null);
  assert.equal(watchText({kind:'intent',id:a.id},()=>'빨강 LED'),'빨강 LED가 계획과 다르게 작동하고 있습니다. 문제가 생겼나요?');
  assert.equal(watchText({kind:'intent',id:a.id},()=>'가변저항'),'가변저항이 계획과 다르게 작동하고 있습니다. 문제가 생겼나요?');
});

// 조도센서 diagnosis: a hand over the sensor indoors moves the reading about 100 or more.
import {judgeInput} from '../../public/js/domain/device-test.mjs';
test('light sensor check: passes on a swing of about 100 anywhere in the range, not before',()=>{
  const p={components:[],nets:[]};
  assert.equal(judgeInput({kind:'light'},[620,610,515,600],p).status,'pass');
  assert.equal(judgeInput({kind:'light'},[620,600,560,590],p).status,'waiting');
});
test('jumpy: a finger tapped over a 조도센서 (several reports each way) is not jumpy; drop is for knobs only',()=>{
  const tap=Array.from({length:40},(_,i)=>[730,600,300,280,450,700][i%6]);
  assert.equal(jumpy(tap,1023),false);
  const ldr=generateGeneralPlan(JSON.parse(fs.readFileSync(new URL('./ldr.fixture.json',import.meta.url))));
  const sensor=deviceTests(ldr).find(t=>t.kind==='light');
  assert.deepEqual(watchFindings({plan:ldr,values:{[sensor.id]:[...rep(520,10),...rep(0,22)]},lastAt:1000,now:1100}),[]);
});
