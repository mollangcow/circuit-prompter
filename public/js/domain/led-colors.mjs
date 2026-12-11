// LED colours. Anything the user did not say is agreed on with a choice card
// rather than picked silently (left alone, the AI picks LED colours itself), so
// the app asks, as it does for the 택트 스위치 wiring and the RGB module pin order:
// when the circuit draft has single-colour LEDs whose colour is not settled and no
// other question is left, it shows one colour card per LED (the kit's five
// colours; the app adds 기타). Answers are kept per part id and written into the
// circuit's catalogId before approval.
// A settled colour: this card's answer, or a colour in the user's own words (chat,
// choice-card answers). A colour the AI picked is not settled.
import {catalogById} from './catalog.mjs';

export const LED_COLOR_IDS=['led-red','led-yellow','led-green','led-blue','led-white'];
const SHORT={'led-red':'빨강','led-yellow':'노랑','led-green':'초록','led-blue':'파랑','led-white':'흰색'};
// The words users call colours by. They can name something other than an LED ("파란 점선 줄"), so they count only next to an LED.
const WORDS=[
  ['led-red','빨강|빨간|붉은|\\bred\\b'],
  ['led-yellow','노랑|노란|\\byellow\\b'],
  ['led-green','초록|녹색|\\bgreen\\b'],
  ['led-blue','파랑|파란|\\bblue\\b'],
  ['led-white','흰색|흰|하얀|하양|\\bwhite\\b'],
].map(([id,src])=>[id,new RegExp(src,'i')]);
const COLOR_SRC=WORDS.map(([,re])=>re.source).join('|');
const colorWords=text=>[...String(text||'').matchAll(new RegExp(COLOR_SRC,'gi'))];
const LED='(?:LED|엘이디)';
const NUM='(\\d+|한|하나|두|둘|세|셋|네|넷|다섯|여섯)\\s*개';
const WORD_COUNT={한:1,하나:1,두:2,둘:2,세:3,셋:3,네:4,넷:4,다섯:5,여섯:6};
const toCount=x=>Number(x)||WORD_COUNT[x]||1;
const colorOf=word=>WORDS.find(([,re])=>re.test(word))?.[0]||null;
// LED right after a colour word ("빨간 LED", "빨간색 LED", "빨강 단색 LED")
const COLOR_THEN_LED=new RegExp(`^\\s*(?:색|색깔)?\\s*(?:단색\\s*)?${LED}(?:\\s*${NUM})?`,'i');
// A colour list after LED ("LED는 빨강, 파랑", "LED 3개로 빨강, 노랑, 초록"): only joining words between LED and the colours
const LIST_GAP=/^[\s\d개:：,，은는을를의와과랑하고및로으색상깔단\/()→-]*$/;
const isSingleLed=p=>LED_COLOR_IDS.includes(p?.catalogId);

export const ledColorTitle=(index,total)=>total>1?`LED ${index} 색상`:'LED 색상';
const subtitleFor=part=>{const purpose=String(part?.purpose||'').replace(/\s+/g,' ').trim();
  return purpose&&purpose.length<=40?`역할: ${purpose}`:'이 LED에 쓸 색을 골라 주세요.';};
export const ledColorOptions=()=>LED_COLOR_IDS.map(id=>({id:'led-color-'+id.slice(4),label:SHORT[id],catalogId:id}));

/** LED colours and counts in the user's text: {catalogId: count}. */
function colorsInText(text){
  const out={},add=(id,n)=>{if(id)out[id]=(out[id]||0)+n;};
  for(const block of String(text||'').split(/\n{2,}/)){
    // A choice-card answer ("title\n→ answer — part: role"): the title and the text after " — " are the AI's words, so only colours in the answer count.
    const card=block.match(/^([\s\S]*?)\n→ ([\s\S]*)$/);
    if(card){const answer=card[2].replace(/\s+—\s+[\s\S]*$/,'').replace(/^기타:\s*/,'');
      if(!new RegExp(LED,'i').test(card[1]+' '+answer))continue;
      for(const m of colorWords(answer))add(colorOf(m[0]),1);
      continue;}
    for(const line of block.split('\n')){
      const words=colorWords(line);
      for(const m of words){
        const id=colorOf(m[0]),after=line.slice(m.index+m[0].length),direct=after.match(COLOR_THEN_LED);
        // In "빨강, 노랑, 초록 LED 3개" the 3 counts the whole list, so it is not given to the last colour alone
        if(direct){const listed=new RegExp(`(?:${COLOR_SRC})\\s*[,，와과랑]\\s*$`,'i').test(line.slice(0,m.index));add(id,direct[1]&&!listed?toCount(direct[1]):1);continue;}
        // LED before the colour list: only joining words and other colour words may stand between the last LED and this colour
        const before=line.slice(0,m.index),led=[...before.matchAll(new RegExp(LED,'gi'))].at(-1);
        if(led&&LIST_GAP.test(before.slice(led.index+led[0].length).replace(new RegExp(COLOR_SRC,'gi'),'')))add(id,1);
        // LED at the end of the colour list ("빨강, 노랑, 초록 LED"): comma-joined colours, the last one next to LED
        else if(new RegExp(`^(?:\\s*[,，와과랑]\\s*(?:${COLOR_SRC}))+\\s*(?:색|색깔)?\\s*(?:단색\\s*)?${LED}`,'i').test(after))add(id,1);
      }
    }
  }
  return out;
}
/** LED colours and counts the user said (over all the user's messages). A colour said again keeps the larger count. */
export function namedLedColors(messages=[]){
  const out={};
  for(const m of messages){if(m?.role!=='user')continue;
    for(const [id,n] of Object.entries(colorsInText(m.text)))out[id]=Math.max(out[id]||0,n);}
  return out;
}

/** Keeps this card's answers for the LEDs it asked about. A 기타 answer is its colour word if it has one, else the user's text as written. */
export function recordLedColorSelection(state,selections=[]){
  const asked=state.ledColorQuestionParts||{};
  for(const answer of selections||[]){
    const id=asked[answer?.question];if(!id)continue;
    state.ledColors||={};
    if(LED_COLOR_IDS.includes(answer.catalogId))state.ledColors[id]=answer.catalogId;
    else if(answer.optionId==='other'){const ids=[...new Set(colorWords(answer.text).map(m=>colorOf(m[0])).filter(Boolean))];
      state.ledColors[id]=ids.length===1?ids[0]:{custom:String(answer.text||'')};}
  }
}
/** Writes the settled colours into the draft's LEDs (the colour word in the part name too). */
export function applyLedColors(draft,colors){
  for(const part of draft?.parts||[]){const id=colors?.[part.id];if(!isSingleLed(part)||typeof id!=='string'||part.catalogId===id)continue;
    part.catalogId=id;const name=catalogById[id]?.name.replace(' 단색 LED',' LED')||part.name;
    part.name=part.name&&colorWords(part.name).length?part.name.replace(new RegExp(COLOR_SRC,'gi'),SHORT[id]):name;}
  return draft;
}
/** Single-colour LEDs whose colour is not settled (draft order). Colours the user named settle that many LEDs first. */
export function openLeds(draft,state,named={}){
  const left={...named},open=[];
  const leds=(draft?.parts||[]).filter(isSingleLed);
  // LEDs settled by the card are taken out first; the user's named colours go to the rest.
  for(const p of leds)if(state.ledColors?.[p.id]&&typeof state.ledColors[p.id]==='string')left[state.ledColors[p.id]]=Math.max(0,(left[state.ledColors[p.id]]||0)-1);
  // LEDs of an approved circuit count as settled: the user approved them with those colours (projects saved before this card included).
  const approved=new Set((state.approvedCircuit?.parts||[]).filter(isSingleLed).map(p=>p.id+'|'+p.catalogId));
  for(const p of leds){
    if(state.ledColors?.[p.id]||approved.has(p.id+'|'+p.catalogId))continue;
    if(left[p.catalogId]>0){left[p.catalogId]--;continue;}
    open.push(p);
  }
  return {leds,open};
}
/** Shows the LED colour cards (up to 4 at once) when some LED's colour is unsettled and no other question is left. True when shown. */
export function requestLedColors(result,state,named={}){
  const draft=result?.circuit;if(!draft)return false;
  applyLedColors(draft,state.ledColors);
  const {leds,open}=openLeds(draft,state,named);
  if(!open.length)return false;
  if(result.choices?.length||result.questions?.length)return false;
  const asked={},choices=open.slice(0,4).map(part=>{const title=ledColorTitle(leds.indexOf(part)+1,leds.length);asked[title]=part.id;
    return {question:title,subtitle:subtitleFor(part),options:ledColorOptions()};});
  state.ledColorQuestionParts=asked;
  result.choices=choices;result.questions=choices.map(c=>c.question);result.readyForApproval=false;return true;
}
/** For the AI: the settled LED colours (part id → catalogId; a 기타 answer is the user's text). */
export const ledColorNote=state=>JSON.stringify(Object.fromEntries(Object.entries(state.ledColors||{}).map(([id,c])=>[id,typeof c==='string'?c:c?.custom||null])));
