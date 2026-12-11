import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {generateGeneralPlan} from '../../public/js/domain/general-plan.mjs';
import {deviceTests,sparePins,spareIds,testSketch,parseReport,reportIds} from '../../public/js/domain/device-test.mjs';
import {inputMixups,litPin,followers,analogRound} from '../../public/js/domain/pin-mixup.mjs';
import {watchText} from '../../public/js/domain/io-watch.mjs';

const load=p=>generateGeneralPlan(JSON.parse(fs.readFileSync(new URL(p,import.meta.url))));
const traffic=load('./traffic.fixture.json'),ldr=load('./ldr.fixture.json');
const rep=(v,n)=>Array(n).fill(v);

test('spare pins: the Uno pins the circuit leaves free, read by the 진단 sketch after the devices',()=>{
  const s=sparePins(traffic);
  assert.ok(!s.digital.includes('D2')&&s.digital.length>0&&s.analog.includes('A0'));
  const ids=[...reportIds(traffic),...spareIds(traffic)],code=testSketch(traffic,'r1').code;
  assert.match(code,/pinMode\(\d+,INPUT_PULLUP\)/);assert.match(code,/c=='P'/);
  const line='C|'+'r1'.replace(/\W/g,'').slice(-4)+'|'+ids.map(()=>1).join(',');
  assert.equal(Object.keys(parseReport(line,'r1',ids).values).length,ids.length);
});
test('inputs: a switch silent on its pin while a spare digital pin is pressed and let go is found there',()=>{
  const sw=deviceTests(traffic).find(t=>t.kind==='switch'),spare=sparePins(traffic).digital[0];
  const values={[sw.id]:rep(1,40),['pin:'+spare]:[...rep(1,10),...rep(0,10),...rep(1,20)]};
  assert.deepEqual(inputMixups({plan:traffic,values,focusId:sw.id}),[{id:sw.id,expected:'D'+sw.pin,found:spare}]);
  // Only the input being diagnosed is looked at.
  assert.deepEqual(inputMixups({plan:traffic,values}),[]);
  // Pressed on its own pin: nothing to tell.
  assert.deepEqual(inputMixups({plan:traffic,values:{...values,[sw.id]:[...rep(1,10),...rep(0,10),...rep(1,20)]},focusId:sw.id}),[]);
});
test('inputs: a light sensor silent on A0 while A1 moves smoothly is found on A1; an open pin flickering is not',()=>{
  const ldrT=deviceTests(ldr).find(t=>t.kind==='light'),spare=sparePins(ldr).analog[0];
  const ramp=Array.from({length:40},(_,i)=>700-i*12);
  assert.deepEqual(inputMixups({plan:ldr,values:{[ldrT.id]:rep(512,40),['pin:'+spare]:ramp},focusId:ldrT.id}),[{id:ldrT.id,expected:String(ldrT.pin),found:spare}]);
  const open=Array.from({length:40},(_,i)=>i%2?700:300);
  assert.deepEqual(inputMixups({plan:ldr,values:{[ldrT.id]:rep(512,40),['pin:'+spare]:open},focusId:ldrT.id}),[]);
});
// The knob (A0 in the drawing) in A1, the 조도센서's pin: an empty A2 copying A1 must not be
// taken for it, and turning the knob must not pass the 조도센서.
const knobAndLight=generateGeneralPlan({title:'k',behavior:'x',board:'uno-r3',parts:[
  {id:'POT1',catalogId:'potentiometer',pinOrder:['VCC','WIPER','GND']},{id:'LDR1',catalogId:'ldr',pinOrder:['1','2']},{id:'R1',catalogId:'resistor',value:'10000',pinOrder:['1','2']}],
  nets:[{id:'5V',endpoints:['POT1:VCC','LDR1:1','UNO:5V']},{id:'w',endpoints:['POT1:WIPER','UNO:A0']},{id:'s',endpoints:['LDR1:2','R1:1','UNO:A1']},{id:'GND',endpoints:['POT1:GND','R1:2','UNO:GND']}]});
// One 진단 round as the sketch reads it: A0 (knob), A1 (light), then A2..A5 (spare). Here the knob
// turns on A1, and every empty pin copies the pin read before it.
function roundOf(plan,a1){const keys=analogRound(plan).map(r=>r.key),out=Object.fromEntries(keys.map(k=>[k,[]]));let last=300;
  for(const v of a1){for(const k of keys){const x=k==='LDR1'?v:last+((k.length%3)-1);out[k].push(x);last=k==='LDR1'?v:x;}}return out;}
test('an empty analog pin copying the pin read before it is a follower, not a part',()=>{
  const turn=Array.from({length:40},(_,i)=>Math.round(512-490*Math.cos(i/5)));   // turned by hand: the speed changes
  const values=roundOf(knobAndLight,turn),ghosts=followers(knobAndLight,values);
  assert.ok(ghosts.has('pin:A2')&&ghosts.has('POT1'),'A2 and the knob\'s empty A0 copy A1');
  assert.ok(!ghosts.has('LDR1'),'A1 itself is the source');
});
test('the knob in the 조도센서\'s pin: found on A1 (not the empty A2 copying it)',()=>{
  // (Turned by hand: the speed changes; at a perfectly even speed a copy and a report-late source look alike.)
  const turn=Array.from({length:40},(_,i)=>Math.round(512-490*Math.cos(i/5))),values=roundOf(knobAndLight,turn);
  assert.deepEqual(inputMixups({plan:knobAndLight,values,focusId:'POT1'}),[{id:'POT1',expected:'A0',found:'A1'}]);
});
test('the knob turned back and forth on A1 while its own A0 (the 조도센서) wobbles in the hand\'s shade: found within 3 s',()=>{
  const keys=analogRound(knobAndLight).map(r=>r.key),out=Object.fromEntries(keys.map(k=>[k,[]]));let last=500;
  for(let i=0;i<60;i++){const sweep=Math.round(Math.abs(((i*90)%2046)-1023)),shade=500+Math.round(70*Math.sin(i/4));
    for(const k of keys){const x=k==='POT1'?shade:k==='LDR1'?sweep:last;out[k].push(x);last=x;}}
  assert.deepEqual(inputMixups({plan:knobAndLight,values:out,focusId:'POT1'}),[{id:'POT1',expected:'A0',found:'A1'}]);
});
// Drawing A0 knob / A1 조도센서; on the board the 조도센서 in A0 and the knob in A5.
// The empty A1, read first in the round, copies A5 of the report before (a little weaker,
// noisier, so its swing even looks wider): the knob is in A5, not A1.
test('the knob in a spare pin with an empty device pin copying it: found on the spare pin',()=>{
  const plan=generateGeneralPlan({title:'k',behavior:'x',board:'uno-r4-wifi',parts:[{id:'LDR1',catalogId:'ldr',pinOrder:['1','2']},{id:'R1',catalogId:'resistor',value:'10000',pinOrder:['1','2']},{id:'POT1',catalogId:'potentiometer',pinOrder:['VCC','WIPER','GND']}],
    nets:[{id:'5V',endpoints:['POT1:VCC','LDR1:1','UNO:5V']},{id:'w',endpoints:['POT1:WIPER','UNO:A0']},{id:'s',endpoints:['LDR1:2','R1:1','UNO:A1']},{id:'GND',endpoints:['POT1:GND','R1:2','UNO:GND']}]});
  const round=analogRound(plan),out=Object.fromEntries(round.map(r=>[r.key,[]]));let last=600,seed=7;const noise=()=>{seed=(seed*16807)%2147483647;return (seed%17)-8;};
  for(let i=0;i<60;i++){const knob=Math.round(512-500*Math.cos(i/4)),light=600+Math.round(10*Math.sin(i/5));
    for(const r of round){const x=r.pin==='A0'?light:r.pin==='A5'?knob:Math.round(.97*last+20+noise()*(r.pin==='A1'?3:1));out[r.key].push(x);last=x;}}
  assert.deepEqual(inputMixups({plan,values:out,focusId:'POT1'}),[{id:'POT1',expected:'A0',found:'A5'}]);
});
// Drawing A0, the only 조도센서 in A1; the empty pin after it (A2) is a little noisier, so its
// swing looks wider and must not be taken for the sensor. When the copy test cannot tell, the pin read
// later in the same report is the copy.
test('two pins moving as one: the later-read one is the copy, even when its swing is wider',()=>{
  const plan=generateGeneralPlan({title:'k',behavior:'x',board:'uno-r4-wifi',parts:[{id:'LDR1',catalogId:'ldr',pinOrder:['1','2']},{id:'R1',catalogId:'resistor',value:'10000',pinOrder:['1','2']}],
    nets:[{id:'5V',endpoints:['LDR1:1','UNO:5V']},{id:'s',endpoints:['LDR1:2','R1:1','UNO:A0']},{id:'GND',endpoints:['R1:2','UNO:GND']}]});
  const n=20,a1=Array.from({length:n},(_,i)=>300+i*20),a2=a1.map((x,i)=>x+(i%2?9:-9)),flat=Array(n).fill(500);
  const values={LDR1:flat,'pin:A1':a1,'pin:A2':a2,'pin:A3':flat,'pin:A4':flat,'pin:A5':flat};
  assert.deepEqual(inputMixups({plan,values,focusId:'LDR1'}),[{id:'LDR1',expected:'A0',found:'A1'}]);
});
test('LEDs: the pin under which the box clearly lights; none when nothing stands out',()=>{
  assert.deepEqual(litPin({D3:[2,3,2],D4:[40,42,41],D5:[3,2,4]},[1,2,1]),{pin:'D4',gain:39.666666666666664});
  assert.equal(litPin({D3:[20,21],D4:[22,23]},[1,1]),null);
  assert.equal(litPin({D3:[5,6]},[1,2]),null);
});
test('the toast: worded as chosen',()=>{
  assert.equal(watchText({kind:'pin',id:'SW1',expected:'D2',found:'D3'},()=>'택트 스위치'),'택트 스위치가 D2가 아니라 D3에 꽂혀 있는 것 같습니다. 옮길 방법을 안내할까요?');
  assert.equal(watchText({kind:'pin',id:'P1',expected:'A0',found:'A1'},()=>'가변저항'),'가변저항이 A0이 아니라 A1에 꽂혀 있는 것 같습니다. 옮길 방법을 안내할까요?');
});
