// AI messages for each assembly step: what the user does in the step and what
// to watch out for, written by the AI once when 조립 가이드 starts (one call for
// every step) and kept with the assembly until the circuit or its layout changes.
const MAX=3,MAX_ASKS=2,ASK_CHARS=26;
// Raised when the rules for the messages change, so stored ones are rewritten.
export const TIPS_VERSION=7;

// Jumper wire colour: the first wires go in at 공통 연결, where beginners ask
// whether the wire colour has to match. The line is fixed, not left to the AI,
// and is always that step's last message.
export const WIRE_COLOR_NOTE='점퍼선은 어떤 색상을 사용해도 됩니다.';
const COMMON_ID='device-common';
// USB 연결: one fixed message. Nothing is said about 조립한 회로 점검하기: the
// button is right above the panel, and a line about it is hard for a beginner to follow.
export const USB_NOTE='USB 케이블로 아두이노와 컴퓨터를 연결합니다.';
const withColorNote=(id,list)=>id===COMMON_ID?[...list.filter(m=>!/색/.test(m)).slice(0,MAX-1),WIRE_COLOR_NOTE]:list;

export function tipsSchema(stages){
  return {type:'object',properties:{steps:{type:'array',items:{type:'object',properties:{
    id:{type:'string',enum:stages.map(st=>st.id)},messages:{type:'array',items:{type:'string'},minItems:1,maxItems:MAX},questions:{type:'array',items:{type:'string'},maxItems:MAX_ASKS}},required:['id','messages']}}},required:['steps']};
}

// What the drawing cannot say by itself: which leg is which, which way round.
// 전원 레일 by the color printed on the breadboard: 빨간(+) 레일,
// 파란(−) 레일; a bare + or − is not something a beginner can find.
export const railWords=text=>String(text??'').replace(/([+−-]) ?레일/g,(m,s)=>s==='+'?'빨간(+) 레일':'파란(−) 레일');
// No coordinates: the drawing prints no hole letters, so a message
// never names a hole (E6) or a hole row (E줄). A part's own name stays
// (택트 스위치 E6 줄 → 택트 스위치 줄); Arduino pins (아두이노 A0) are not holes.
// In the AI's own answer a bare A0~A5 or D2 may be an Arduino pin, so those stay.
export const noHoles=(text,instead='',keepPins=false)=>String(text??'').replace(/E줄과 F줄 사이 홈/g,'가운데 홈')
  .replace(/(?<!아두이노)(^|[\s"])[A-J](?:[1-9]|[1-5]\d|6[0-3])(?=\s*(?:줄|다리|점퍼선|끝|구멍|번|에|[",]|$))/g,(m,pre)=>keepPins&&/^.?(A[0-5]|D\d+)$/.test(m.trim().replace(/^"/,''))?m:pre+instead).replace(/ {2,}/g,' ');
const legNotes=g=>(g?.orient||[]).map(r=>typeof r==='string'?r:[r[0],r[2]].filter(Boolean).join(' ')).filter(Boolean);
function facts(stage){
  if(stage.kind==='usb')return {id:stage.id,title:stage.title,work:['아두이노와 컴퓨터를 USB 케이블로 연결']};
  return {id:stage.id,title:stage.title,items:stage.items.map((it,i)=>{const g=stage.guides?.[i]||{};
    return {kind:it.kind==='wire'?'jumper wire':'part',name:g.name||stage.lines?.[i]||'',where:(g.rows||[]).map(r=>r.join(': ')),legs:legNotes(g),caution:g.warn||''};})};
}

export function tipsPrompt(plan,stages){
  return `You write the step messages of a beginner's Arduino breadboard assembly guide. Answer in Korean.
The user sees a drawing of each step. Your messages sit under it, like chat messages from an assistant, and say what to do in this step and what to watch out for.
Rules:
- Write 1 to ${MAX} messages for every step, in the order of the steps. Each message is one sentence of at most 45 Korean characters.
- The first message says what the user does in this step: which parts and jumper wires go in.
- Further messages are cautions for this step only (which leg is +, which way round the part goes, a part that sits across the middle gap). When there is nothing to watch out for, write only the first message.
- Use only the facts below. Write part names, pin names and hole names exactly as given. Never invent a pin, a hole, a value or a part.
- Plain polite statements ending in -ㅂ니다/-습니다 (꽂습니다, 연결합니다). Never the honorific -시- (no 꽂으세요, no 하십시오). No questions, no exclamation marks, no emoji, no markdown, no quotation marks.
- No circuit theory and no reasons why a part is needed. No praise, no filler words.
- Never call a leg 왼쪽, 오른쪽, 가운데 or 한쪽. Name a leg by what it is (긴 다리(+), 짧은 다리(−)) or by where it goes.
- Never say which wire color to use; any color works. The app adds its own line about wire colors to the 공통 연결 step, so write at most 2 messages for that step and none about colors.
- Call a power rail 빨간(+) 레일 or 파란(−) 레일, exactly as in the facts (상단 빨간(+) 레일). Never write + 레일, − 레일, 플러스 레일 or 마이너스 레일.
- When a caution lists a resistor's color bands, write every band it lists, in the same order. Never leave one out (the last 금색 too).
- The drawing prints no hole letters. Never write a hole or a hole row (no E6, no E10, no E줄, no A~E); the facts name none.
- For every step also write questions: up to ${MAX_ASKS} short questions a beginner is likely to ask while doing this step (how to tell one leg from the other, what to do when a part does not go in). They are shown as buttons the user taps to ask, so write each as the user would say it, in 해요체 (구분해요?, 안 들어가요), at most 20 Korean characters, about this step only. This is the only place 해요체 is used. No hole names, no wire colors. Leave questions empty when the step has nothing a beginner would ask.
- In the drawing, the rows to plug into are outlined with a blue dashed line, and any hole of the same row works. Refer to a row as 파란 점선 줄, never insist on one single hole.
Circuit: ${plan.title||''}
Steps: ${noHoles(railWords(JSON.stringify(stages.map(facts))))}`;
}

// {stepId: [message, …]}: trimmed, one line each, at most MAX; unknown ids and
// empty messages dropped.
export function normalizeTips(raw,stages){
  const ids=new Set(stages.map(st=>st.id)),usb=new Set(stages.filter(st=>st.kind==='usb').map(st=>st.id)),out={};
  for(const step of Array.isArray(raw?.steps)?raw.steps:[]){
    if(!ids.has(step?.id)||out[step.id])continue;
    if(usb.has(step.id)){out[step.id]=[USB_NOTE];continue;}
    const list=(Array.isArray(step.messages)?step.messages:[]).map(m=>String(m??'').replace(/\s+/g,' ').replace(/^["'“”‘’\-•·\s]+|["'“”‘’\s]+$/g,'').trim()).map(m=>noHoles(railWords(m),'파란 점선 줄',true).replace(/파란 점선 줄\s*(줄|구멍)/g,'파란 점선 줄').trim()).filter(Boolean).slice(0,MAX);
    if(list.length)out[step.id]=withColorNote(step.id,list);
  }
  return out;
}

// Suggested questions: {stepId: [question, …]} for the chips under the
// step's messages. Same cleaning as the messages; a long one is dropped
// rather than cut.
export function normalizeAsks(raw,stages){
  const ids=new Set(stages.map(st=>st.id)),out={};
  for(const step of Array.isArray(raw?.steps)?raw.steps:[]){
    if(!ids.has(step?.id)||out[step.id])continue;
    const list=[...new Set((Array.isArray(step.questions)?step.questions:[]).map(m=>noHoles(railWords(String(m??'').replace(/\s+/g,' ').replace(/^["'“”‘’\-•·\s]+|["'“”‘’\s]+$/g,'')),'',true).trim()).filter(m=>m&&m.length<=ASK_CHARS&&!/색/.test(m)))].slice(0,MAX_ASKS);
    if(list.length)out[step.id]=list;
  }
  return out;
}
// What goes in at this step, for the picture list beside the messages: each
// part once by its name (no hole) with how many, then the jumper wires.
// [{kind:'part'|'wire'|'usb', name, count, component?}]
export function stepParts(stage){
  if(stage.kind==='usb')return [{kind:'usb',name:'USB 케이블',count:1}];
  const rows=[],items=stage.items||[];let wires=0;
  items.forEach((it,i)=>{if(it.kind==='wire'){wires++;return;}const name=noHoles(String(stage.guides?.[i]?.name||stage.lines?.[i]||'')).trim();if(!name)return;
    const row=rows.find(r=>r.name===name);if(row)row.count++;else rows.push({kind:'part',name,count:1,component:it.component});});
  if(wires)rows.push({kind:'wire',name:'점퍼선',count:wires});
  return rows;
}
export const partLabel=p=>p.name+(p.count>1?' ×'+p.count:'');

// No AI answer (no key, no network): the lines the app already had for the
// step, so the panel still says what to watch out for.
export function fallbackTips(stage){
  if(stage.kind==='usb')return [USB_NOTE];
  const warns=[...new Set((stage.guides||[]).map(g=>g?.warn).filter(Boolean))];
  if(warns.length)return withColorNote(stage.id,warns.slice(0,MAX).map(m=>noHoles(railWords(m))));
  return withColorNote(stage.id,(stage.items||[]).some(it=>it.kind==='wire')?['점퍼선 양 끝이 회로도와 같은 줄에 꽂혔는지 확인합니다.']:[]);
}
