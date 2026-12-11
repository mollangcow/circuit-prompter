// Camera judgement of LEDs: while 동작 진단 runs and the camera
// is live, the test sketch drives each LED through a few brightness steps
// (device-test.mjs, slow enough to photograph), the app takes one frame at each, and asks the vision model which frames show
// the LED lit and how bright. The app knows what it drove, so the model only
// says what it sees; the frames are sent in a mixed order and the model is
// not told which is which.
import {holdValue,LED_DIGITS} from './device-test.mjs';

// Brightness steps as step digits (0 to 9): off and full for an on/off LED;
// off, two dim steps and full for one on a PWM pin.
export const ledSteps=test=>test.pwm?LED_DIGITS:[0,9];
// What the sketch reports for the LED at a step.
export const stepReport=(test,digit)=>test.pwm?holdValue(digit):digit>0?1:0;
const COLORS={red:'red',yellow:'yellow',green:'green',blue:'blue',white:'white',orange:'orange'};
export const ledColor=type=>COLORS[String(type).replace(/^led-/,'')]||'';
// A mixed order of 0..n-1 (Fisher–Yates), with rnd for tests.
export function mixed(n,rnd=Math.random){const a=[...Array(n).keys()];for(let i=n-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}

export const ledVisionSchema=n=>({type:'object',properties:{found:{type:'boolean'},photos:{type:'array',minItems:n,maxItems:n,items:{type:'object',properties:{photo:{type:'integer',minimum:1,maximum:n},lit:{type:'boolean'},brightness:{type:'integer',minimum:0,maximum:3}},required:['photo','lit','brightness']}}},required:['found','photos']});
export function ledVisionPrompt(type,n){const color=ledColor(type);
  return `You are given ${n} photos of the same Arduino breadboard circuit, taken a moment apart, numbered 1 to ${n} in the order given. Between the photos only one thing may change: a ${color?color+' ':''}LED plugged into the breadboard is driven off, dim or bright. Other parts on the breadboard (a buzzer, a servo, an RGB LED) may be working; they are not the LED in question.
Ignore the small LEDs soldered on the Arduino board itself (power, L, TX, RX); they are not the LED in question. The camera may be hand-held, so the framing can shift a little between photos. The photos may be close-up crops of the area around that LED.
For every photo answer: lit = whether the ${color?color+' ':''}LED on the breadboard is emitting light; brightness = 0 when it is off, otherwise 1 (dimmest), 2 or 3 (brightest) compared with the other photos (glow, halo and light spilled on the board count). Judge only from what is visible; do not guess a pattern.
found = false when no ${color?color+' ':''}LED on the breadboard can be seen in the photos.`;}

// Output watching: the LEDs of a running diagnosis that the camera has not
// judged yet (no result, and not left as 확인 필요 after its last try). null:
// the diagnosis drives no LED, so the camera has nothing to observe. While any
// is left their boxes show a loading mark and the phone asks to keep the circuit
// in view; once none is left the phone hands over to the computer.
export function pendingLeds(tests,outputs=[],results={},unsure={}){
  const leds=tests.filter(t=>(t.kind==='led'||t.kind==='rgb')&&outputs.includes(t.id));   // RGB LEDs too
  return leds.length?leds.filter(t=>!results?.[t.id]&&!unsure?.[t.id]).map(t=>t.id):null;
}
export const ledPhaseOf=pending=>!pending?'':pending.length?'observe':'done';

// 'pass' | 'fail' | 'unclear', from the model's answer and the steps of the
// photos in the order they were sent. pass: off frames unlit, driven frames
// lit and, with dim steps, the full one brighter than the dimmest. A dim step
// may look off (the dimmest steps hardly show on a camera), as long as
// no dimmer step looks lit than one that looks off. fail: the LED is seen
// and is lit in no frame. Anything else is left to the user.
export function judgeLedVision(raw,digits){
  if(!raw||raw.found===false||!Array.isArray(raw.photos))return 'unclear';
  const by=new Map(raw.photos.map(p=>[+p.photo,p])),rows=digits.map((d,i)=>({d,p:by.get(i+1)}));
  if(rows.some(r=>!r.p))return 'unclear';
  const lit=r=>r.p.lit===true&&+r.p.brightness>0,on=rows.filter(r=>r.d>0),off=rows.filter(r=>r.d===0);
  if(!on.length||!off.length)return 'unclear';
  if(rows.every(r=>!lit(r)))return 'fail';
  if(off.some(lit))return 'unclear';
  const up=[...on].sort((a,b)=>a.d-b.d),high=up.at(-1),seen=up.filter(lit);
  if(!lit(high)||up.slice(up.indexOf(seen[0])).some(r=>!lit(r)))return 'unclear';
  if(seen.length>1&&!(+high.p.brightness>+seen[0].p.brightness))return 'unclear';
  return 'pass';
}
