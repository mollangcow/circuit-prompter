// Device test after assembly. The app writes one test sketch from
// the plan (no AI): it reports every input device's pin value over serial and
// drives every output device with its own pattern from the start, reporting
// what it is writing to each. Inputs pass on what the board itself reads once
// the user works them (press, turn, cover); outputs cannot be read back by
// the board, so the user says whether they worked.
import {catalogById} from './catalog.mjs';
import {SIGNAL_ENDPOINT} from './board-endpoints.mjs';

const typeOf=c=>c.type||c.catalogId;
// The board pin name in the plan (D3, A0) as the sketch writes it.
export function pinToken(pin){const m=/^(?:D(\d+)|(A\d+))$/.exec(String(pin));return m?(m[1]||m[2]):null;}
export const fqbnOf=plan=>{const b=plan?.hardware?.board;return {'uno-r3':'arduino:avr:uno','uno-r4-wifi':'arduino:renesas_uno:unor4wifi'}[b]||'arduino:avr:uno';};
// Full scale of analogRead: 10 bits on both UNO boards (the R4 is read at its
// default 10 bits).
export const scaleOf=plan=>1023;
// A TMP36 reading in ℃ (10 mV per degree, 500 mV at 0 ℃, 5 V reference).
export const celsiusOf=(plan,x)=>(x*5000/scaleOf(plan)-500)/10;
// analogWrite pins of the Uno (R3 and R4). tone() takes the R3's timer 2, so
// with a piezo in the circuit pins 3 and 11 are driven on and off instead.
const PWM_PINS=new Set(['3','5','6','9','10','11']);
const INPUT_KINDS={pushbutton:'switch','tilt-switch':'switch',potentiometer:'turn',ldr:'light',phototransistor:'light',tmp36:'temperature'};
const OUTPUT_KINDS={'rgb-led':'rgb','rgb-led-module':'rgb',piezo:'tone',servo:'servo'};
// Reports come every REPORT_MS; the ids of a report's values, in order.
export const REPORT_MS=50;
const tagOf=runId=>String(runId).replace(/\W/g,'').slice(-4);
// LED brightness steps: an LED is driven in steps slow enough to
// photograph, LED_STEP_MS each. Brightness of step digit d (0 to 9) on a PWM
// pin: 0, 3, 12, 28, 50, 78, 113, 154, 201, 255; the steps used are LED_DIGITS.
export const LED_STEP_MS=1500,LED_DIGITS=[0,2,5,9];
export const holdValue=d=>Math.floor(d*d*255/81);
// Quick blinks, so the LED check is fast: before the slow steps each
// LED is turned fully on and off twice, LED_BLINK_MS each (on, off, on, off;
// one LED after the other), which the live view's brightness measurement
// (led-blink.mjs) can judge within about two seconds. The slow steps for the
// photos follow, then all of it again. ledCycleMs: one whole round of n LEDs.
export const LED_BLINK_MS=700;
export const ledCycleMs=n=>n*4*(LED_BLINK_MS+LED_STEP_MS);
export const reportIds=plan=>{const t=deviceTests(plan).filter(x=>x.kind);return [...t.filter(x=>x.role==='input'),...t.filter(x=>x.role==='output')].map(x=>x.id);};
// One entry per input or output device: what to read or drive, on which pins.
export function deviceTests(plan){
  const nets=plan.nets||[],signalOf=label=>c=>{const net=nets.find(n=>n.endpoints.includes(c.id+':'+label));return net?.endpoints.find(e=>SIGNAL_ENDPOINT.test(e))?.split(':')[1];};
  return plan.components.filter(c=>['input','output'].includes(catalogById[typeOf(c)]?.role)).map(c=>{
    const type=typeOf(c),role=catalogById[type].role,pins=c.pins||{};
    const first=()=>Object.values(pins).map(pinToken).find(Boolean)||null;
    if(role==='input'){
      const kind=INPUT_KINDS[type];if(!kind)return {id:c.id,type,role,kind:null};
      const pin=type==='potentiometer'?pinToken(pins.WIPER):type==='tmp36'?pinToken(pins.OUT):first();
      // A switch reads LOW when pressed with the internal pull-up (or no resistor on its line).
      const resistorOnLine=nets.some(n=>Object.keys(pins).some(l=>n.endpoints.includes(c.id+':'+l))&&n.endpoints.some(e=>plan.components.some(r=>typeOf(r)==='resistor'&&e.startsWith(r.id+':'))));
      const pullup=kind==='switch'&&(c.inputMode?c.inputMode==='internal-pullup':!resistorOnLine);
      return {id:c.id,type,role,kind:pin?kind:null,pin,analog:kind!=='switch',pullup};
    }
    if(type.startsWith('led-')){const pin=pinToken(pins.A),hasTone=plan.components.some(x=>typeOf(x)==='piezo');
      return {id:c.id,type,role,kind:pin?'led':null,pin,pwm:!!pin&&PWM_PINS.has(pin)&&!(hasTone&&(pin==='3'||pin==='11'))};}
    const kind=OUTPUT_KINDS[type];if(!kind)return {id:c.id,type,role,kind:null};
    if(kind==='rgb'){const ch=['R','G','B'].map(l=>pinToken(pins[l]||signalOf(l)(c)));return {id:c.id,type,role,kind:ch.every(Boolean)?'rgb':null,pins:ch,anode:c.variant==='anode'};}
    const pin=kind==='servo'?pinToken(pins.SIGNAL||signalOf('SIGNAL')(c)):first();
    return {id:c.id,type,role,kind:pin?kind:null,pin};
  });
}
// The sketch. Serial at 9600: every 50 ms one short line
//   C|<tag>|1,512,128
// (tag: the run id's last 4 characters; values in the order of reportIds:
// inputs, then outputs) with each input's raw reading and what each output
// is being driven with. The line is kept short so 20 a second fit in 9600 baud.
// Outputs run by themselves, with no play button. Patterns: an LED on
// a PWM pin steps through off, 12, 78 and 255, 1.5 s each, otherwise it is off
// 1.5 s and on 1.5 s (0, 1); with several LEDs they take turns (6 s each) and
// the others stay off, so a photo shows one LED's step at a time (before
// those slow steps each LED blinks twice, 0.7 s on and 0.7 s off, one LED
// after another, so the camera's quick check passes within seconds); an RGB LED lights red 0.7 s, off 1.4 s,
// green 0.7 s, off 1.4 s, blue 0.7 s, off 1.4 s (1, 0, 2, 0, 3, 0), so the camera can judge each colour on and off as it does an
// LED; one colour's turn is 2.1 s from the next, more than the camera delay allowed, so a miswired LED cannot pass; the piezo
// sounds 0.3 s every 0.8 s (1 while it sounds); the servo is at 0° and 180°
// in turn each second (the angle). 'S' stops every output; 'R' lets them go
// on again (to resume a diagnosis without another upload). The reports go on
// while stopped, so the app can tell the sketch is still there.
// Finding a misplaced jumper (a wire in the wrong Arduino pin is easy to miss): the UNO pins the
// circuit does not use. The test sketch reads them too (the digital ones with the internal
// pull-up), so an input wired to one of them shows up there; and on 'P<n>.' it drives digital
// pin n high on its own (the circuit's outputs off), 'P.' ends that, to find where an LED
// really is. Ids in the report: 'pin:D3', 'pin:A1' after the devices' ones.
export function sparePins(plan){
  const used=new Set((plan?.nets||[]).flatMap(n=>n.endpoints).filter(e=>/^UNO:/.test(e)).map(e=>e.slice(4)));
  for(const t of deviceTests(plan))for(const p of [t.pin,...(t.pins||[])].filter(Boolean))used.add(/^A\d/.test(String(p))?String(p):'D'+p);
  return {digital:Array.from({length:12},(_,i)=>'D'+(i+2)).filter(p=>!used.has(p)),analog:Array.from({length:6},(_,i)=>'A'+i).filter(p=>!used.has(p))};
}
export const spareIds=plan=>{const s=sparePins(plan);return [...s.digital,...s.analog].map(p=>'pin:'+p);};
export function testSketch(plan,runId){
  const tests=deviceTests(plan).filter(t=>t.kind),inputs=tests.filter(t=>t.role==='input'),outputs=tests.filter(t=>t.role==='output');
  const lines=[`// CircuitPrompter device test for "${String(plan.title||'').replace(/[^\w가-힣 ]/g,'')}" (generated, not the circuit's own program)`,
    `const char RUN[]="${tagOf(runId)}";`,'unsigned long lastReport=0;','bool run=true;',`const int LV[4]={${LED_DIGITS.map(holdValue).join(',')}};`];
  outputs.forEach((t,i)=>lines.push(`int o${i}=0;unsigned long t${i}=0;`));
  // Re-testing single outputs: 'M' then one '1' or '0' per output and '.' turns
  // outputs on or off for this diagnosis; an output turned off stays dark. Every
  // output is on after a reset. The LED rounds keep their timing.
  if(outputs.length)lines.push(`bool en[${outputs.length}]={${outputs.map(()=>'true').join(',')}};int mi=-1;`);
  const offs=outputs.map((t,i)=>{
    if(t.kind==='rgb')return t.pins.map(p=>`digitalWrite(${p},${t.anode?'HIGH':'LOW'});`).join('')+`o${i}=0;`;
    if(t.kind==='tone')return `noTone(${t.pin});digitalWrite(${t.pin},LOW);o${i}=0;`;
    return `digitalWrite(${t.pin},LOW);o${i}=0;`;
  });
  lines.push('void allOff(){'+offs.join('')+'}');
  if(sparePins(plan).digital.length)lines.push('int pn=-1,scan=0;');
  lines.push('void setup(){','  Serial.begin(9600);');
  for(const t of inputs)if(!t.analog)lines.push(`  pinMode(${t.pin},${t.pullup?'INPUT_PULLUP':'INPUT'});`);
  const spare=sparePins(plan);for(const p of spare.digital)lines.push(`  pinMode(${p.slice(1)},INPUT_PULLUP);`);
  for(const t of outputs)for(const p of t.kind==='rgb'?t.pins:[t.pin])lines.push(`  pinMode(${p},OUTPUT);`);
  lines.push('  allOff();','}');
  // Each output's pattern, stepped from loop() without blocking reports.
  const leds=outputs.filter(t=>t.kind==='led');
  const step=outputs.map((t,i)=>{
    if(t.kind==='led'){const k=leds.indexOf(t),blink=leds.length*4*LED_BLINK_MS,
        // c: the place in the round. First the quick blinks (this LED's four slots: on, off, on, off), then the slow steps.
        head=`unsigned long c=now%${ledCycleMs(leds.length)}UL;if(c<${blink}UL){unsigned long ph=c/${LED_BLINK_MS};o${i}=(ph/4==${k}&&ph%2==0)?${t.pwm?'LV[3]':'1'}:0;}else{unsigned long ph=(c-${blink}UL)/${LED_STEP_MS};`;
      return t.pwm?`{${head}o${i}=((ph/4)%${leds.length}==${k})?LV[ph%4]:0;}analogWrite(${t.pin},o${i});}`:`{${head}o${i}=((ph/4)%${leds.length}==${k}&&ph%2)?1:0;}digitalWrite(${t.pin},o${i}?HIGH:LOW);}`;}
    if(t.kind==='rgb'){const on=t.anode?'LOW':'HIGH',off=t.anode?'HIGH':'LOW';return `{unsigned long ph=(now/${LED_BLINK_MS})%9;o${i}=(ph%3==0)?ph/3+1:0;${t.pins.map((p,k)=>`digitalWrite(${p},o${i}==${k+1}?${on}:${off});`).join('')}}`;}
    if(t.kind==='tone')return `{if(now-t${i}>=800){t${i}=now;tone(${t.pin},880,300);}o${i}=(t${i}>0&&now-t${i}<300)?1:0;}`;
    // Servo: one pulse every 20 ms.
    return `{o${i}=((now/1000)%2)?180:0;if(now-t${i}>=20){t${i}=now;digitalWrite(${t.pin},HIGH);delayMicroseconds(o${i}?2400:544);digitalWrite(${t.pin},LOW);}}`;
  });
  lines.push('void loop(){','  unsigned long now=millis();',
    '  while(Serial.available()){int c=Serial.read();',
    ...(outputs.length?[`    if(mi>=0){if(c=='.')mi=-1;else if(mi<${outputs.length})en[mi++]=(c=='1');continue;}`,`    if(c=='M'){mi=0;continue;}`]:[]),
    ...(spare.digital.length?['    if(pn>=0){if(c==\'.\'){if(scan>0){digitalWrite(scan,LOW);pinMode(scan,INPUT_PULLUP);}scan=pn;pn=-1;if(scan>0){run=false;allOff();pinMode(scan,OUTPUT);digitalWrite(scan,HIGH);}else run=true;}else if(c>=\'0\'&&c<=\'9\')pn=pn*10+(c-\'0\');continue;}','    if(c==\'P\'){pn=0;continue;}']:[]),
    `    if(c=='S'){run=false;allOff();}else if(c=='R'){run=true;}}`,
    ...(step.length?['  if(run){',...step.map((s,i)=>`    if(en[${i}])${s}else{${offs[i]}}`),'  }']:[]),
    `  if(now-lastReport>=${REPORT_MS}){lastReport=now;`,
    '    Serial.print("C|");Serial.print(RUN);Serial.print("|");');
  [...inputs.map(t=>t.analog?`analogRead(${t.pin})`:`digitalRead(${t.pin})`),...outputs.map((t,i)=>`o${i}`),...spare.digital.map(p=>`digitalRead(${p.slice(1)})`),...spare.analog.map(p=>`analogRead(${p})`)].forEach((v,k)=>lines.push(`    ${k?"Serial.print(',');":''}Serial.print(${v});`));
  lines.push('    Serial.println();','  }','}');
  return {code:lines.join('\n'),outputs:outputs.map(t=>t.id)};
}
// The 'M' line that leaves only the given outputs on (in the sketch's output order).
export const outputMask=(outputs,on)=>'M'+outputs.map(id=>on.includes(id)?'1':'0').join('')+'.';
// Value reports while the circuit's own program runs, so the graphs and the
// live view keep working. The circuit's own program is uploaded with a small part added
// after it: its setup() and loop() are renamed and called from new ones that
// also send the test sketch's report line (C|<tag>|…, the same ids in the same
// order) every 50 ms, read from the pins themselves, so the program's code
// is not touched. An input is read as the test sketch reads it. An output is
// what its pin is doing: an LED its level (its PWM value on the Uno R3's
// analogWrite pins), an RGB LED 10 + the channels that are on (1 red, 2
// green, 4 blue), the piezo 1 while tone() sounds, the servo its angle from
// the width of its pulses (Uno R3 only, measured with a pin change
// interrupt; left at 0 when the program uses those interrupts itself).
// 'S' stops the program and turns the outputs off (cancelling the run).
// LED levels: outside the Uno R3 a pin's PWM value cannot be read back from the
// timers, and the pin's level at the moment of a report is only high or low, so
// a dimmed LED would read as jumping between 0 and 255.
// So what the program last wrote to an LED's or RGB LED's pin is kept: its
// analogWrite and digitalWrite calls go through cpAw and cpDw (three lines
// before the program: two declarations and the two #defines; the functions
// themselves come after it), which do the write and note the value. A pin the
// program never wrote that way is read from the hardware. Left out
// when the program calls a library's own analogWrite / digitalWrite
// (x.digitalWrite(...)), which the #defines would break.
// The piezo and the servo are told the same way, from what the program does,
// on both boards (the UNO R4 included).
// - Piezo: outside the Uno R3 the pin's level flips with the tone itself, so it
//   cannot tell whether tone() sounds. The program's tone() and noTone() go through
//   cpTn and cpNt, which note that the pin sounds and until when (a tone with
//   a duration ends by itself). Left out when the program calls a library's
//   own tone (x.tone(...)).
// - Servo: its pulses can only be measured on the Uno R3 (0 elsewhere). When
//   the program uses the Servo library (#include <Servo.h>), its Servo objects
//   are made of a class of ours that is a Servo and remembers its pin
//   (#define Servo cpServo, after Servo.h is included before the program), and
//   the angle reported is that object's own read(): what was last written to
//   it. A program that pulses the pin by hand is measured from its pulses
//   (Uno R3 only).
export const RGB_RUN_BASE=10;
// RGB brightness: while the circuit's program runs an RGB LED reports each colour's brightness
// (0 to 255, as the code wrote it): RGB_LEVEL_BASE + red + green·256 + blue·65536.
// Older runs reported only on or off (RGB_RUN_BASE + 1, 2, 4); the diagnosis reports the colour lit (1 to 3).
export const RGB_LEVEL_BASE=1000;
export function rgbLevels(v){
  if(!Number.isFinite(v))return [0,0,0];
  if(v>=RGB_LEVEL_BASE){const x=Math.round(v-RGB_LEVEL_BASE);return [x&255,(x>>8)&255,(x>>16)&255];}
  if(v>=RGB_RUN_BASE)return [0,1,2].map(k=>(v-RGB_RUN_BASE)&1<<k?255:0);
  return [0,1,2].map(k=>v===k+1?255:0);
}
// Range tuning: the circuit's code keeps each 조도센서's range in two numbers,
// CP_<id>_LO and CP_<id>_HI (the sensor readings its behaviour takes as the low and high
// end), so the monitoring panel can move them while the code runs. The ones a code has,
// in order: [{id, lo, hi, lowVar, highVar}].
export const tuneVar=(id,end)=>`CP_${String(id).replace(/\W/g,'_')}_${end}`;
export function tunables(code,plan){
  const src=String(code||'');
  // (가변저항 too, so where its turn begins and ends can matter.)
  return deviceTests(plan||{components:[],nets:[]}).filter(t=>t.role==='input'&&['light','turn'].includes(t.kind)).map(t=>{
    const read=end=>{const m=new RegExp(`\\b(?:const\\s+)?(?:int|long|unsigned\\s+int|uint16_t)\\s+${tuneVar(t.id,end)}\\s*=\\s*(\\d+)\\s*;`).exec(src);return m?+m[1]:null;};
    const lo=read('LO'),hi=read('HI');return lo===null||hi===null?null:{id:t.id,lo,hi,lowVar:tuneVar(t.id,'LO'),highVar:tuneVar(t.id,'HI')};}).filter(Boolean);
}
/** The code with a 조도센서's range set to lo and hi (what the panel's slider left). */
export function setTune(code,id,lo,hi){
  let out=String(code||'');for(const [end,v] of [['LO',lo],['HI',hi]])out=out.replace(new RegExp(`(\\b(?:const\\s+)?(?:int|long|unsigned\\s+int|uint16_t)\\s+${tuneVar(id,end)}\\s*=\\s*)\\d+(\\s*;)`),(m,a,b)=>a+Math.round(v)+b);
  return out;
}
export function runSketch(code,plan,runId){
  const tests=deviceTests(plan).filter(t=>t.kind),inputs=tests.filter(t=>t.role==='input'),outputs=tests.filter(t=>t.role==='output');
  const src=String(code),ownCall=names=>new RegExp('(?:\\.|->|::)\\s*(?:'+names+')\\s*\\(').test(src);   // a library's own function of that name
  const noted=[...new Set(outputs.flatMap(t=>t.kind==='led'?[t.pin]:t.kind==='rgb'?t.pins:[]))];
  const wraps=noted.length>0&&!ownCall('analogWrite|digitalWrite');
  const tonePins=[...new Set(outputs.filter(t=>t.kind==='tone').map(t=>t.pin))],wrapsTone=tonePins.length>0&&!ownCall('tone|noTone');
  const servoOut=outputs.filter(t=>t.kind==='servo'),wrapsServo=servoOut.length>0&&/#\s*include\s*<Servo\.h>/.test(src);
  const head=(wraps?'void cpAw(int p,int v);void cpDw(int p,int v);\n#define analogWrite(p,v) cpAw((p),(v))\n#define digitalWrite(p,v) cpDw((p),(v))\n':'')
    +(wrapsTone?'void cpTn(int p,unsigned int f);void cpTn(int p,unsigned int f,unsigned long d);void cpNt(int p);\n#define tone(...) cpTn(__VA_ARGS__)\n#define noTone(p) cpNt((p))\n':'')
    +(wrapsServo?'#include <Servo.h>\nclass cpServo;void cpSvAdd(cpServo*s);void cpSvDel(cpServo*s);\nclass cpServo:public Servo{public:int cpPin;cpServo():cpPin(-1){cpSvAdd(this);}~cpServo(){cpSvDel(this);}uint8_t attach(int p){cpPin=p;return Servo::attach(p);}uint8_t attach(int p,int a,int b){cpPin=p;return Servo::attach(p,a,b);}};\n#define Servo cpServo\n':'');
  // Range tuning: the range numbers may change while it runs, so they are not const.
  const tunes=tunables(src,plan);let tuned=src;for(const t of tunes)for(const v of [t.lowVar,t.highVar])tuned=tuned.replace(new RegExp(`\\bconst\\s+((?:int|long|unsigned\\s+int|uint16_t)\\s+${v}\\b)`),'$1');
  const body=head+tuned.replace(/\bvoid\s+setup\s*\(/g,'void cpSetup(').replace(/\bvoid\s+loop\s*\(/g,'void cpLoop(');
  // The pulses are measured (Uno R3) only when the angle is not told by the program's Servo objects.
  const servos=wrapsServo||/SoftwareSerial|PCINT|PinChange/i.test(src)?[]:servoOut;
  // The pin change vector of an Uno pin: D0 to D7 are PCINT2, D8 to D13 PCINT0, A0 to A5 PCINT1.
  const vectorOf=pin=>/^A/.test(pin)?1:+pin<=7?2:0;
  const lines=[body,'','// ---- CircuitPrompter: reports what the pins are doing to the app (generated, not part of the program)',
    `const char CP_RUN[]="${tagOf(runId)}";`,'unsigned long cpLast=0;bool cpOn=true;',
    'int cpLevel(uint8_t p){','#if defined(__AVR__)','  return (*portInputRegister(digitalPinToPort(p))&digitalPinToBitMask(p))?1:0;','#else','  return digitalRead(p)?1:0;','#endif','}',
    // (analogWrite)(…): the name in brackets is the core's own function, not the #define.
    ...(wraps?[`int cpS[${noted.length}]={${noted.map(()=>-1).join(',')}};`,
      'void cpNote(int p,int v){'+noted.map((pin,k)=>`if(p==${pin})cpS[${k}]=v;`).join('')+'}',
      'int cpSeen(int p){'+noted.map((pin,k)=>`if(p==${pin})return cpS[${k}];`).join('')+'return -1;}',
      'void cpAw(int p,int v){(analogWrite)(p,v);cpNote(p,v<0?0:v>255?255:v);}',
      'void cpDw(int p,int v){(digitalWrite)(p,v?HIGH:LOW);cpNote(p,v?255:0);}']:[]),
    'int cpDuty(uint8_t p){',...(wraps?['  {int s=cpSeen(p);if(s>=0)return s;}']:[]),'#if defined(__AVR_ATmega328P__)','  switch(digitalPinToTimer(p)){',
    ...[['0A','0A'],['0B','0A'],['1A','1A'],['1B','1A'],['2A','2A'],['2B','2A']].map(([ch,reg])=>`    case TIMER${ch}:if(TCCR${reg}&_BV(COM${ch}1))return OCR${ch};break;`),
    '  }','#endif','  return cpLevel(p)?255:0;','}',
    ...(wrapsTone?[`bool cpTnOn[${tonePins.length}];unsigned long cpTnEnd[${tonePins.length}];`,
      'int cpTnAt(int p){'+tonePins.map((pin,k)=>`if(p==${pin})return ${k};`).join('')+'return -1;}',
      'void cpTn(int p,unsigned int f,unsigned long d){(tone)(p,f,d);int i=cpTnAt(p);if(i>=0){cpTnOn[i]=true;cpTnEnd[i]=d?millis()+d:0;}}',
      'void cpTn(int p,unsigned int f){cpTn(p,f,0UL);}',
      'void cpNt(int p){(noTone)(p);int i=cpTnAt(p);if(i>=0)cpTnOn[i]=false;}']:[]),
    'int cpTone(uint8_t p){',...(wrapsTone?['  {int i=cpTnAt(p);if(i>=0)return (cpTnOn[i]&&(!cpTnEnd[i]||(long)(millis()-cpTnEnd[i])<0))?1:0;}']:[]),'#if defined(__AVR_ATmega328P__)','  return (TIMSK2&_BV(OCIE2A))?1:0;','#else','  return cpLevel(p);','#endif','}',
    // The program's Servo objects (made before setup(); the list is zeroed before any of them is).
    ...(wrapsServo?['cpServo* cpSv[8];',
      'void cpSvAdd(cpServo*s){for(uint8_t i=0;i<8;i++)if(!cpSv[i]){cpSv[i]=s;return;}}',
      'void cpSvDel(cpServo*s){for(uint8_t i=0;i<8;i++)if(cpSv[i]==s)cpSv[i]=0;}',
      'int cpAngleAt(int p){for(uint8_t i=0;i<8;i++)if(cpSv[i]&&cpSv[i]->cpPin==p)return cpSv[i]->read();return 0;}']:[])];
  if(servos.length){
    lines.push('#if defined(__AVR_ATmega328P__)');
    servos.forEach((t,k)=>lines.push(`volatile unsigned long cpRise${k}=0;volatile unsigned int cpWide${k}=0;volatile uint8_t cpWas${k}=0;`));
    for(const v of [0,1,2]){const own=servos.map((t,k)=>[t,k]).filter(([t])=>vectorOf(t.pin)===v);if(!own.length)continue;
      lines.push(`ISR(PCINT${v}_vect){unsigned long now=micros();`,...own.map(([t,k])=>`  {uint8_t l=cpLevel(${t.pin});if(l!=cpWas${k}){cpWas${k}=l;if(l)cpRise${k}=now;else cpWide${k}=(unsigned int)(now-cpRise${k});}}`),'}');}
    lines.push('#endif');
    servos.forEach((t,k)=>lines.push(`int cpAngle${k}(){`,'#if defined(__AVR_ATmega328P__)',`  noInterrupts();unsigned int w=cpWide${k};interrupts();`,'  if(w<400||w>2700)return 0;','  return constrain(map(w,544,2400,0,180),0,180);','#else','  return 0;','#endif','}'));
  }
  const on=t=>p=>t.anode?`cpDuty(${p})<255`:`cpDuty(${p})>0`;
  const value=t=>{
    if(t.role==='input')return t.analog?`analogRead(${t.pin})`:`cpLevel(${t.pin})`;
    if(t.kind==='led')return t.pwm?`cpDuty(${t.pin})`:`(cpDuty(${t.pin})>0?1:0)`;
    if(t.kind==='rgb')return `(${RGB_LEVEL_BASE}L${t.pins.map((p,k)=>`+(long)(${t.anode?`255-cpDuty(${p})`:`cpDuty(${p})`})*${256**k}L`).join('')})`;
    if(t.kind==='tone')return `cpTone(${t.pin})`;
    if(wrapsServo)return `cpAngleAt(${t.pin})`;
    const k=servos.indexOf(t);return k<0?'0':`cpAngle${k}()`;
  };
  const offs=outputs.map(t=>t.kind==='rgb'?t.pins.map(p=>`digitalWrite(${p},${t.anode?'HIGH':'LOW'});`).join(''):t.kind==='tone'?`noTone(${t.pin});digitalWrite(${t.pin},LOW);`:t.kind==='servo'?'':`digitalWrite(${t.pin},LOW);`);
  // Range tuning: 'T<k>,<lo>,<hi>.' sets the k-th 조도센서's range (tunables order).
  if(tunes.length)lines.push('char cpT[24];uint8_t cpTn=0;',
    'void cpTuneSet(){int k=atoi(cpT+1);char*a=strchr(cpT,\',\');if(!a)return;char*b=strchr(a+1,\',\');if(!b)return;int lo=atoi(a+1),hi=atoi(b+1);'+tunes.map((t,k)=>`if(k==${k}){${t.lowVar}=lo;${t.highVar}=hi;}`).join('')+'}',
    "void cpTune(){while(Serial.available()){char c=Serial.peek();if(!cpTn&&(c=='\\n'||c=='\\r')){Serial.read();continue;}if(!cpTn&&c!='T')return;Serial.read();if(c=='.'){cpT[cpTn]=0;cpTuneSet();cpTn=0;return;}if(cpTn<23)cpT[cpTn++]=c;}}");
  lines.push('void cpOff(){'+offs.join('')+'}','void setup(){','  cpSetup();','  Serial.begin(9600);');
  if(servos.length)lines.push('#if defined(__AVR_ATmega328P__)',...servos.map(t=>`  *digitalPinToPCICR(${t.pin})|=_BV(digitalPinToPCICRbit(${t.pin}));*digitalPinToPCMSK(${t.pin})|=_BV(digitalPinToPCMSKbit(${t.pin}));`),'#endif');
  lines.push('}','void loop(){',"  while(Serial.available()&&(Serial.peek()=='\\n'||Serial.peek()=='\\r'))Serial.read();","  if(Serial.available()&&Serial.peek()=='S'){Serial.read();cpOn=false;cpOff();}",...(tunes.length?['  cpTune();']:[]),'  if(cpOn)cpLoop();','  unsigned long cpNow=millis();',
    `  if(cpNow-cpLast>=${REPORT_MS}){cpLast=cpNow;`,'    Serial.print("C|");Serial.print(CP_RUN);Serial.print("|");');
  [...inputs,...outputs].map(value).forEach((v,k)=>lines.push(`    ${k?"Serial.print(',');":''}Serial.print(${v});`));
  lines.push('    Serial.println();','  }','}');
  return lines.join('\n');
}
// One report line as {values:{id:value}}, or null (another run's line, or
// not as many values as the plan has devices).
export function parseReport(line,runId,ids){
  const m=/^C\|(\w+)\|([\d,]*)\s*$/.exec(String(line));if(!m||m[1]!==tagOf(runId))return null;
  const v=m[2]?m[2].split(',').map(Number):[];if(v.length!==ids.length||v.some(x=>!Number.isFinite(x)))return null;
  return {values:Object.fromEntries(ids.map((id,k)=>[id,v[k]]))};
}
// Whether an input device's readings since its test began show it working,
// from the readings alone: a switch must be seen both open and closed, a
// potentiometer turned to both ends, a light sensor covered and uncovered,
// a TMP36 at a room temperature for a full second.
export function judgeInput(test,values,plan){
  const v=values.filter(Number.isFinite);if(!v.length)return {status:'waiting'};
  const scale=scaleOf(plan),min=Math.min(...v),max=Math.max(...v),last=v.at(-1);
  if(test.kind==='switch')return {status:v.includes(0)&&v.includes(1)?'pass':'waiting',value:last};
  if(test.kind==='turn')return {status:min<=scale*.08&&max>=scale*.92?'pass':'waiting',value:last,min,max};
  // 조도센서: covered and uncovered by hand indoors, the reading moves only a
  // part of the range wherever the room's light puts it; about 100 (10 %) either way is enough.
  if(test.kind==='light')return {status:max-min>=scale*.1?'pass':'waiting',value:last,min,max};
  if(test.kind==='temperature'){const celsius=x=>celsiusOf(plan,x),tail=v.slice(-1000/REPORT_MS).map(celsius);
    return {status:tail.length>=1000/REPORT_MS&&tail.every(t=>t>=5&&t<=45)?'pass':'waiting',value:last,celsius:Math.round(celsius(last)*10)/10};}
  return {status:'waiting'};
}
