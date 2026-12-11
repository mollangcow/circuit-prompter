import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {generateGeneralPlan} from '../../public/js/domain/general-plan.mjs';
import {deviceTests,testSketch,parseReport,judgeInput,pinToken,reportIds,runSketch,RGB_RUN_BASE} from '../../public/js/domain/device-test.mjs';

// 조립 v2: after assembly one sketch, written by the app from the plan,
// reports every input device and drives one output at a time on command.
const load=p=>JSON.parse(fs.readFileSync(new URL(p,import.meta.url)));
const traffic=generateGeneralPlan(load('./traffic.fixture.json'));
const mix=generateGeneralPlan({title:'mix',behavior:'t',board:'uno-r3',parts:[{id:'SW1',catalogId:'pushbutton',pinOrder:['A1','B1','A2','B2'],inputMode:'internal-pullup'},{id:'POT1',catalogId:'potentiometer',pinOrder:['VCC','WIPER','GND']},{id:'TMP1',catalogId:'tmp36',pinOrder:['VCC','OUT','GND']},{id:'PZ1',catalogId:'piezo',pinOrder:['+','-']},{id:'SV1',catalogId:'servo',pinOrder:['VCC','GND','SIGNAL']},{id:'LED1',catalogId:'led-red',pinOrder:['A','K']},{id:'R1',catalogId:'resistor',value:'220',pinOrder:['1','2']}],
  nets:[{id:'GND',endpoints:['UNO:GND','SW1:B1','POT1:GND','TMP1:GND','PZ1:-','SV1:GND','LED1:K']},{id:'V',endpoints:['UNO:5V','POT1:VCC','TMP1:VCC','SV1:VCC']},{id:'b',endpoints:['UNO:D2','SW1:A1']},{id:'w',endpoints:['UNO:A0','POT1:WIPER']},{id:'t',endpoints:['UNO:A1','TMP1:OUT']},{id:'p',endpoints:['UNO:D8','PZ1:+']},{id:'s',endpoints:['UNO:D9','SV1:SIGNAL']},{id:'l',endpoints:['UNO:D3','R1:1']},{id:'la',endpoints:['R1:2','LED1:A']}]});

test('every input and output device gets a test on its own pin',()=>{
  assert.equal(pinToken('D3'),'3');assert.equal(pinToken('A0'),'A0');
  const kinds=Object.fromEntries(deviceTests(mix).map(t=>[t.id,[t.kind,t.pin]]));
  assert.deepEqual(kinds,{SW1:['switch','2'],POT1:['turn','A0'],TMP1:['temperature','A1'],PZ1:['tone','8'],SV1:['servo','9'],LED1:['led','3']});
  assert.equal(deviceTests(mix).find(t=>t.id==='SW1').pullup,true);
});

test('the sketch reports inputs and drives every output by itself',()=>{
  const {code,outputs}=testSketch(mix,'run-x');
  assert.deepEqual(outputs,['PZ1','SV1','LED1']);
  assert.match(code,/pinMode\(2,INPUT_PULLUP\)/);assert.match(code,/analogRead\(A0\)/);assert.match(code,/digitalRead\(2\)/);
  assert.match(code,/tone\(8,880,300\)/);assert.match(code,/c=='S'\)\{run=false;allOff\(\);\}else if\(c=='R'\)\{run=true;\}/,'S stops the outputs, R lets them go on');assert.match(code,/Serial\.print\(','\);Serial\.print\(o2\);\n    Serial\.print\(','\);Serial\.print\(digitalRead\(4\)\);/,'outputs report what they are driven with');
  assert.deepEqual(reportIds(mix),['SW1','POT1','TMP1','PZ1','SV1','LED1']);assert.match(code,/RUN\[\]="runx"/);assert.match(code,/now-lastReport>=50/);
  // tone() takes timer 2, so the LED on pin 3 blinks instead of fading.
  assert.equal(deviceTests(mix).find(t=>t.id==='LED1').pwm,false);assert.match(code,/digitalWrite\(3,o2\?HIGH:LOW\)/);
  const solo={...mix,components:mix.components.filter(c=>c.id!=='PZ1')};
  assert.equal(deviceTests(solo).find(t=>t.id==='LED1').pwm,true);assert.match(testSketch(solo,'run-x').code,/analogWrite\(3,o1\)/,'an LED on a PWM pin fades 0 to 255');assert.doesNotMatch(code,/#include/,'no libraries needed');
  assert.deepEqual(parseReport('C|runx|1,512,153,0,180,1',  'run-x',reportIds(mix)),{values:{SW1:1,POT1:512,TMP1:153,PZ1:0,SV1:180,LED1:1}});
  assert.equal(parseReport('C|oth1|1,512,153,0,180,1','run-x',reportIds(mix)),null,'another run');
  assert.equal(parseReport('C|runx|1,512','run-x',reportIds(mix)),null,'a cut line');
});

test('inputs pass only on what the board reads while the user works them',()=>{
  const t=id=>deviceTests(mix).find(x=>x.id===id);
  assert.equal(judgeInput(t('SW1'),[1,1,1],mix).status,'waiting','never pressed');
  assert.equal(judgeInput(t('SW1'),[1,0,1],mix).status,'pass');
  assert.equal(judgeInput(t('POT1'),[400,600,1000],mix).status,'waiting','one end only');
  assert.equal(judgeInput(t('POT1'),[30,500,1010],mix).status,'pass');
  assert.equal(judgeInput(t('TMP1'),Array(20).fill(153),mix).status,'pass','about 25 °C');
  assert.equal(judgeInput(t('TMP1'),Array(20).fill(1023),mix).status,'waiting','pin floating high');
});

// Compiles when the project's arduino-cli and the AVR core are there.
const cli=new URL('../../bin/arduino-cli',import.meta.url).pathname;
test('the sketch compiles for the Uno',{skip:!fs.existsSync(cli)},()=>{
  for(const [name,plan] of [['traffic',traffic],['mix',mix]]){
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cp22-')),sketch=path.join(dir,name);fs.mkdirSync(sketch);fs.writeFileSync(path.join(sketch,name+'.ino'),testSketch(plan,'run-x').code);
    execFileSync(cli,['compile','-b','arduino:avr:uno',sketch],{stdio:'pipe'});
  }
});

// Running the circuit's own program (동작 코드): the program runs as written, and a generated part
// reports what its pins are doing so the 시각화 패널 and the boxes' values run.
test('the 동작 코드 is uploaded with a part that reports its pins',()=>{
  const program='const int LED=3;\nvoid setup(){pinMode(LED,OUTPUT);pinMode(8,OUTPUT);pinMode(9,OUTPUT);pinMode(2,INPUT_PULLUP);}\nvoid loop(){digitalWrite(LED,digitalRead(2)?LOW:HIGH);delay(10);}\n';
  const code=runSketch(program,mix,'run-y');
  assert.match(code,/void cpSetup\(\)/);assert.match(code,/void cpLoop\(\)/);assert.equal(code.match(/void setup\(\)/g).length,1);assert.equal(code.match(/void loop\(\)/g).length,1);
  assert.match(code,/CP_RUN\[\]="runy"/);assert.match(code,/Serial\.peek\(\)=='S'/,'동작 실행 취소 stops the program');
  // One value per device, in the order the app reads them (reportIds).
  const prints=code.slice(code.lastIndexOf('void loop()')).match(/Serial\.print\((?!'|"|F\(|CP_RUN)[^;]*\);/g)||[];
  assert.equal(prints.length,reportIds(mix).length,prints.join(' '));
  assert.match(code,/ISR\(PCINT0_vect\)/,'the servo on D9 is measured');
  assert.doesNotMatch(runSketch('#include <SoftwareSerial.h>\n'+program,mix,'run-y'),/ISR\(/,'not when the program may use the pin change vector itself');
  assert.ok(RGB_RUN_BASE>3,'run values of an RGB LED cannot be taken for the test colours 0 to 3');
});
// An LED dimmed by the program would show values jumping
// between 0 and 255. What the program writes to an LED's pin is kept and reported.
test('what the 동작 코드 writes to an LED pin is kept for the report',()=>{
  const program='void setup(){pinMode(3,OUTPUT);}\nvoid loop(){analogWrite(3,analogRead(A0)/4);delay(10);}\n';
  const code=runSketch(program,mix,'run-y'),lines=code.split('\n');
  // Three lines before the program: its analogWrite and digitalWrite go through cpAw and cpDw.
  assert.deepEqual(lines.slice(0,3),['void cpAw(int p,int v);void cpDw(int p,int v);','#define analogWrite(p,v) cpAw((p),(v))','#define digitalWrite(p,v) cpDw((p),(v))']);
  // (The piezo's three lines follow, then the program.)
  assert.equal(lines[6],'void cpSetup(){pinMode(3,OUTPUT);}');
  // They do the real write (the name in brackets is not the #define) and note the value for the LED's pin.
  assert.match(code,/void cpAw\(int p,int v\)\{\(analogWrite\)\(p,v\);cpNote\(p,v<0\?0:v>255\?255:v\);\}/);
  assert.match(code,/void cpDw\(int p,int v\)\{\(digitalWrite\)\(p,v\?HIGH:LOW\);cpNote\(p,v\?255:0\);\}/);
  assert.match(code,/void cpNote\(int p,int v\)\{if\(p==3\)cpS\[0\]=v;\}/,'only the LED on D3 (not the piezo or the servo)');
  // The noted value comes first; a pin never written that way is read from the hardware as before.
  assert.match(code,/int cpDuty\(uint8_t p\)\{\n  \{int s=cpSeen\(p\);if\(s>=0\)return s;\}\n#if defined\(__AVR_ATmega328P__\)/);
  // A library's own digitalWrite would be broken by the #defines: left as it was.
  const lib=runSketch('#include <Expander.h>\nExpander x;\n'+program.replace('delay(10);','x.digitalWrite(1,HIGH);delay(10);'),mix,'run-y');
  assert.doesNotMatch(lib,/#define (?:analogWrite|digitalWrite)|cpSeen|cpAw/);assert.match(lib,/^#include <Expander\.h>$/m);
});
// The piezo and the servo are told from what the program does, on both boards (the UNO R4 included).
const servoProgram='#include <Servo.h>\nServo arm;\nvoid point(Servo &s,int a){s.write(a);}\nvoid setup(){pinMode(3,OUTPUT);pinMode(8,OUTPUT);arm.attach(9);}\nvoid loop(){int v=analogRead(A0);analogWrite(3,v/4);point(arm,map(v,0,1023,0,180));if(v>512)tone(8,880,100);else noTone(8);delay(10);}\n';
test('the piezo sounds while the 동작 코드 has a tone going',()=>{
  const code=runSketch(servoProgram,mix,'run-y');
  assert.match(code,/^#define tone\(\.\.\.\) cpTn\(__VA_ARGS__\)$/m);assert.match(code,/^#define noTone\(p\) cpNt\(\(p\)\)$/m);
  // A tone with a duration ends by itself; one without goes on until noTone().
  assert.match(code,/void cpTn\(int p,unsigned int f,unsigned long d\)\{\(tone\)\(p,f,d\);int i=cpTnAt\(p\);if\(i>=0\)\{cpTnOn\[i\]=true;cpTnEnd\[i\]=d\?millis\(\)\+d:0;\}\}/);
  assert.match(code,/void cpNt\(int p\)\{\(noTone\)\(p\);int i=cpTnAt\(p\);if\(i>=0\)cpTnOn\[i\]=false;\}/);
  assert.match(code,/int cpTnAt\(int p\)\{if\(p==8\)return 0;return -1;\}/);
  assert.match(code,/int cpTone\(uint8_t p\)\{\n  \{int i=cpTnAt\(p\);if\(i>=0\)return \(cpTnOn\[i\]&&\(!cpTnEnd\[i\]\|\|\(long\)\(millis\(\)-cpTnEnd\[i\]\)<0\)\)\?1:0;\}/);
  // A library's own tone is left alone.
  assert.doesNotMatch(runSketch(servoProgram.replace('noTone(8);','buzzer.tone(8);'),mix,'run-y'),/cpTn/);
});
test('the servo angle is what the 동작 코드 last wrote to its Servo object',()=>{
  const code=runSketch(servoProgram,mix,'run-y'),lines=code.split('\n');
  // Servo.h comes before the program, then the program's Servo objects are ours (a Servo that knows its pin).
  const at=lines.indexOf('#include <Servo.h>');assert.ok(at>=0&&at<lines.indexOf('Servo arm;'));
  assert.match(lines[at+2],/^class cpServo:public Servo\{public:int cpPin;/);assert.equal(lines[at+3],'#define Servo cpServo');
  assert.match(code,/int cpAngleAt\(int p\)\{for\(uint8_t i=0;i<8;i\+\+\)if\(cpSv\[i\]&&cpSv\[i\]->cpPin==p\)return cpSv\[i\]->read\(\);return 0;\}/);
  assert.match(code,/Serial\.print\(cpAngleAt\(9\)\);/);assert.doesNotMatch(code,/ISR\(|cpWide/,'its pulses are not measured as well');
  // Without the Servo library (the pin pulsed by hand) the pulses are measured as before.
  assert.match(runSketch('void setup(){}\nvoid loop(){}\n',mix,'run-y'),/ISR\(PCINT0_vect\)/);
});
const r4Core=path.join(os.homedir(),'Library/Arduino15/packages/arduino/hardware/renesas_uno'),libs=path.join(os.homedir(),'Library/Arduino15/libraries');
test('the 동작 코드 with a piezo and a Servo compiles for the Uno and the Uno R4 WiFi',{skip:!fs.existsSync(cli)||!fs.existsSync(r4Core)||!fs.existsSync(path.join(libs,'Servo'))},()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cp22-')),sketch=path.join(dir,'runservo');fs.mkdirSync(sketch);fs.writeFileSync(path.join(sketch,'runservo.ino'),runSketch(servoProgram,mix,'run-y'));
  for(const board of ['arduino:avr:uno','arduino:renesas_uno:unor4wifi'])execFileSync(cli,['compile','--libraries',libs,'-b',board,sketch],{stdio:'pipe'});
});
test('the 동작 코드 with its report part compiles for the Uno R4 WiFi',{skip:!fs.existsSync(cli)||!fs.existsSync(r4Core)},()=>{
  const program='const int LED=3;\nvoid setup(){pinMode(LED,OUTPUT);pinMode(8,OUTPUT);pinMode(2,INPUT_PULLUP);}\nvoid loop(){analogWrite(LED,map(analogRead(A0),0,1023,0,255));digitalWrite(13,!digitalRead(2));digitalWrite(13,HIGH);delay(10);}\n';
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cp22-')),sketch=path.join(dir,'runr4');fs.mkdirSync(sketch);fs.writeFileSync(path.join(sketch,'runr4.ino'),runSketch(program,mix,'run-y'));
  execFileSync(cli,['compile','-b','arduino:renesas_uno:unor4wifi',sketch],{stdio:'pipe'});
});
test('the 동작 코드 with its report part compiles for the Uno',{skip:!fs.existsSync(cli)},()=>{
  const program='void setup(){pinMode(3,OUTPUT);pinMode(8,OUTPUT);pinMode(9,OUTPUT);pinMode(2,INPUT_PULLUP);}\nvoid loop(){analogWrite(3,analogRead(A0)/4);if(!digitalRead(2))tone(8,440,50);delay(10);}\n';
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cp22-')),sketch=path.join(dir,'runmix');fs.mkdirSync(sketch);fs.writeFileSync(path.join(sketch,'runmix.ino'),runSketch(program,mix,'run-y'));
  execFileSync(cli,['compile','-b','arduino:avr:uno',sketch],{stdio:'pipe'});
});

// RGB 자동 진단: the sketch lights red, off, green, off, blue, off (1,0,2,0,3,0; on 0.7 s, off 1.4 s),
// and each colour is judged on its own channel from the camera's picture.
test('RGB LED: one colour at a time with off between, each judged by its own channel',async()=>{
  const {blinkLevel,judgeBlink,rgbPassed}=await import('../../public/js/domain/led-blink.mjs');
  const plan=generateGeneralPlan(load('./rgb-module.fixture.json')),dt=deviceTests(plan).find(t=>t.kind==='rgb');
  assert.ok(dt,'the fixture has an RGB LED');assert.match(testSketch(plan,'run1').code,/%9;o\d+=\(ph%3==0\)\?ph\/3\+1:0;/);
  // A 12×12 picture: the LED in the middle lit in a colour (or dark), grey around it.
  const N=12,frame=rgb=>{const px=new Uint8ClampedArray(N*N*4);for(let y=0;y<N;y++)for(let x=0;x<N;x++){const i=(y*N+x)*4,mid=x>=4&&x<8&&y>=4&&y<8;const c=mid&&rgb?rgb:[60,60,60];px[i]=c[0];px[i+1]=c[1];px[i+2]=c[2];px[i+3]=255;}return px;};
  const COL=[[250,40,40],[40,250,40],[40,40,250]];
  // delay: how late the camera's picture is (a phone's up to about a second).
  const run=(lightFor,delay=0)=>{const lists=[[],[],[]],drive=at=>{const ph=Math.floor(Math.max(0,at)/700)%9;return ph%3===0?ph/3+1:0;};
    for(let at=0;at<20000;at+=45){const value=drive(at),shown=drive(at-delay),px=frame(shown?lightFor(shown-1):null);
      for(let k=0;k<3;k++)lists[k].push({at,drive:value===k+1?1:value===0?0:null,...blinkLevel(px,N,k)});}
    return rgbPassed(lists.map(l=>judgeBlink(l)));};
  assert.equal(run(k=>COL[k]),true);
  assert.equal(run(k=>COL[k],800),true);
  // Miswired (two colours swapped, or all three in turn): never passes, with or without delay.
  for(const map of [[1,0,2],[2,1,0],[0,2,1],[1,2,0],[2,0,1]])for(const delay of [0,800])assert.equal(run(k=>COL[map[k]],delay),false,`${map} ${delay}`);
  // Dark: never passes.
  assert.equal(run(()=>null),false);
});
