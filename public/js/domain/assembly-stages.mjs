import {beginnerSteps,legColor} from './assembly-guide.mjs';
import {componentBody} from './footprints.mjs';
import {catalogById} from './catalog.mjs';
import {hole,boardProfile,boardProfileId} from './board-profile.mjs';
import {deviceGroups} from './board-groups.mjs';
import {legRole,roleName} from './leg-roles.mjs';

const partType=c=>({rgb:'rgb-led',button:'pushbutton'})[c.type]||c.type||c.catalogId;

// Assembly order: low and wide bodies first so later, taller parts do
// not hide their holes; wires after parts; Arduino and power connected last.
export const STAGE_DEFS=[
  {id:'low-large',verb:'장착',description:'몸체가 낮고 넓은 부품을 먼저 꽂습니다. 그래야 나중에 꽂을 부품의 구멍이 가려지지 않습니다.',captureHint:'브레드보드 전체 촬영'},
  {id:'tall-thin',verb:'장착',description:'LED와 저항 같은 작은 부품을 꽂습니다. 다리 방향과 구멍 위치를 확인해 주세요.',captureHint:'브레드보드 전체 촬영'},
  {id:'external',verb:'연결',description:'외장 부품의 각 다리를 점퍼선으로 표시한 구멍에 연결합니다.',captureHint:'외장 부품 연결선 포함 촬영'},
  {id:'board-wires',title:'점퍼선 연결',description:'양 끝이 모두 브레드보드에 꽂히는 점퍼선입니다. 부품 사이 연결선을 먼저, 전원 레일 분배선을 나중에 꽂습니다.',captureHint:'브레드보드 전체 촬영'},
  {id:'arduino-power',title:'아두이노 연결',description:'아두이노와 전원은 마지막에 연결합니다. 신호선을 먼저 꽂고, 전원선과 GND선은 맨 나중에 꽂습니다.',captureHint:'아두이노 포함 촬영'},
];
// Titles name what is actually in the stage, e.g. "LED와 저항 꽂기".
const SHORT_NAMES={'lcd1602-i2c':'LCD',pushbutton:'택트 스위치',potentiometer:'가변저항',irf520:'MOSFET',l293d:'모터 드라이버','4n35':'옵토커플러','rgb-led-module':'RGB 모듈','rgb-led':'RGB LED',resistor:'저항',diode:'다이오드',capacitor:'커패시터',ldr:'조도센서',phototransistor:'포토트랜지스터',tmp36:'온도센서','tilt-switch':'기울기 스위치',servo:'서보','dc-motor':'DC 모터',lcd1602:'LCD',piezo:'피에조',battery:'배터리'};
export const shortName=c=>{const type=partType(c);return type?.startsWith('led-')?'LED':SHORT_NAMES[type]||c.name||type;};
const COLOR_NAMES={'led-red':'빨강','led-yellow':'노랑','led-green':'초록','led-blue':'파랑','led-white':'흰색'};
export function deviceLabel(c){const type=partType(c);return COLOR_NAMES[type]?COLOR_NAMES[type]+' LED':shortName(c);}
function stageTitle(def,items){
  if(def.id==='arduino-power')return items.some(i=>i.section==='battery')?(items.some(i=>i.kind==='wire')?'아두이노와 배터리 연결':'배터리 연결'):def.title;
  if(def.title)return def.title;
  // Input/output devices lead the title ("LED와 저항"), supporting parts follow.
  const io=i=>['input','output'].includes(catalogById[partType(i.component)]?.role)?0:1;
  const names=[...new Set([...items].sort((a,b)=>io(a)-io(b)).map(i=>shortName(i.component)))];
  const list=names.length===2?josa(names[0],['과','와'])+' '+names[1]:names.length>3?names.slice(0,3).join(', ')+' 등':names.join(', ');
  return list+' '+def.verb;
}
// Sections keep the wire kinds apart inside a stage; order is assembly order.
const SECTIONS={
  'board-wires':[['jumper','부품 간 연결선'],['rail','전원 레일 분배선']],
  'arduino-power':[['arduino-signal','아두이노 신호선'],['arduino-power','아두이노 전원과 GND 공급선'],['battery','외장 전원']],
};
const LOW_LARGE=new Set(['pushbutton','potentiometer','irf520','l293d','4n35','rgb-led-module','piezo']);
const TALL_THIN=new Set(['rgb-led','resistor','diode','capacitor','ldr','phototransistor','tmp36','tilt-switch']);
const POWER_PIN=/^(5V|3V3|3\.3V|VIN|GND\d*)$/;

// Classify by the placed instance: an external potentiometer is wired, an
// on-board one is inserted with the other low parts.
export function componentStage(c){
  const type=partType(c);
  if(type==='battery')return {stage:'arduino-power',section:'battery'};
  if(c.mount==='external')return {stage:'external'};
  if(LOW_LARGE.has(type))return {stage:'low-large'};
  if(type?.startsWith('led-')||TALL_THIN.has(type))return {stage:'tall-thin'};
  return {stage:'tall-thin',unmapped:true};
}
export function wireCategory(wire){
  const ends=[wire.from,wire.to].map(String),uno=ends.find(e=>e.startsWith('UNO:'));
  if(uno)return POWER_PIN.test(uno.slice(4))?'arduino-power':'arduino-signal';
  return ends.some(e=>/(^|:)R\d+H\d+$/.test(e))?'rail':'jumper';
}
const columnOf=c=>Math.min(...(c.terminals||[]).map(t=>+(/(\d+)$/.exec(t.hole)?.[1]??Infinity)));
function bodyArea(c){try{const b=componentBody(c);return (b.x2-b.x1)*(b.y2-b.y1);}catch{return 0;}}

export function assemblyStages(plan){
  const steps=new Map(beginnerSteps(plan).map(s=>[s.kind+':'+s.id,s])),buckets=new Map(STAGE_DEFS.map(d=>[d.id,[]])),unmapped=[];
  const parts=[...plan.components].sort((a,b)=>bodyArea(b)-bodyArea(a)||columnOf(a)-columnOf(b));
  for(const c of parts){
    const {stage,section,unmapped:missing}=componentStage(c);if(missing)unmapped.push(c.id);
    buckets.get(stage).push({kind:'part',id:c.id,section:section||null,step:steps.get('part:'+c.id),component:c});
  }
  for(const w of plan.wires||[])buckets.get(wireCategory(w)==='rail'||wireCategory(w)==='jumper'?'board-wires':'arduino-power').push({kind:'wire',id:w.id,section:wireCategory(w),step:steps.get('wire:'+w.id),wire:w});
  const stages=[];
  for(const def of STAGE_DEFS){
    let items=buckets.get(def.id);if(!items.length)continue;
    const order=SECTIONS[def.id];
    const sections=order?order.map(([id,title])=>({id,title,items:items.filter(i=>i.section===id)})).filter(s=>s.items.length):[{id:def.id,title:null,items}];
    items=sections.flatMap(s=>s.items);
    stages.push({...def,title:stageTitle(def,items),index:stages.length,items,sections,targetIds:items.map(i=>i.id)});
  }
  return {stages,unmapped};
}
// Stage identity for persisted progress: changes whenever the item split does.
export const stagesSignature=stages=>stages.map(s=>s.id+':'+s.targetIds.join(',')).join('|');

// ---- Assembly guide: one step per phase (low, wide parts; small
// parts; external parts; jumper wires; Arduino wires), each listing its parts
// or wires with a sentence relative to what is already on the board
// ("저항 한쪽 다리는 초록 LED + 긴 다리와 같은 줄에"). Step objects keep the
// stage shape (items, sections, targetIds, title).
const ohms=v=>{const n=Number(v);return n>=1000?(n/1000).toString().replace(/\.0$/,'')+'kΩ':n+'Ω';};
export function displayName(c){return partType(c)==='resistor'&&c.value?`저항 ${ohms(c.value)}`:deviceLabel(c);}
// Korean particles follow the last syllable's final consonant.
const BATCHIM_TAIL=/[013678LMNRΩ]$/i;
function hasBatchim(word){const ch=String(word).trim().slice(-1),code=ch.charCodeAt(0);if(code>=0xac00&&code<=0xd7a3)return (code-0xac00)%28!==0;return BATCHIM_TAIL.test(ch);}
export const josa=(word,[withB,withoutB])=>word+(hasBatchim(word)?withB:withoutB);
const SYMMETRIC=new Set(['resistor','ldr','tilt-switch','pushbutton','button']);
function legName(c,t,i){
  const type=partType(c),l=t.label;
  if(type?.startsWith('led-'))return l==='A'?'+ 긴 다리':'− 짧은 다리';
  if(type==='diode')return l==='K'?'띠 있는 다리':'띠 없는 다리';
  if(type==='capacitor')return l==='+'?'+ 긴 다리':'− 짧은 다리';
  if(['rgb-led','rgb-led-module'].includes(type))return `${l} 다리`;
  if(['potentiometer','tmp36'].includes(type))return `${roleName(l)} 다리`;
  // Legs that look alike (a resistor's) by their hole, printed on the breadboard.
  if(SYMMETRIC.has(type)&&c.terminals.length===2)return `${String(t.hole).replace(/^B\d+:/,'')} 다리`;
  // Four-leg parts (tact switch): each leg by its hole.
  if(c.terminals.length===4)return `${String(t.hole).replace(/^B\d+:/,'')} 다리`;
  return `${roleName(l)} 단자`;
}
let geometry=null;
const RAIL_NAMES=['상단 − 레일','상단 + 레일','하단 − 레일','하단 + 레일'];
// A rail hole's name (상단 + 레일), or '' off the rails.
export const railName=a=>{const r=/R([0-3])H\d+$/.exec(String(a));return r?RAIL_NAMES[+r[1]]:'';};
function placeOf(address,placed,busOf){
  const a=String(address);
  if(a.startsWith('UNO:')){const pin=a.slice(4);return `아두이노 ${pin==='3V3'?'3.3V':pin}`;}
  const rail=/R([0-3])H\d+$/.exec(a);if(rail)return RAIL_NAMES[+rail[1]];
  const bus=busOf(a),ref=placed.filter(p=>p.bus===bus).sort((x,y)=>(x.wire?1:0)-(y.wire?1:0))[0];
  return ref?`${ref.owner} ${shortLeg(ref.leg)} 줄`:'빈 줄';
}
// "+ 긴 다리" → "+", "E27 다리" → "E27": leg names inside a short line.
const shortLeg=leg=>String(leg).replace(/ (긴|짧은) 다리$/,'').replace(/ ?다리$/,'').replace(/^띠 있는$/,'띠 쪽').replace(/^띠 없는$/,'띠 없는 쪽');
// "점퍼선: 아두이노 D2 ↔ 상단 − 레일": names a wire by its ends off the strips.
export function wireName(w){
  const label=e=>{const s=String(e);return s.startsWith('UNO:')?`아두이노 ${s.slice(4)}`:/R[0-3]H\d+$/.test(s)?RAIL_NAMES[+/R([0-3])H/.exec(s)[1]]:'';};
  return `점퍼선: ${[w.from,w.to].map(label).filter(Boolean).join(' ↔ ')||'부품 사이'}`;
}
// Leg (or wire end) names for one step item, as the guide words them.
export function legNames(plan,item){
  // A jumper wire's two ends are alike: each by where it goes.
  if(item.kind==='wire')return [item.wire.from,item.wire.to].map(e=>{const s=String(e);return s.startsWith('UNO:')?`아두이노 ${s.slice(4)} 끝`:/R[0-3]H\d+$/.test(s)?`${RAIL_NAMES[+/R([0-3])H/.exec(s)[1]]} 끝`:`${s.replace(/^B\d+:/,'')} 끝`;});
  const board=boardProfile(boardProfileId(plan));geometry=a=>hole(String(a).replace(/^B\d+:/,''),board);
  return item.component.terminals.map((t,i)=>legName(item.component,t,i));
}
// Which items each step holds, in assembly order: one step per phase; inside
// the small-parts phase devices come before their supporting parts, so a
// resistor can point at its LED. Computed from the original plan so the
// steps stay the same while the actual layout drifts.
export function stepGroups(plan){
  const isIo=i=>i.kind==='part'&&['input','output'].includes(catalogById[partType(i.component)]?.role)?1:0;
  // Supporting parts follow their devices' order (the green LED's resistor first if the green LED was).
  const owner=new Map(deviceGroups(plan).flatMap(g=>g.parts.map(id=>[id,g.id])));
  return assemblyStages(plan).stages.map(stage=>{
    const devices=stage.items.filter(isIo).map(i=>i.id),rank=i=>{const k=devices.indexOf(owner.get(i.id));return k<0?devices.length:k;};
    const items=stage.id==='tall-thin'?[...stage.items].sort((a,b)=>isIo(b)-isIo(a)||(isIo(a)?0:rank(a)-rank(b))):stage.items;
    return {id:stage.id,title:stage.title,captureHint:stage.captureHint,ids:items.map(i=>i.id)};
  });
}
// Which way round a part goes, for parts whose legs are not interchangeable:
// short lines, each with the colour of the board dot it points to (the same
// dots the board draws: red +, black −, grey signal, the RGB channels).
// Only what the board drawing cannot show is listed: which physical leg is
// the long one (LED, capacitor, RGB LED), the band (diode) and the TMP36's
// flat face (the board marks that side, ▲). Holes, wire ends and the way a
// module or potentiometer sits are in the drawing.
const DOT={red:'#dc2626',black:'#111827',grey:'#64748b'};
export function orientOf(plan,c){
  // Rows of [leg, dot colour, role] (the dot beside the role is the board's hole
  // colour, so the role needs no colour word). Colour null: the ▲ mark, turned
  // to `side`. A single string: a caption line.
  const type=partType(c),leg=label=>c.terminals.find(t=>t.label===label);
  // Legs by their hole (J26) and pin name, never by where they sit on the part
  // (left, middle and right depend on which way you look at it).
  const holeName=t=>String(t.hole).replace(/^B\d+:/,''),byLabel=rows=>c.mount==='external'?rows.map(([l,color])=>[roleName(l)+' 다리',color,legRole(plan,c,l)]):rows.filter(([l])=>leg(l)).map(([l,color])=>[holeName(leg(l)),color,legRole(plan,c,l)]);
  if(type?.startsWith('led-'))return [['긴 다리',DOT.red,'+'],['짧은 다리',DOT.black,'−']];
  if(type==='diode')return [['띠 쪽 다리',DOT.black,'K (−)'],['띠 없는 다리',DOT.red,'A (+)']];
  if(type==='capacitor')return [['긴 다리',DOT.red,'+'],['띠 쪽 다리',DOT.black,'−']];
  // A module has no long leg: its pins, left to right with the LED facing you
  // (towards the bottom of the drawing, where its LED is drawn).
  if(type==='rgb-led-module'&&c.mount!=='external')return [];
  if(type==='rgb-led-module'&&geometry&&c.terminals.length>1){
    const at=t=>geometry(t.hole),ts=[...c.terminals],flat=Math.abs(at(ts[0]).y-at(ts.at(-1)).y)<Math.abs(at(ts[0]).x-at(ts.at(-1)).x);
    ts.sort((a,b)=>flat?at(a).x-at(b).x:at(b).y-at(a).y);
    const name=t=>t.label==='COM'?`공통(${c.variant==='anode'?'+':'−'})`:t.label;
    return ts.map(t=>[holeName(t),legColor(plan,c,t)||DOT.grey,name(t)]);
  }
  if(['rgb-led','rgb-led-module'].includes(type)){const com=leg('COM'),color=com&&legColor(plan,c,com);
    return [['가장 긴 다리',color||DOT.grey,'공통'],['나머지 다리','#e5484d','R, G, B']];}
  // Seen from the knob (legs down): left GND, right VCC, so turning clockwise
  // raises the reading. On the board the front faces the ▲ mark; an external
  // potentiometer only needs the leg order.
  const side=(left,right)=>geometry&&facingSide(c,geometry,left,right);
  if(type==='potentiometer')return c.mount==='external'?byLabel([['GND',DOT.black],['WIPER',DOT.grey],['VCC',DOT.red]]):[];
  // The I2C LCD's four pins on the left of its back module, from the top
  // with the 16-pin header at the top of the screen.
  // The I2C module's pins carry their names (GND, VCC, SDA, SCL): nothing to turn.
  if(type==='lcd1602-i2c')return [];
  if(type==='tmp36')return [['평평한 면',null,'표시 방향',side()],...(c.mount==='external'?byLabel([['VCC',DOT.red],['OUT',DOT.grey],['GND',DOT.black]]):[])];
  return [];
}
// A warning for the steps people often get wrong, as one
// line under the part. Lines by their column number only: the lettered rows
// of one column are not all joined (A~E and F~J are apart).
const BAND_NAMES=['검정','갈색','빨강','주황','노랑','초록','파랑','보라','회색','흰색'];
// All four bands as drawn and as on the part: with three of the four, a
// beginner is unsure what the gold one is and whether the part is right.
function bandNames(value){
  const v=Number(value);if(!(v>0))return null;
  let e=Math.floor(Math.log10(v))-1,d=Math.round(v/10**e);if(d>=100){d=Math.round(d/10);e++;}
  const digits=String(d).padStart(2,'0');
  return [BAND_NAMES[+digits[0]],BAND_NAMES[+digits[1]],e>=0&&e<=9?BAND_NAMES[e]:'금색','금색'];
}
export function warnOf(plan,c){
  if(c.mount==='external')return '';
  const type=partType(c),column=t=>/(\d+)$/.exec(String(t?.hole||''))?.[1];
  // The drawing marks the long leg's hole with a red dot (it shows no column numbers).
  if(type?.startsWith('led-'))return c.terminals.some(t=>t.label==='A')?'긴 다리(+)를 회로도의 빨간 점에 꽂습니다. 반대로 꽂으면 켜지지 않습니다.':'';
  if(type==='resistor'){const b=bandNames(c.value);return b?`${ohms(c.value)} 저항의 띠는 ${b.join(', ')} 순서입니다. 어느 쪽으로 꽂아도 됩니다.`:'';}
  // A tact switch has no line: which way its legs face reads off the drawing,
  // and a sentence about it is hard to follow.
  return '';
}
// The side a part's front (knob, flat face) must face so that, seen from
// the front, the `left` leg is on the viewer's left.
export function facingSide(c,at,left='VCC',right='GND'){
  const l=c.terminals.find(t=>t.label===left),r=c.terminals.find(t=>t.label===right);if(!l||!r)return null;
  const a=at(l.hole),b=at(r.hole);
  return Math.abs(a.y-b.y)<Math.abs(a.x-b.x)?(a.x<b.x?'bottom':'top'):(a.y>b.y?'right':'left');
}
// groups: stepGroups of the original plan (default: of this plan).
export function assemblySteps(plan,{groups=stepGroups(plan)}={}){
  const {stages,unmapped}=assemblyStages(plan),board=boardProfile(boardProfileId(plan)),steps=[],placed=[];
  const busOf=a=>{const s=String(a);return s.startsWith('UNO:')?s:hole(s.replace(/^B\d+:/,''),board).bus;};
  geometry=a=>hole(String(a).replace(/^B\d+:/,''),board);
  // Parts with the same name (two 220Ω resistors) are named after the device they serve.
  const owner=new Map(deviceGroups(plan).flatMap(g=>g.parts.filter(id=>id!==g.id).map(id=>[id,g.name])));
  const counts=new Map();for(const c of plan.components)counts.set(displayName(c),(counts.get(displayName(c))||0)+1);
  const nameOf=c=>counts.get(displayName(c))>1&&owner.has(c.id)?`${owner.get(c.id)} ${displayName(c)}`:displayName(c);
  const byId=new Map(stages.flatMap(stage=>stage.items.map(item=>[item.id,{stage,item}])));
  // One short line per part or wire, pointing only at what is already placed
  // (the step title carries the verb; the board shows the rest):
  // "초록 LED 저항 220Ω: 한 다리는 초록 LED + 줄에", "아두이노 D2 ↔ 초록 LED 저항 220Ω 한쪽 줄".
  // The same facts as rows for the step list: [label, where] pairs under the name.
  const guides=new Map();
  const sentence=item=>{
    if(item.kind==='part'){
      const c=item.component,name=nameOf(c),legs=c.terminals.map((t,i)=>({leg:legName(c,t,i),where:placeOf(t.hole,placed,busOf)}));
      const straddle=c.terminals.length===4&&['pushbutton','button'].includes(partType(c)),refs=legs.filter(l=>l.where!=='빈 줄');

      const notes=[];
      const rows=[];
      if(c.mount==='external'){notes.push('외장 연결');rows.push(['연결','외장 부품']);}
      if(straddle&&!refs.length){notes.push('E줄과 F줄 사이 홈에 걸쳐서');rows.push(['위치','E줄과 F줄 사이 홈에 걸쳐서']);}
      for(const r of refs){const leg=/단자$/.test(r.leg)?r.leg:shortLeg(r.leg)+' 다리';notes.push(`${josa(leg,['은','는'])} ${r.where}에`);rows.push([leg,r.where]);}
      guides.set(item.id,{name,rows,orient:orientOf(plan,c),warn:warnOf(plan,c)});
      // A resistor with one leg on the LED's row: its free leg is "반대쪽".
      c.terminals.forEach((t,i)=>placed.push({bus:busOf(t.hole),owner:name,leg:legs[i].leg}));
      return notes.length?name+': '+notes.join(', '):name;
    }
    const w=item.wire,[a,b]=[w.from,w.to].map(e=>placeOf(e,placed,busOf));
    for(const e of [w.from,w.to])if(!String(e).startsWith('UNO:'))placed.push({bus:busOf(e),owner:'점퍼선',leg:'끝',wire:true});
    // Titled by one end (아두이노 D3 점퍼선, 가변저항 GND 점퍼선), so the row only
    // names the other: the Arduino end first, then a part's row, then a rail.
    const rank=p=>/^아두이노 /.test(p)?0:/레일$/.test(p)?2:/^(빈 줄|점퍼선 )/.test(p)?3:1;
    const [near,far]=rank(a)<=rank(b)?[a,b]:[b,a],title=/^(빈 줄|점퍼선 )/.test(near)?'점퍼선':`${near.replace(/ 줄$/,'')} 점퍼선`;
    // The title names one end; the row says where the wire goes (연결 위치).
    guides.set(item.id,{name:title,rows:title==='점퍼선'?[['연결 위치',far],['연결 위치',near]]:[['연결 위치',far]]});
    return `${a} ↔ ${b}`;
  };
  for(const g of groups){
    const entries=g.ids.map(id=>byId.get(id)).filter(Boolean);if(!entries.length)continue;
    const items=entries.map(e=>e.item),lines=items.map(sentence);
    steps.push({id:g.id,title:g.title,description:lines.join(' '),lines,guides:items.map(i=>guides.get(i.id)),captureHint:g.captureHint,items,sections:[{id:g.id,title:null,items}],targetIds:items.map(i=>i.id),index:steps.length});
  }
  return {stages:steps,unmapped};
}
