// Input/output watch: while the diagnosis sketch or the circuit's own program
// runs, the board's reports are watched for values the circuit should not give,
// and a toast that stays until it is closed asks whether something went wrong
// (문제가 생겼나요?). 예 has the AI explain in the chat. Each finding is asked
// once per run.
// - flicker: a switch's reading changes by itself many times a second (a
//   signal wire off its pin or hole, so the pin floats).
// - silent: the board stopped reporting (USB pulled, the board reset).
// - still (the program only): an input was worked several times while no
//   output changed at all, though the program reads that input.
// - jumpy: an analog reading (가변저항, 조도 센서, a dimmed LED
//   while the program runs) swings up and down far more often than a hand can
//   turn it, or spikes and comes back within a report or two (a loose leg or
//   wire). An LED is only flagged when the program reads an input and no
//   input is jumpy itself, so the cause is named where it is.
// - drop: an analog input jumps in one report from the middle of
//   its range to an end and stays there (the part or its wire pulled out).
import {deviceTests,REPORT_MS,rgbLevels} from './device-test.mjs';

export const WATCH_ASK='문제가 생겼나요?';
const josa=(w,pair)=>{const c=String(w).at(-1)?.charCodeAt(0)??0;const batchim=c>=0xAC00&&c<=0xD7A3?(c-0xAC00)%28!==0:/[0136789LMNR]$/i.test(String(w));return w+(batchim?pair[0]:pair[1]);};
export const watchText=(f,name)=>{
  if(f.kind==='flicker')return `${name(f.id)} 값이 저절로 바뀌고 있습니다. ${WATCH_ASK}`;
  if(f.kind==='silent')return `보드에서 값이 들어오지 않습니다. ${WATCH_ASK}`;
  // The finding's toast line.
  if(f.kind==='jumpy')return `${name(f.id)} 값이 불안정하게 바뀌고 있습니다. ${WATCH_ASK}`;
  if(f.kind==='drop')return `${name(f.id)} 값이 갑자기 끊겼습니다. ${WATCH_ASK}`;
  // A jumper in the wrong pin (pin-mixup.mjs).
  if(f.kind==='pin')return `${josa(name(f.id),['이','가'])} ${josa(f.expected,['이','가'])} 아니라 ${f.found}에 꽂혀 있는 것 같습니다. 옮길 방법을 안내할까요?`;
  if(f.kind==='intent')return `${josa(name(f.id),['이','가'])} 계획과 다르게 작동하고 있습니다. ${WATCH_ASK}`;
  return `${josa(name(f.id),['을','를'])} 바꿔도 ${josa(name(f.out),['이','가'])} 그대로입니다. ${WATCH_ASK}`;
};

const FLICKER_WINDOW=2000/REPORT_MS,FLICKER_CHANGES=8,SILENT_MS=3500,STILL_WINDOW=10000/REPORT_MS,STILL_WORKED=4;
const changes=list=>{let n=0;for(let i=1;i<list.length;i++)if(list[i]!==list[i-1])n++;return n;};
// jumpy: in the last 2 s, a reading that reverses between neighbouring reports, by at least
// 8 % of the range each way, 6 times or more (a loose leg or wire flickers report to report),
// or 2 spikes (a step of 30 % that is back within 10 % at the very next report). A hand moved
// over a 조도센서 or a knob turned back and forth changes the reading over several reports
// in a row, so it is not jumpy however fast it goes (a finger tapping on the 조도센서 is
// not 불안정).
const JUMPY_WINDOW=2000/REPORT_MS,JUMPY_STEP=.08,ZIGZAGS=6,SPIKE_STEP=.3,SPIKE_BACK=.1,SPIKES=2;
export function jumpy(list,scale){
  const v=list.filter(Number.isFinite).slice(-JUMPY_WINDOW);if(v.length<JUMPY_WINDOW*.8||!(scale>0))return false;
  let zigzags=0,spikes=0;
  for(let i=1;i<v.length;i++){const d=v[i]-v[i-1],e=i>1?v[i-1]-v[i-2]:0,big=x=>Math.abs(x)>=scale*JUMPY_STEP;
    if(big(d)&&big(e)&&Math.sign(d)!==Math.sign(e))zigzags++;
    if(Math.abs(d)>=scale*SPIKE_STEP&&Number.isFinite(v[i+1])&&Math.abs(v[i+1]-v[i-1])<=scale*SPIKE_BACK)spikes++;}
  return zigzags>=ZIGZAGS||spikes>=SPIKES;
}
// drop: the last 1 s within 1 % of an end, reached in one report from
// between 15 % and 85 % of the range.
const DROP_HOLD=1000/REPORT_MS,DROP_END=.01,DROP_FROM=[.15,.85];
export function dropped(list,scale){
  const v=list.filter(Number.isFinite);if(v.length<DROP_HOLD+1||!(scale>0))return false;
  const last=v.at(-1),end=last<=scale*DROP_END?0:last>=scale*(1-DROP_END)?scale:null;if(end===null)return false;
  let i=v.length-1;while(i>=0&&Math.abs(v[i]-end)<=scale*DROP_END)i--;
  if(i<0||v.length-1-i<DROP_HOLD)return false;
  return v[i]>=scale*DROP_FROM[0]&&v[i]<=scale*DROP_FROM[1];
}
const ANALOG=new Set(['turn','light']);
// Whether the program reads an input's pin (digitalRead(2), analogRead(A0), or through a named constant).
export function readsPin(code,pin){
  const src=String(code||'');if(!src||!pin)return false;
  const names=[pin,...[...src.matchAll(new RegExp(`(?:const\\s+)?(?:int|byte|uint8_t|#define)\\s+(\\w+)\\s*=?\\s*${pin}\\b`,'g'))].map(m=>m[1])];
  return names.some(n=>new RegExp(`(?:digitalRead|analogRead)\\s*\\(\\s*${n}\\s*\\)`).test(src));
}

// values: {id: [reading, …]} (oldest first, one every REPORT_MS); lastAt: when
// the last report came (0: none yet); mode 'test' (the diagnosis) or 'run' (the program).
export function watchFindings({plan,values={},lastAt=0,now=Date.now(),mode='test',code='',scale=1023}){
  const out=[],tests=deviceTests(plan).filter(t=>t.kind),inputs=tests.filter(t=>t.role==='input'),outputs=tests.filter(t=>t.role==='output');
  if(lastAt&&now-lastAt>SILENT_MS)out.push({kind:'silent',id:''});
  for(const t of inputs.filter(t=>t.kind==='switch')){const v=(values[t.id]||[]).slice(-FLICKER_WINDOW);if(v.length>=FLICKER_WINDOW*.8&&changes(v)>=FLICKER_CHANGES)out.push({kind:'flicker',id:t.id});}
  let inputJumpy=false;
  for(const t of inputs.filter(t=>ANALOG.has(t.kind))){const v=values[t.id]||[];
    // (값이 끊김 only for a knob: a hand over a 조도센서 can take it to an end at once.)
    if(t.kind==='turn'&&dropped(v,scale))out.push({kind:'drop',id:t.id});else if(jumpy(v,scale)){out.push({kind:'jumpy',id:t.id});inputJumpy=true;}}
  if(mode==='run'&&!inputJumpy&&inputs.some(t=>readsPin(code,t.pin)))
    for(const o of outputs.filter(o=>o.kind==='led'&&o.pwm))if(jumpy(values[o.id]||[],255))out.push({kind:'jumpy',id:o.id});
  if(mode==='run'&&outputs.length){
    const idle=outputs.every(o=>{const v=(values[o.id]||[]).slice(-STILL_WINDOW);return v.length>=STILL_WINDOW*.8&&changes(v)===0;});
    if(idle)for(const t of inputs){if(!readsPin(code,t.pin))continue;const v=(values[t.id]||[]).slice(-STILL_WINDOW);if(v.length<STILL_WINDOW*.8)continue;
      const worked=t.kind==='switch'?changes(v)>=STILL_WORKED&&changes(v)<FLICKER_CHANGES*2:Math.max(...v)-Math.min(...v)>=scale*.5;
      if(worked){out.push({kind:'still',id:t.id,out:outputs[0].id});break;}}
  }
  return out;
}
export const findingKey=f=>f.kind+':'+(f.id||'');

export function watchPrompt({finding,report,code}){
  const what=finding.kind==='flicker'?'a switch input whose reading changed by itself many times a second'
    :finding.kind==='jumpy'?'an analog reading that swung up and down or spiked far faster than a hand can turn a part (often a loose leg, wire or contact)'
    :finding.kind==='pin'?`that the device's signal jumper seems to be in Arduino pin ${finding.found} instead of the planned ${finding.expected} (seen from the readings or the camera); tell the user to move that jumper from ${finding.found} to ${finding.expected}`
    :finding.kind==='intent'?`readings that do not match the planned behaviour (the AI that compared them saw: ${finding.observed||''}; the plan expects: ${finding.expected||''})`
    :finding.kind==='drop'?'an analog input that jumped in one report from mid-range to an end of its range and stayed there (often a part or wire pulled out)'
    :finding.kind==='silent'?'the board stopped sending its readings'
    :'an input was worked several times while no output changed, although the program reads that input';
  return `A beginner runs ${report.mode==='run'?'their own Arduino program (with a small reporting part the app adds)':'the app\'s device check (동작 진단)'} on a real Arduino circuit. The app watches the board's readings and saw ${what}${finding.id?` (device "${finding.name}")`:''}; the user said yes when asked whether something went wrong.
Data (JSON): ${JSON.stringify(report)}
${code?`The program:\n${String(code).slice(0,4000)}\n`:''}Say, only from this data, the most likely cause and what the user should check first. Answer in plain text (no JSON): Korean, 합니다체 (~합니다, ~입니다); never -시- honorifics. First one short sentence with the likely cause and, in plain words, why; never quote readings. Then 1 to 3 numbered steps (1. 2. 3.), each short and concrete, naming board pins and breadboard holes from the data when useful. Name legs by what they connect to: 전원 (5V), 신호 (D2), GND, or the breadboard hole; never by position (왼쪽, 가운데) or datasheet labels (VCC, WIPER, OUT). Standard part names (택트 스위치, LED, 가변저항, 저항, 점퍼선, 브레드보드). No code, no markdown headings. Keep it very short: 4 sentences at most in all.`;
}

// ---- Intent check: while the circuit's own program runs, the AI
// compares the last few seconds of readings with the behaviour the user
// planned (plan.intent.description) and the program, every INTENT_EVERY_MS,
// skipping a window that looks the same as the one checked last. Only a sure
// mismatch becomes a finding (kind 'intent', with its own toast line).
export const INTENT_EVERY_MS=10000,INTENT_WINDOW_MS=8000,INTENT_MAX_CHECKS=30;
const INTENT_POINTS=16;
// Each device's last INTENT_WINDOW_MS of readings, cut to INTENT_POINTS evenly spaced
// samples (oldest first) with its range, so the AI sees the shape in few tokens.
export function intentTrace({plan,values={},name=id=>id,scale=1023}){
  const n=INTENT_WINDOW_MS/REPORT_MS;
  return deviceTests(plan).filter(t=>t.kind).map(t=>{
    const v=(values[t.id]||[]).filter(Number.isFinite).slice(-n);if(!v.length)return null;
    const k=Math.min(INTENT_POINTS,v.length),pts=Array.from({length:k},(_,i)=>v[Math.round(i*(v.length-1)/Math.max(1,k-1))]);
    // An RGB LED: each sample as red/green/blue brightness (device-test.mjs rgbLevels).
    if(t.kind==='rgb'){const sm=pts.map(x=>rgbLevels(x).join('/'));return {id:t.id,name:name(t.id),role:t.role,kind:t.kind,pin:(t.pins||[]).join(','),range:'red/green/blue brightness, each 0-255',samples:sm,min:'',max:'',changes:changes(v)};}
    return {id:t.id,name:name(t.id),role:t.role,kind:t.kind,pin:t.pin||'',range:t.kind==='led'?(t.pwm?'0-255':'0 off, 1 on'):t.kind==='switch'?(t.pullup?'0 pressed, 1 released':'1 pressed, 0 released'):`0-${scale}`,
      samples:pts,min:Math.min(...v),max:Math.max(...v),changes:changes(v)};
  }).filter(Boolean);
}
// A coarse picture of a trace (each sample in tenths of its range), to skip a window like the last one checked.
export function intentSignature(trace,scale=1023){
  return JSON.stringify(trace.map(d=>{if(d.kind==='rgb')return [d.id,d.samples.map(x=>String(x).split('/').map(c=>Math.round(+c/255*10)).join(''))];const top=d.kind==='led'?(d.range==='0-255'?255:1):d.kind==='switch'?1:scale;return [d.id,d.samples.map(x=>Math.round(x/top*10))];}));
}
export const intentSchema={type:'object',properties:{
  matches:{type:'boolean'},sure:{type:'boolean'},device:{type:'string'},observed:{type:'string'},expected:{type:'string'}},
  required:['matches','sure','device','observed','expected']};
export function intentPrompt({behavior,code,trace}){
  return `A beginner runs their own Arduino program on a real circuit. The board reports every device's reading every ${REPORT_MS} ms. Compare the last ${INTENT_WINDOW_MS/1000} s of readings with what the circuit is meant to do.
Planned behaviour (the user's words): ${String(behavior||'').slice(0,600)}
Readings (JSON; samples oldest first, evenly spaced over the window; range says what the numbers mean): ${JSON.stringify(trace)}
${code?`The program:\n${String(code).slice(0,4000)}\n`:''}Decide whether the outputs follow the planned behaviour given the inputs in this window. An input nobody touched, an output waiting for an input, or a timing a little off is NOT a mismatch. A mismatch is, for example, an output on when the plan says it should be off for these inputs, an output that never reacts although its input clearly changed, or an output reacting in the opposite direction. Only set sure true when the readings clearly show it.
Answer JSON: matches (true when nothing is clearly wrong), sure, device (the id of the output that misbehaves, or of the input if the input itself looks wrong; '' when matches), observed and expected: each one short Korean sentence in 합니다체 without -시- (what the readings show; what the plan expects), plain words, no numbers from the readings.`;
}
export function normalizeIntent(raw,ids=[]){
  if(!raw||typeof raw!=='object')return null;const id=String(raw.device||'');
  return {matches:raw.matches!==false,sure:raw.sure===true,id:ids.includes(id)?id:'',observed:String(raw.observed||'').slice(0,200),expected:String(raw.expected||'').slice(0,200)};
}
// Whether the check is due: the program running, a plan behaviour, enough readings, time since the last one, under the cap.
export function intentDue({mode,behavior,values={},plan,now,lastAt=0,checks=0,busy=false}){
  if(mode!=='run'||busy||!String(behavior||'').trim()||checks>=INTENT_MAX_CHECKS||now-lastAt<INTENT_EVERY_MS)return false;
  const need=INTENT_WINDOW_MS*.75/REPORT_MS;return deviceTests(plan).filter(t=>t.kind).some(t=>(values[t.id]||[]).length>=need);
}
