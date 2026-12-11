// 동작 진단 → 작동오류: the AI answers in the main chat, from the
// failed device's log and every other device's, whether the fault looks like
// this part's own or shared by all the parts (the board, its USB link or the
// power), as a first check, and what the user should try next.
import {deviceTests} from './device-test.mjs';
import {deviceGroups} from './board-groups.mjs';
import {BRIEF_EN} from './reply-style.mjs';

// Said first in the chat, so the loading answer under it is explained.
export const failureIntro=name=>`${name}의 작동오류 원인을 찾고 있습니다. 잠시만 기다려 주세요.`;

// What each device showed during this check. names(c) and pins(id) give its
// display name and board pins; test is the running check (values, logs).
export function failureReport({plan,record,test,id,name,pins}){
  const results=record?.results||{};
  const device=dt=>{const c=plan.components.find(x=>x.id===dt.id),values=test?.values?.[dt.id]||[];
    const out={id:dt.id,name:c?name(c):dt.id,type:dt.type,role:dt.role,autoCheck:!!dt.kind,pins:pins(dt.id),result:!dt.kind?'manual':results[dt.id]||'not-checked-yet',
      log:(test?.logs?.[dt.id]||[]).slice(-8).map(l=>l.text)};
    if(dt.role==='input')Object.assign(out,{readings:values.length,last:values.at(-1)??null,min:values.length?Math.min(...values):null,max:values.length?Math.max(...values):null});
    else out.playedOnBoard=!!test?.played?.[dt.id];
    return out;};
  const tests=deviceTests(plan),failed=tests.find(dt=>dt.id===id);
  const group=new Set([id,...(deviceGroups(plan).find(g=>g.id===id)?.parts||[])]);   // the device with its resistor
  return {
    board:plan.hardware?.board||'uno-r3',checkStatus:test?.status||'stopped',
    boardSentAnyReading:tests.some(dt=>(test?.values?.[dt.id]||[]).length>0),
    failed:failed?device(failed):{id},
    others:tests.filter(dt=>dt.id!==id).map(device),
    wiring:(plan.nets||[]).filter(n=>n.endpoints.some(e=>group.has(String(e).split(':')[0]))).map(n=>n.endpoints),
  };
}

export function failurePrompt(report){
  return `A beginner runs the app's device check (동작 진단) on a real Arduino circuit. A test sketch made by the app reports every input's readings over serial and drives one output at a time when the user presses play; for each device the user says 작동 (works) or 작동오류 (does not work), and inputs pass by themselves once the board reads them being used.
The user just marked "${report.failed.name}" as 작동오류.
Check data (JSON): ${JSON.stringify(report)}
Decide first, from the failed device's log and the other devices' logs and results, whether the fault is most likely this part alone (its placement, legs, wires, resistor or pin), shared by all the parts (no readings from any input, every device failing or untested: the board, the USB link, the uploaded sketch or power/GND), or not decidable from the data. Base it only on the data; do not invent observations.
Answer in plain text (no JSON): Korean, 합니다체 (~합니다, ~입니다); never -시- honorifics (하시겠습니까, 보시면). First one short sentence with the conclusion and, in plain words, why (e.g. 다른 LED는 켜지므로 빨강 LED 쪽 문제입니다); never quote readings or ranges. Then 1 to 3 numbered steps (1. 2. 3.) the user should try, most likely first, each one short and concrete, naming the board pins and holes from the data when useful. Name a part's legs by what they connect to, the way a beginner finds them: 전원 (5V), 신호 (A0), GND, or the breadboard hole; never by datasheet labels (VCC, WIPER, OUT) or by position (왼쪽, 가운데, 한쪽). Use standard part names (택트 스위치, LED, 가변저항, 저항, 점퍼선, 브레드보드). No code, no JSON, no markdown headings.${BRIEF_EN}`;
}
