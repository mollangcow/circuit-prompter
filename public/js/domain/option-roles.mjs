import {catalogById} from './catalog.mjs';
// Part roles: a 동작 card's option shows what each part does, one line each
// ("부품 → 하는 일"), under its title and sentence. The AI sends the roles as controls
// [{component, action}]; parts with the same action share a line ("LED 3개"), and each line
// gets the part's drawing when its name says which part it is.

const PARTS=[
  [/RGB\s?LED\s*모듈/i,'rgb-led-module'],[/RGB\s?LED/i,'rgb-led'],
  [/빨강|빨간|red/i,'led-red',/LED|엘이디/i],[/노랑|노란|yellow/i,'led-yellow',/LED|엘이디/i],[/초록|green/i,'led-green',/LED|엘이디/i],
  [/파랑|파란|blue/i,'led-blue',/LED|엘이디/i],[/흰색|하얀|white/i,'led-white',/LED|엘이디/i],
  [/LED|엘이디/i,'led-red'],
  [/택트\s*스위치|푸시\s*버튼|버튼/,'pushbutton'],[/가변\s*저항|포텐셔미터/,'potentiometer'],
  [/조도\s*센서|LDR|광\s*센서/i,'ldr'],[/포토\s*트랜지스터/,'phototransistor'],[/온도\s*센서|TMP36/i,'tmp36'],
  [/기울기/,'tilt-switch'],[/피에조|부저/,'piezo'],[/서보/,'servo'],[/DC\s*모터/i,'dc-motor'],[/LCD/i,'lcd1602'],
];
/** The catalog part a role's component names ('빨강 LED' → led-red, '버튼 1' → pushbutton), or ''. */
export function partOfRole(text){
  const t=String(text||'');
  for(const [re,id,also] of PARTS)if(re.test(t)&&(!also||also.test(t)))return id;
  return '';
}
const kindOf=id=>id.startsWith('led-')?'led':id;
const KIND_NAME={led:'LED','rgb-led':'RGB LED','rgb-led-module':'RGB LED 모듈',pushbutton:'택트 스위치',potentiometer:'가변저항',ldr:'조도센서',
  phototransistor:'포토트랜지스터',tmp36:'온도센서','tilt-switch':'기울기 스위치',piezo:'피에조 부저',servo:'서보모터','dc-motor':'DC 모터',lcd1602:'LCD'};

/** The option's roles as lines: [{name, action, partId}], same action together, in the AI's order. */
export function roleLines(controls=[]){
  const groups=[];
  for(const c of controls){
    const action=String(c?.action||'').trim(),component=String(c?.component||'').trim();if(!action||!component)continue;
    const g=groups.find(x=>x.action===action);
    if(g)g.components.push(component);else groups.push({action,components:[component]});
  }
  const lines=groups.map(g=>{
    const ids=g.components.map(partOfRole),kinds=new Set(ids.map(id=>id&&kindOf(id))),kind=[...kinds][0];
    const sameKind=kinds.size===1&&!kinds.has('');
    return {g,ids,kind:sameKind?kind:'',sameKind};
  });
  // How many lines each kind is on: a kind on one line is named plainly (택트 스위치), on several
  // lines it keeps the AI's number (택트 스위치 1, 택트 스위치 2) so they can be told apart.
  const onLines=k=>lines.filter(l=>l.kind===k).length;
  const plain=(component,id,k)=>{const n=/(\d+)\s*$/.exec(component)?.[1];
    const base=k==='led'&&id!=='led-red'||/빨강|빨간/.test(component)&&k==='led'?component.replace(/\s*\d+\s*$/,'').replace(/단색\s*/,''):KIND_NAME[k]||component.replace(/\s*\d+\s*$/,'');
    return onLines(k)>1&&n?`${base} ${n}`:base;};
  return lines.map(({g,ids,kind,sameKind})=>{
    const n=g.components.length;
    const name=sameKind&&n>1?`${new Set(ids).size===1&&ids[0]!=='led-red'||new Set(ids).size===1&&/빨강|빨간/.test(g.components[0])?plain(g.components[0],ids[0],kind).replace(/\s*\d+$/,''):KIND_NAME[kind]} ${n}개`
      :sameKind?plain(g.components[0],ids[0],kind):g.components.join(', ');
    return {name,action:g.action,partId:new Set(ids).size===1?ids[0]:sameKind&&kind==='led'?'led-red':ids[0]||''};
  });
}

// Only the essentials, so the card is quick to read: it shows only the input parts' lines, what the
// person does with each part or what it senses; what the LEDs do is the option's one sentence.
// An option with no input part shows its lines as they are.
export function keyRoleLines(controls=[]){
  const lines=roleLines(controls),inputs=lines.filter(l=>catalogById[l.partId]?.role==='input');
  return inputs.length?inputs:lines;
}
