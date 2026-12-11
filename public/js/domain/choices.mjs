import {catalogById} from './catalog.mjs';
const clean=value=>typeof value==='string'?value.trim():'';
// The middle dot is too small to read in the cards: a separating "A · B"
// becomes "A, B". A tight "1·2번" is left alone (a comma there would split it).
const noDot=text=>text.replace(/\s+[·・•]\s+/g,', ');
// A question needs options to become a choice card. Questions whose options
// are missing (or all unusable, e.g. unknown catalog parts) are not cards:
// openQuestions() returns them so the chat can ask them as plain text.
export function normalizeQuestionChoices(choices,questions=[]){
  return normalizeAll(choices,questions).filter(q=>q.options.length).map((q,index)=>({...q,id:'question-'+index}));
}
export function openQuestions(choices,questions=[]){
  return normalizeAll(choices,questions).filter(q=>!q.options.length).map(q=>q.question);
}
function normalizeAll(choices,questions){
  const source=Array.isArray(choices)?choices:[];
  // Upgrade old part-only choices and unresolved questions from older saved projects.
  const items=source.length?source:(Array.isArray(questions)?questions:[]).map(question=>({question,options:defaultOptions(question)}));
  return items.slice(0,4).map((item,index)=>{
    const seen=new Set(),rawOptions=(Array.isArray(item.options)?item.options:[]).slice(0,6);
    // How many options name each catalog part (RGB LED anode and cathode share one).
    const partUses={};for(const raw of rawOptions){const id=typeof raw==='string'?raw:raw?.catalogId;if(catalogById[id])partUses[id]=(partUses[id]||0)+1;}
    const options=rawOptions.flatMap((raw,j)=>{
      const part=typeof raw==='string'?catalogById[raw]:catalogById[raw?.catalogId];
      if(typeof raw==='string'&&!part)return [];
      const label=clean(typeof raw==='string'?part?.name:raw?.label),id=clean(typeof raw==='string'?raw:raw?.id)||'option-'+j;
      if(!label||id==='other'||seen.has(id))return [];seen.add(id);
      const controls=Array.isArray(raw?.controls)?raw.controls.slice(0,8).map(c=>({component:clean(c?.component).slice(0,80),action:clean(c?.action).slice(0,160)})).filter(c=>c.component&&c.action):[];
      // A catalog part shows the app's own short, factual text, never the AI's
      // wording ("가장 흔히 쓰이는", "따뜻한 불빛" are guesses; parts differ by
      // maker). Only when several options are the same part (RGB LED anode or
      // cathode) does the AI's text stay, since it is what tells them apart.
      const own=part&&(partUses[part.id]===1||typeof raw==='string'||!raw?.description||raw.description===part.description);
      return [{id,label:noDot(label).slice(0,120),...(raw?.recommended===true?{recommended:true}:{}),...(controls.length?{controls}:{}),description:noDot(clean(own?part.brief:raw?.description)).slice(0,500),...(part?{catalogId:part.id}:{})}];
    });
    // question is the card's title (a short noun phrase); subtitle, if any, is one
    // line of extra context shown under it.
    const {title:question,subtitle}=titleAndSubtitle(clean(item.question)||'구성 선택',noDot(clean(item.subtitle)));
    recommendByRule(question+' '+subtitle,options);
    // The recommended option comes first; the others keep their order.
    options.sort((a,b)=>(b.recommended?1:0)-(a.recommended?1:0));
    return {id:'question-'+index,question,...(subtitle?{subtitle}:{}),options};
  });
}
// Recommendation rules, applied over whatever the AI marked:
//  1. A question about what the user already has (every option is a catalog
//     part, or it asks which board or part they have) gets no recommendation:
//     owning a part does not change with advice, and kits differ.
//  2. Questions about how to build (wiring, layout) keep the AI's pick, which
//     the prompt asks to be the option with the fewest parts and wires.
//  3. A question about what the circuit does: no recommendation either. The
//     behaviour is what the user wants to make; a 추천 mark would steer them to that
//     option. Such a question is one whose options carry part roles (controls), or one asking
//     about 동작 or 반응. The app's own wiring card (택트 스위치 저항 방식) keeps its pick.
const OWNED=/갖고|가지고|가진|보유|있나요|사용하실|사용할 (아두이노 )?보드|보드 종류|보드 선택|어떤 보드|보드를/;
const BEHAVIOR=/동작|반응/;
export const isBehaviorQuestion=(question,options)=>!options.some(o=>/^button-/.test(o.id))&&(options.some(o=>o.controls?.length)||BEHAVIOR.test(question));
function recommendByRule(question,options){
  const owned=options.filter(o=>o.id!=='unsure').every(o=>o.catalogId)||OWNED.test(question);
  if(owned||isBehaviorQuestion(question,options))for(const o of options)delete o.recommended;
}
// The AI is asked for a noun-phrase title plus an optional subtitle, but may
// still send one or two sentences. A second sentence becomes the subtitle, and
// the common sentence endings turn into a short title:
// "사용할 아두이노 보드를 선택해 주세요." → "아두이노 보드 선택",
// "어떤 LED를 갖고 있나요?" → "보유 LED", "LED 종류는 무엇인가요?" → "LED 종류".
export function titleAndSubtitle(question,subtitle=''){
  let title=String(question).trim(),sub=String(subtitle||'').trim();
  const split=/^(.+?[?？.])\s+(.+)$/.exec(title);
  if(split&&!sub){title=split[1];sub=split[2];}
  const rules=[[/^(.+?)[을를] (?:선택|골라|확인)해? ?주세요[.]?$/,'$1'],[/^(.+?)[을를] 골라 주세요[.]?$/,'$1'],[/^어떤 (.+?)[을를] (?:갖고|가지고) 있(?:나요|습니까)[?？]?$/,'보유 $1'],[/^(.+?)[은는] 무엇(?:인가요|입니까)[?？]?$/,'$1'],[/^(.+?)[은는] 어떤 것(?:인가요|입니까)[?？]?$/,'$1']];
  for(const [re,to] of rules)if(re.test(title)){title=title.replace(re,to);break;}
  // Modifier clauses become the concise nouns Korean UIs use: 사용할 아두이노 보드 →
  // 아두이노 보드 선택, 갖고 있는 LED → 보유 LED.
  title=title.replace(/^사용할\s+(.+)$/,'$1 선택').replace(/^(?:갖고|가지고) 있는\s+(.+)$/,'보유 $1');
  return {title:title.slice(0,300),subtitle:sub.slice(0,160)};
}
function defaultOptions(question){
  const q=String(question||'');
  if(/보드|board|Uno/i.test(q))return [['Uno R3','USB 단자가 크고 네모납니다. 호환 보드도 여기에 해당합니다'],['Uno R4 WiFi','USB-C 단자와 LED 매트릭스가 있습니다'],['잘 모르겠습니다','보드에 적힌 이름으로 구분하는 방법을 안내받겠습니다.']].map(([label,description],i)=>({id:'board-'+i,label,description}));
  if(/버튼|동시|순서|방식/.test(q)&&/LED|LED|불빛|색상|켜|끄|꺼|누르/i.test(q))return [{id:'toggle-all',label:'누를 때마다 전체 점등과 소등'},{id:'cycle',label:'누를 때마다 빨강 → 노랑 → 초록 → 소등'},{id:'momentary',label:'누르는 동안만 전체 점등'}];
  return [];
}
export const OTHER_LIMIT=100;
export function choiceSubmission(choices,answers={}){
  if(!choices?.length)throw Error('선택할 질문이 없습니다.');
  const selections=choices.map(q=>{
    const answer=answers[q.id];if(!answer)throw Error('각 질문의 답을 선택해 주세요.');
    if(answer.optionId==='other'){const text=clean(answer.text);if(!text)throw Error('기타 항목의 내용을 입력해 주세요.');if(text.length>OTHER_LIMIT)throw Error(`기타 내용은 ${OTHER_LIMIT}자 이내로 입력해 주세요.`);return {questionId:q.id,question:q.question,optionId:'other',label:'기타',text};}
    const option=q.options.find(o=>o.id===answer.optionId);if(!option)throw Error('선택지를 다시 확인해 주세요.');
    return {questionId:q.id,question:q.question,optionId:option.id,label:option.label,...(option.controls?.length?{controls:option.controls}:{}),...(option.catalogId?{catalogId:option.catalogId}:{})};
  });
  return {selections,text:selections.map(x=>`${x.question}\n→ ${x.optionId==='other'?'기타: '+x.text:x.label+(x.controls?.length?' — '+x.controls.map(c=>c.component+': '+c.action).join(', '):'')}`).join('\n\n')};
}

// Questions belong to the interactive card; keep only a short, non-question intro.
// The card asks by itself, so no "아래 항목을 선택해 주세요" line: only the first
// sentence that says something (not a filler like "좋아요." and not a question)
// is kept, or nothing at all.
const FILLER=/^(좋아요|좋습니다|네|알겠어요|알겠습니다|그럼|그러면)[.!]?$/;
export function choiceIntro(text){
  const sentences=String(text||'').trim().split(/\n|(?<=[.!。])\s+/).map(t=>t.trim()).filter(Boolean);
  const first=sentences.find(t=>!FILLER.test(t))||'';
  const keep=first&&!/[?？]|질문|선택|확인|어떤|무엇|인가요|할까요|아래 항목/.test(first)&&first.length<=200;
  return keep?first:'';
}
// Above the circuit review: drop fillers and the lines asking to look over and approve the plan (the
// review's buttons ask that). Something always stays, since the review hangs under it.
// An answer's own steps are content (e.g. "저항 몸통에 그려진 색 띠를 보고 구분할 수 있습니다. 1. …"),
// not a request to approve: a numbered or bulleted item is kept whole (its number with it), any "…확인해 주세요"
// in it too, and the answer keeps its lines.
const REVIEW_ASK=/승인|(아래|위|회로 계획|계획|구성|변경 사항|부품과 동작)[^.?!]*(확인|검토)[^.?!]*주세요|아래에서|선택 카드|확인하겠습니다|확인할게요/;
const ITEM=/^(?:\d+[.)]|[-•*])$/;
export function reviewIntro(text){
  const lines=String(text||'').trim().split('\n').map(t=>t.trim()).filter(Boolean),out=[];let first='';
  for(const line of lines){
    // Sentences of the line, a bare item number joined to the item it opens ("1." + "저항의 …").
    const parts=[];for(const t of line.split(/(?<=[.!。])\s+/).map(t=>t.trim()).filter(Boolean)){if(parts.length&&ITEM.test(parts.at(-1)))parts[parts.length-1]+=' '+t;else parts.push(t);}
    first||=parts[0]||'';
    // Also drop promises of what comes next ("선택 카드로 확인하겠습니다"): the review is already here.
    const keep=parts.filter(t=>!ITEM.test(t)&&(/^(?:\d+[.)]|[-•*])\s/.test(t)||!FILLER.test(t)&&!REVIEW_ASK.test(t)));
    if(keep.length)out.push(keep.join(' '));
  }
  return out.length?out.join('\n'):first;
}
export const choicesOpen=s=>Boolean(s?.choices?.length&&!s.choicesDismissed);

// Old saved choices can contain the control mapping in parentheses. Keep the
// original label for submission while displaying the detail separately.
export function optionPresentation(option){
  const recommendation=/(?:\s*[·|,]\s*추천|\s*[（(]추천[）)])\s*$/;
  const recommended=option.recommended===true||recommendation.test(option.label),label=option.label.replace(recommendation,'').trim();
  // Old saved labels may carry the control mapping in parentheses; those become
  // role chips. Any other parenthesis stays part of the title.
  const match=label.match(/^(.+?)\s*[（(](.+)[）)]$/);
  const legacyControls=match?match[2].split(/[,，]/).map(text=>text.trim().match(/^([^:：]+)[:：]\s*(.+)$/)):[];
  const fromLegacy=!option.controls?.length&&legacyControls.length&&legacyControls.every(Boolean);
  const controls=option.controls?.length?option.controls:fromLegacy?legacyControls.map(row=>({component:row[1].trim(),action:row[2].trim()})):[];
  return {recommended,title:fromLegacy?match[1].trim():label,controls};
}


// ---- The board question in the first conversation: the board (UNO R3 or UNO R4
// WiFi) is still asked, but only as the last question (never beside behaviour or
// part questions), and not at all when a known board is connected (the server's
// port list identifies it from its USB ids).
const BOARD_WORDS=/\b(uno|r3|r4|minima|wifi|nano|mega)\b|우노|아두이노\s*보드/i;
export function isBoardChoice(choice){
  const opts=(choice?.options||[]).filter(o=>!o.catalogId);
  return opts.length>0&&opts.length===(choice.options||[]).length&&opts.every(o=>BOARD_WORDS.test(`${o.id||''} ${o.label||''}`));
}
/** The board id of a connected port's fqbn, or '' (uno-r3 / uno-r4-wifi). */
export function boardOfFqbn(fqbn){
  return {'arduino:avr:uno':'uno-r3','arduino:renesas_uno:unor4wifi':'uno-r4-wifi'}[String(fqbn||'')]||'';
}
/** Drops the board card when it is asked beside other questions or a board is connected. */
export function deferBoardChoice(result,connected=''){
  const choices=Array.isArray(result?.choices)?result.choices:[];if(!choices.length)return result;
  const board=choices.filter(isBoardChoice);if(!board.length)return result;
  if(!connected&&board.length===choices.length)return result;
  const keep=choices.filter(c=>!isBoardChoice(c)),gone=new Set(board.map(c=>c.question));
  return {...result,choices:keep,questions:(Array.isArray(result.questions)?result.questions:[]).filter(q=>!gone.has(q))};
}
// The 회로 아이디어 question: its options are things to make, not parts, so a
// catalogId the AI put on one (which would show a part picture and the part's
// own text instead of the idea) is taken off.
export const IDEA_QUESTION='회로 아이디어';
export function plainIdeas(result){
  const choices=Array.isArray(result?.choices)?result.choices:[];
  if(!choices.some(c=>c?.question===IDEA_QUESTION))return result;
  return {...result,choices:choices.map(c=>c?.question!==IDEA_QUESTION?c:{...c,options:(c.options||[]).map(({catalogId,...o})=>o)})};
}
