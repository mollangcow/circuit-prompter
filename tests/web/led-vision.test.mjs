import test from 'node:test';
import assert from 'node:assert/strict';
import {ledSteps,stepReport,mixed,judgeLedVision,ledVisionPrompt,ledVisionSchema,pendingLeds,ledPhaseOf} from '../../public/js/domain/led-vision.mjs';
import {testSketch,holdValue} from '../../public/js/domain/device-test.mjs';

const photos=list=>({found:true,photos:list.map(([lit,brightness],i)=>({photo:i+1,lit,brightness}))});

test('steps: off and full without PWM, four brightness steps with PWM',()=>{
  assert.deepEqual(ledSteps({pwm:false}),[0,9]);assert.deepEqual(ledSteps({pwm:true}),[0,2,5,9]);
  assert.equal(stepReport({pwm:false},9),1);assert.equal(stepReport({pwm:true},9),255);assert.equal(stepReport({pwm:true},2),holdValue(2));assert.equal(holdValue(2),12);
});
test('mixed keeps every index once',()=>{assert.deepEqual(mixed(4,()=>0.3).slice().sort(),[0,1,2,3]);});
test('on/off LED: pass when only the driven photo is lit',()=>{
  assert.equal(judgeLedVision(photos([[true,3],[false,0]]),[9,0]),'pass');
  assert.equal(judgeLedVision(photos([[false,0],[false,0]]),[9,0]),'fail');
  assert.equal(judgeLedVision(photos([[false,0],[true,2]]),[9,0]),'unclear');   // lit when it was off
  assert.equal(judgeLedVision(photos([[true,2],[true,2]]),[9,0]),'unclear');
});
test('PWM LED: full must look brighter than the dimmest step',()=>{
  assert.equal(judgeLedVision(photos([[true,2],[false,0],[true,3],[true,1]]),[5,0,9,2]),'pass');
  assert.equal(judgeLedVision(photos([[true,3],[false,0],[true,3],[true,3]]),[5,0,9,2]),'unclear');
  assert.equal(judgeLedVision(photos([[true,2],[false,0],[true,3],[false,0]]),[5,0,9,2]),'pass');   // the dimmest step may look off
  assert.equal(judgeLedVision(photos([[false,0],[false,0],[true,3],[true,1]]),[5,0,9,2]),'unclear');   // a dimmer step lit, a brighter one not
  assert.equal(judgeLedVision(photos([[false,0],[false,0],[true,3],[false,0]]),[5,0,9,2]),'pass');
});
test('no LED seen or a photo missing is unclear',()=>{
  assert.equal(judgeLedVision({found:false,photos:[]},[9,0]),'unclear');
  assert.equal(judgeLedVision({found:true,photos:[{photo:1,lit:true,brightness:3}]},[9,0]),'unclear');
  assert.equal(judgeLedVision(null,[9,0]),'unclear');
});
test('prompt names the color and never the order of the steps',()=>{
  const p=ledVisionPrompt('led-red',4);assert.match(p,/red LED/);assert.match(p,/4 photos/);assert.equal(ledVisionSchema(4).properties.photos.minItems,4);
});
test('sketch drives the LEDs in slow steps, one LED at a time',()=>{
  const plan={title:'t',hardware:{board:'uno-r3'},nets:[],components:[{id:'L1',type:'led-red',pins:{A:'D9'}},{id:'L2',type:'led-green',pins:{A:'D2'}}]};
  const {code}=testSketch(plan,'run1abcd');
  assert.match(code,/const int LV\[4\]=\{0,12,78,255\};/);
  // A round is the quick blinks (each LED on, off, on, off, 700 ms each), then the slow steps.
  assert.match(code,/unsigned long c=now%17600UL;if\(c<5600UL\)\{unsigned long ph=c\/700;o0=\(ph\/4==0&&ph%2==0\)\?LV\[3\]:0;\}else\{unsigned long ph=\(c-5600UL\)\/1500;o0=\(\(ph\/4\)%2==0\)\?LV\[ph%4\]:0;\}analogWrite\(9,o0\);/);
  assert.match(code,/o1=\(ph\/4==1&&ph%2==0\)\?1:0;\}else\{unsigned long ph=\(c-5600UL\)\/1500;o1=\(\(ph\/4\)%2==1&&ph%2\)\?1:0;\}digitalWrite\(2,o1\?HIGH:LOW\);/);
  assert.doesNotMatch(code,/hold/);
});
test('the camera observes until every LED of the diagnosis is judged, then hands over',()=>{
  const tests=[{id:'sw',role:'input',kind:'switch'},{id:'red',role:'output',kind:'led'},{id:'green',role:'output',kind:'led'},{id:'buzz',role:'output',kind:'tone'}],outputs=['red','green','buzz'];
  assert.deepEqual(pendingLeds(tests,outputs,{},{}),['red','green']);assert.equal(ledPhaseOf(['red','green']),'observe');
  // 정상 and 실패 are both judged; an LED left as 확인 필요 after the last try is too.
  assert.deepEqual(pendingLeds(tests,outputs,{red:'pass'},undefined),['green']);
  assert.deepEqual(pendingLeds(tests,outputs,{red:'fail'},{green:true}),[]);assert.equal(ledPhaseOf([]),'done');
  // The piezo (the user's 예 / 아니요) and the inputs do not hold the camera.
  assert.deepEqual(pendingLeds(tests,outputs,{red:'pass',green:'pass'},{}),[]);
  // No LED in the 진단 (none in the circuit, or none it drives): nothing for the camera to observe.
  assert.equal(pendingLeds(tests,['buzz'],{},{}),null);assert.equal(pendingLeds([tests[0],tests[3]],outputs),null);assert.equal(ledPhaseOf(null),'');
});
