// 동작 코드: the circuit's own code is made once the assembly is done and
// told in the chat ("코드를 생성했습니다."). When the circuit's parts,
// connections, pins, board or the wanted behaviour change later, the code is
// made again with a new answer.
// It can be uploaded once the assembly is done and every device passed
// 동작 진단: the camera dock's 동작 코드 실행 appears then.
import {reviewSignature} from './review-changes.mjs';
import {deviceTests} from './device-test.mjs';

export const CODE_MESSAGE='코드를 생성했습니다.';
// 동작 의도: right after it, what each input and output device is meant to do,
// from the purpose confirmed for it in the circuit plan; no pins. Titled 현재 동작
// 의도 and told in the same bubble as 코드를 생성했습니다 (codeMessage).
export const INTENT_TITLE='현재 동작 의도';
export function intentMessage(plan,approved,name=c=>c.name||c.id){
  const purposeOf=id=>String(plan?.components?.find(c=>c.id===id)?.purpose||approved?.parts?.find(p=>p.id===id)?.purpose||'').trim();
  const lines=deviceTests(plan||{components:[],nets:[]}).map(dt=>{const c=plan.components.find(x=>x.id===dt.id),purpose=purposeOf(dt.id);return c&&purpose?`- ${name(c)}: ${purpose}`:'';}).filter(Boolean);
  return lines.length?`${INTENT_TITLE}\n${lines.join('\n')}`:'';
}

// 코드를 생성했습니다, with the 현재 동작 의도 under it in the same bubble (when the plan has purposes).
export function codeMessage(plan,approved,name){const intent=intentMessage(plan,approved,name);return intent?`${CODE_MESSAGE}\n\n${intent}`:CODE_MESSAGE;}

// What the code depends on: not where the parts sit on the board.
export function codeSignature(plan){
  if(!plan)return '';
  const {parts,connections,pins,board}=reviewSignature(plan);
  return JSON.stringify({parts,connections,pins,board,behavior:plan.intent?.description??plan.intent??''});
}

// The code made for the circuit as it is now, or null.
export const currentRunCode=s=>s?.runCode&&s.plan&&s.runCode.signature===codeSignature(s.plan)?s.runCode:null;

// Every device of the circuit passed 동작 진단 (on this plan and revision).
// Carried diagnosis: when the circuit is approved again with other pins or other parts, a
// device that is still there as the same part (same id, same catalog part) keeps its passed
// (정상) result, whatever pin it moved to: only new or changed devices are diagnosed again (the
// diagnosis judges only devices without a pass). A pin-only change thus needs no camera diagnosis.
export function carryDiagnosis(oldPlan,record,newPlan){
  if(!oldPlan||!newPlan||!record||record.planId!==oldPlan.id||record.revision!==oldPlan.revision)return null;
  const typeOf=(plan,id)=>plan.components.find(c=>c.id===id)?.type;
  const results=Object.fromEntries(Object.entries(record.results||{}).filter(([id,r])=>r==='pass'&&typeOf(newPlan,id)&&typeOf(newPlan,id)===typeOf(oldPlan,id)));
  return Object.keys(results).length?{planId:newPlan.id,revision:newPlan.revision,results}:null;
}
export function diagnosisPassed(s){
  const record=s?.assembly?.deviceTest,plan=s?.plan;
  if(!plan||!record||record.planId!==plan.id||record.revision!==plan.revision)return false;
  const tests=deviceTests(plan);
  return tests.length>0&&tests.every(t=>record.results?.[t.id]==='pass');
}

// The button can upload: code for this circuit, the assembly done, all passed.
export const runReady=(s,assemblyDone)=>!!currentRunCode(s)&&!!assemblyDone(s)&&diagnosisPassed(s);
// Matching the plugged pins: the circuit's code follows a pin change made to match
// the board (pin-assignment.mjs matchBoardPin). moves: {A0:'A1', A1:'A0'} or
// {D9:'D3'}, all at once (a swap). An analog pin is written by name (A0); a digital
// one as a number, so it is changed only where code names a pin: a pin constant
// (const int ledPin = 9;), a #define, or the first argument of pinMode,
// digitalWrite, digitalRead, analogWrite, tone, noTone. null when a pin is not
// found where it could be changed safely (the code is then made anew).
export function patchCodePins(code,moves){
  if(typeof code!=='string')return null;let out=code;const marks=new Map();let k=0;
  const mark=to=>{const m=`\u0000${k++}\u0000`;marks.set(m,to);return m;};
  for(const [from,to] of Object.entries(moves||{})){let hit=false;
    if(/^A\d$/.test(from)&&/^A\d$/.test(to)){out=out.replace(new RegExp(`\\b${from}\\b`,'g'),()=>{hit=true;return mark(to);});}
    else if(/^D\d+$/.test(from)&&/^D\d+$/.test(to)){const a=from.slice(1),b=to.slice(1);
      // (A constant only when its name says it is a pin: ledPin, BUTTON, buzzer …)
      const named='\\w*(?:pin|Pin|PIN|led|Led|LED|button|Button|BUTTON|btn|Btn|BTN|buzzer|Buzzer|BUZZER|servo|Servo|SERVO|sensor|Sensor|SENSOR|rgb|Rgb|RGB|red|Red|RED|green|Green|GREEN|blue|Blue|BLUE|switch|Switch|SWITCH)\\w*';
      for(const re of [new RegExp(`(\\b(?:const\\s+)?(?:int|byte|uint8_t|short|long|unsigned\\s+int)\\s+${named}\\s*=\\s*)${a}(\\s*;)`,'g'),new RegExp(`(#define\\s+${named}\\s+)${a}(\\b)`,'g'),new RegExp(`(\\b(?:pinMode|digitalWrite|digitalRead|analogWrite|tone|noTone)\\s*\\(\\s*)${a}(\\s*[,)])`,'g')])
        out=out.replace(re,(m,p1,p2)=>{hit=true;return p1+mark(b)+p2;});}
    else return null;
    if(!hit)return null;}
  for(const [m,to] of marks)out=out.split(m).join(to);
  return out;
}
