// Every named part is used: asked for "anything" with several parts named
// ("버튼 1개, 조도센서 1개, 가변저항 1개, LED 3개로 뭘 만들어 줘"), the AI sometimes uses them
// all and sometimes picks a few. The parts the user names, with their counts, are used by
// default: the design prompt says so (NAMED_PARTS_RULE), and a circuit that leaves any out is
// sent back once with the missing ones named (missingNamedParts, planning.mjs).
import {catalogById} from './catalog.mjs';

// copy-lint-ignore (AI prompt text, not screen copy)
export const NAMED_PARTS_RULE=' Parts the user names are all used by default, each as many times as they said (for example "버튼 1개, 조도센서 1개, 가변저항 1개, LED 3개로 아무거나 만들어 줘" means a circuit with one tact switch, one LDR, one potentiometer and three single-colour LEDs, every one of them doing something in the behaviour). Do not pick only some of them, do not add other input/output devices, and do not ask whether to use them; ask only what each one does when that is unclear (the app itself asks the colour of single-colour LEDs the user gave no colour for; do not pick one as if it were decided). Leave a named part out only when the user says so (빼 줘, 없이, 말고, 제외).';
// copy-lint-ignore (AI prompt text, not screen copy)
export const NAMED_PARTS_REPLY=' 사용자가 부품을 말했으면 말한 부품을 말한 개수대로 모두 쓰는 회로로 답하세요. 일부만 골라 쓰거나 다른 입출력 부품을 더하지 마세요.';

// Each kind: how users name it, and which catalog parts count as it.
const KINDS=[
  {kind:'led',re:/(?<!RGB\s?)(?:단색\s*)?(?:LED|엘이디)(?!\s*모듈)/gi,is:id=>id.startsWith('led-')},
  {kind:'rgb-led',re:/RGB\s?LED(?!\s*모듈)/gi,is:id=>id==='rgb-led'},
  {kind:'rgb-led-module',re:/RGB\s?LED\s*모듈/gi,is:id=>id==='rgb-led-module'},
  {kind:'pushbutton',re:/택트\s*스위치|푸시\s*버튼|버튼/g,is:id=>id==='pushbutton'},
  {kind:'potentiometer',re:/가변\s*저항|포텐셔미터/g,is:id=>id==='potentiometer'},
  {kind:'ldr',re:/조도\s*센서|LDR|광\s*센서|빛\s*센서/gi,is:id=>id==='ldr'},
  {kind:'phototransistor',re:/포토\s*트랜지스터/g,is:id=>id==='phototransistor'},
  {kind:'tmp36',re:/온도\s*센서|TMP36/gi,is:id=>id==='tmp36'},
  {kind:'tilt-switch',re:/기울기\s*(?:스위치|센서)/g,is:id=>id==='tilt-switch'},
  {kind:'piezo',re:/피에조|부저/g,is:id=>id==='piezo'},
  {kind:'servo',re:/서보/g,is:id=>id==='servo'},
  {kind:'dc-motor',re:/DC\s*모터/gi,is:id=>id==='dc-motor'},
  {kind:'lcd',re:/LCD/gi,is:id=>id.startsWith('lcd1602')},
];
const WORD_COUNT={한:1,하나:1,두:2,둘:2,세:3,셋:3,네:4,넷:4,다섯:5,여섯:6};
const LEAVE_OUT=/^[은는을를이가도\s]{0,3}(?:빼|제외|없이|말고|안\s*쓰|쓰지\s*말)/;

/** The parts named in the user's messages, oldest first: {kind: count}. In one message
 *  the counts given add up ("빨간 LED 1개, 노란 LED 1개" is two); a part named with no count
 *  is one. A later message naming a count again replaces it; one saying to leave the part
 *  out removes it. */
export function namedParts(messages=[]){
  const out={};
  for(const m of messages){
    if(m?.role!=='user')continue;
    const text=String(m.text||'');const here={},counted=new Set(),gone=new Set();
    for(const {kind,re} of KINDS){
      re.lastIndex=0;let hit,sum=0,any=false;
      while((hit=re.exec(text))){
        // "버튼" inside "RGB LED 모듈" and the like is someone else's match; LED inside RGB LED is excluded by the pattern.
        const after=text.slice(hit.index+hit[0].length,hit.index+hit[0].length+12);
        if(LEAVE_OUT.test(after)){gone.add(kind);continue;}
        any=true;const n=/^\s*(\d+)\s*개/.exec(after)||/^\s*(한|하나|두|둘|세|셋|네|넷|다섯|여섯)\s*개/.exec(after);
        if(n){sum+=Number(n[1])||WORD_COUNT[n[1]]||0;counted.add(kind);}
      }
      if(any)here[kind]=sum||1;
    }
    for(const kind of gone)delete out[kind];
    for(const [kind,n] of Object.entries(here))if(!gone.has(kind))out[kind]=counted.has(kind)?n:Math.max(out[kind]||0,n);
  }
  return out;
}

/** The named parts a circuit has fewer of than named: [{kind,want,have}]. */
export function missingNamedParts(named={},circuit){
  const parts=(circuit?.parts||[]).map(p=>p.catalogId).filter(id=>catalogById[id]);
  return Object.entries(named).map(([kind,want])=>{const k=KINDS.find(x=>x.kind===kind);const have=parts.filter(id=>k.is(id)).length;return {kind,want,have};}).filter(x=>x.have<x.want);
}
export function namedPartsFeedback(missing){
  return 'The circuit leaves out parts the user named. Every named part must be used, as many as named: '+missing.map(x=>`${x.kind} ×${x.want} (circuit has ${x.have})`).join(', ')+
    '. Repair the response with the SAME confirmed requirements: put the missing parts in the circuit, each with a purpose in the behaviour, or ask with a choice card what they should do.';
}
