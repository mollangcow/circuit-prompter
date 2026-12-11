// Likely causes of a failed LED diagnosis: an LED the camera never saw blinking
// is 실패, and the popup says first what most likely went wrong, then lets the
// user pick the cause they found. The causes are not a fixed list: the vision
// model works them out from what the diagnosis saw (close-ups of the LED while
// it was driven on and off, how bright its box measured, how long the circuit
// was in view), the diagnosis sketch and the circuit drawing (its
// wiring, and any pin the drawing moved after the board was built, which the
// user may not have moved on the board).
import {deviceTests} from './device-test.mjs';
import {deviceGroups} from './board-groups.mjs';

// Likely cause first: the lead names the LED, the AI's summary
// follows, then the request to pick. 잘 모르겠음 is always the last choice.
export const FAIL_CAUSE_COPY={title:'LED 진단 실패',lead:name=>`${name}의 점멸을 확인하지 못했습니다.`,ask:'확인한 원인을 선택합니다.',loading:'원인을 추정하고 있습니다…',unsure:'잘 모르겠음',likely:'추정'};

const median=list=>{if(!list.length)return null;const s=[...list].sort((p,q)=>p-q),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2;};
const round=v=>v==null?null:Math.round(v*10)/10;

// What the diagnosis knows about one failed LED. watch: its brightness samples
// ({drive, a, b}); view: {seen, tracked} counts of the live view's checks.
export function causeReport({plan,record,test,id,name,pins,moves=[],watch=[],view={},verdict='',code=''}){
  const results=record?.results||{},tests=deviceTests(plan),dt=tests.find(x=>x.id===id)||{id},c=plan.components.find(x=>x.id===id);
  const group=new Set([id,...(deviceGroups(plan).find(g=>g.id===id)?.parts||[])]);
  const on=watch.filter(s=>s.drive===1),off=watch.filter(s=>s.drive===0);
  const pin=dt.pin?((/^\d+$/.test(dt.pin)?'D':'')+dt.pin):null;
  // The diagnosis sketch's lines for this LED's pin (pinMode, the writes), not the whole sketch.
  const lines=pin?String(code).split('\n').filter(l=>new RegExp(`\\b(?:pinMode|analogWrite|digitalWrite)\\(${dt.pin}\\b`).test(l)).map(l=>l.trim()).slice(0,6):[];
  return {
    led:{id,name:c?name(c):id,type:dt.type,boardPin:pin,dims:!!dt.pwm,boardPins:pins(id)},
    wiring:(plan.nets||[]).filter(n=>n.endpoints.some(e=>group.has(String(e).split(':')[0]))).map(n=>n.endpoints),
    pinChangesAfterBuild:moves.filter(m=>m.id===id).map(m=>({from:m.from,to:m.to})),
    otherDevices:tests.filter(x=>x.id!==id).map(x=>{const o=plan.components.find(y=>y.id===x.id);return {name:o?name(o):x.id,role:x.role,result:results[x.id]||(x.kind?'not-judged':'manual')};}),
    boardSentReadings:Object.values(test?.values||{}).some(v=>v?.length>0),
    camera:{
      checksWithCircuitInView:view.tracked||0,checksInAll:view.seen||0,
      brightnessWhileDrivenOn:round(median(on.map(s=>s.b))),brightnessWhileOff:round(median(off.map(s=>s.b))),samplesOn:on.length,samplesOff:off.length,
      visionVerdict:verdict||'none'},
    codeLines:lines,
  };
}

export const causeSchema={type:'object',properties:{
  summary:{type:'string'},
  causes:{type:'array',minItems:2,maxItems:4,items:{type:'object',properties:{label:{type:'string'},works:{type:'boolean'}},required:['label','works']}}},
  required:['summary','causes']};

// frames: the close-ups sent with it, in this order (only those there are).
export function causePrompt(report,frames=[]){
  const shown=frames.map((f,i)=>`photo ${i+1}: ${f}`).join('; ');
  return `A beginner runs the app's device check (동작 진단) on a real Arduino circuit. A test sketch made by the app blinks each LED on its board pin, and the app watches the LED in the live camera view; "${report.led.name}" was never seen blinking, so the check marked it failed.
Check data (JSON): ${JSON.stringify(report)}
${shown?`Photos (close-ups of the LED's place on the breadboard, from the live view during the check): ${shown}.`:'No photo of the LED could be taken (the circuit was not in view, or the camera was off).'}
pinChangesAfterBuild lists pins the app's circuit drawing moved after the user built the circuit; the user was asked to move the jumper wire, and may not have done it. brightness values compare the LED's box with its surroundings (higher is brighter); similar values while driven on and off mean no visible change.
Work out, only from this data and the photos, why the LED was not seen blinking. Do not use a fixed list of usual causes: rank the causes this data points to, most likely first, and leave out any it rules out (for example, a jumper on the old pin only when a pin changed after the build; a camera problem only when the circuit was rarely in view or the photos show the LED lit).
Answer in JSON:
- summary: Korean, 합니다체 (~합니다, ~입니다), never -시- honorifics. One or two short sentences: the most likely cause, and in plain words what in the data points to it (e.g. 회로도에서 핀이 D4에서 D5로 바뀌었고 LED가 계속 꺼져 있어, 점퍼선이 아직 D4에 꽂혀 있을 수 있습니다.). Never quote brightness numbers.
- causes: 2 to 4 choices the user can check on the real circuit, most likely first. label: a short Korean noun phrase of at most 16 characters, in the concise style of UI labels (e.g. 점퍼선 위치 오류 (D4), LED 방향 반대); no sentence endings, no -기 or -ㅁ nominalisations. works: true only for a choice meaning the LED in fact blinks and the camera missed it; include such a choice only when the data allows it. Never add a "don't know" choice; the app adds it.
Name a part's legs and wires by what they connect to, the way a beginner finds them: 신호 (D5), GND, the breadboard hole (C10), or the LED's 긴 다리 / 짧은 다리; never by position (왼쪽, 가운데, 한쪽) or datasheet labels (VCC, anode). Standard part names: LED, 저항, 점퍼선, 브레드보드.`;
}

// The model's answer as {summary, causes:[{label, works}]}, or null when unusable.
export function normalizeCauses(raw){
  const summary=String(raw?.summary||'').trim();
  const seen=new Set(),causes=(Array.isArray(raw?.causes)?raw.causes:[]).map(c=>({label:String(c?.label||'').trim().slice(0,24),works:c?.works===true}))
    .filter(c=>c.label&&!/모르|알 수 없/.test(c.label)&&!seen.has(c.label)&&seen.add(c.label)).slice(0,4);
  return summary&&causes.length?{summary,causes}:null;
}
