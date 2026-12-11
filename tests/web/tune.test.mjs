import test from 'node:test';
import assert from 'node:assert/strict';
import {generateGeneralPlan} from '../../public/js/domain/general-plan.mjs';
import {tunables,setTune,runSketch} from '../../public/js/domain/device-test.mjs';

// Range tuning: a 조도센서's range lives in CP_<id>_LO / CP_<id>_HI, which the
// monitoring panel's slider moves while the code runs ('T<k>,<lo>,<hi>.').
const plan=generateGeneralPlan({title:'k',behavior:'x',board:'uno-r3',parts:[{id:'LDR1',catalogId:'ldr',pinOrder:['1','2']},{id:'R1',catalogId:'resistor',value:'10000',pinOrder:['1','2']},
  {id:'LED1',catalogId:'led-green',pinOrder:['A','K']},{id:'R2',catalogId:'resistor',value:'220',pinOrder:['1','2']}],
  nets:[{id:'5V',endpoints:['LDR1:1','UNO:5V']},{id:'s',endpoints:['LDR1:2','R1:1','UNO:A0']},{id:'d',endpoints:['UNO:D9','R2:1']},{id:'a',endpoints:['R2:2','LED1:A']},{id:'GND',endpoints:['R1:2','LED1:K','UNO:GND']}]});
const code='const int CP_LDR1_LO = 300;\nconst int CP_LDR1_HI = 800;\nvoid setup(){pinMode(9,OUTPUT);}\nvoid loop(){analogWrite(9,constrain(map(analogRead(A0),CP_LDR1_LO,CP_LDR1_HI,255,0),0,255));}';
test('the range numbers are found, and set again in the code',()=>{
  assert.deepEqual(tunables(code,plan),[{id:'LDR1',lo:300,hi:800,lowVar:'CP_LDR1_LO',highVar:'CP_LDR1_HI'}]);
  assert.match(setTune(code,'LDR1',250,700),/CP_LDR1_LO = 250;\nconst int CP_LDR1_HI = 700;/);
  assert.deepEqual(tunables('void setup(){}void loop(){}',plan),[],'a code without them has no slider');
});
test('the run sketch lets the app change them: not const, and a T command sets them',()=>{
  const sk=runSketch(code,plan,'r1');
  assert.doesNotMatch(sk,/const\s+int\s+CP_LDR1_/);assert.match(sk,/int CP_LDR1_LO = 300;/);
  assert.match(sk,/if\(k==0\)\{CP_LDR1_LO=lo;CP_LDR1_HI=hi;\}/);assert.match(sk,/void loop\(\)\{[\s\S]*cpTune\(\);/);
  // Outside setup(): the setter comes before it.
  assert.ok(sk.indexOf('void cpTuneSet(')<sk.indexOf('void setup(){'));
  assert.doesNotMatch(runSketch('void setup(){}void loop(){}',plan,'r1'),/cpTune/,'none without range numbers');
});
test('the 가변저항 has its range numbers too',()=>{
  const p=generateGeneralPlan({title:'k',behavior:'x',board:'uno-r3',parts:[{id:'POT1',catalogId:'potentiometer',pinOrder:['VCC','WIPER','GND']}],nets:[{id:'5V',endpoints:['POT1:VCC','UNO:5V']},{id:'w',endpoints:['POT1:WIPER','UNO:A0']},{id:'GND',endpoints:['POT1:GND','UNO:GND']}]});
  assert.deepEqual(tunables('const int CP_POT1_LO = 0;\nconst int CP_POT1_HI = 1023;',p),[{id:'POT1',lo:0,hi:1023,lowVar:'CP_POT1_LO',highVar:'CP_POT1_HI'}]);
});
import {rgbLevels,RGB_LEVEL_BASE,RGB_RUN_BASE} from '../../public/js/domain/device-test.mjs';
test('RGB brightness: each colour 0 to 255 while the code runs; older on/off and 진단 values still read',()=>{
  assert.deepEqual(rgbLevels(RGB_LEVEL_BASE+255+128*256+40*65536),[255,128,40]);
  assert.deepEqual(rgbLevels(RGB_RUN_BASE+5),[255,0,255]);
  assert.deepEqual(rgbLevels(2),[0,255,0]);assert.deepEqual(rgbLevels(0),[0,0,0]);
});

test('the run sketch skips the newline the server adds after each command',()=>{
  const out=runSketch(code,plan,'run-x');
  // Without this, the "\n" after the first T command stays first in the serial
  // buffer and the board ignores every later T and S (stop) command.
  assert.match(out,/void loop\(\)\{\n  while\(Serial\.available\(\)&&\(Serial\.peek\(\)=='\\n'/);
  assert.match(out,/cpTune\(\)\{while\(Serial\.available\(\)\)\{char c=Serial\.peek\(\);if\(!cpTn&&\(c=='\\n'/);
});
