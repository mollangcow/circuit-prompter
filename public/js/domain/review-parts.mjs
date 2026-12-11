import {catalogById,diagram,boardDiagram,breadboardIcon,jumperIcon} from './catalog.mjs';
import {groupParts} from './part-colors.mjs';
import {esc} from './circuit.mjs';

const family=part=>part.catalogId?.startsWith('led-')?'led':part.catalogId;
const names={led:'LED',pushbutton:'택트 스위치',resistor:'저항'};
const aliases={led:/LED|발광\s*다이오드/i,pushbutton:/택트|스위치|버튼/i,resistor:/저항/i,'rgb-led':/RGB|LED/i,'rgb-led-module':/RGB|LED/i};
export function reviewPartGroups(draft){
  const groups=new Map();
  for(const entries of groupParts(draft.parts||[])){
    const part=entries[0].part,key=family(part);
    if(!groups.has(key))groups.set(key,{key,title:names[key]||catalogById[key]?.name||part.name,items:[],notes:[]});
    groups.get(key).items.push({part,count:entries.length,purposes:[...new Set(entries.map(e=>e.part.purpose?.trim()).filter(Boolean))]});
  }
  // Attach each note to its first named component family, rather than repeating
  // LED/resistor or switch/resistor wiring notes in several footers.
  for(const note of [...new Set((draft.notes||[]).filter(n=>typeof n==='string'&&n.trim()))]){
    let target,first=Infinity;
    for(const group of groups.values()){
      const match=aliases[group.key]?.exec(note);
      const indices=[match?.index??-1,...group.items.map(({part})=>note.indexOf(catalogById[part.catalogId]?.name||part.name||'\u0000'))].filter(i=>i>=0);
      const index=indices.length?Math.min(...indices):Infinity;
      if(index<first){first=index;target=group;}
    }
    if(target)target.notes.push(note);
  }
  return [...groups.values()];
}
export function renderReviewParts(draft){
  return `<div class="cp2-review-parts">${reviewPartGroups(draft).map(group=>`<section class="cp2-review-part-group" aria-label="${esc(group.title)}"><h4>${esc(group.title)}</h4><ul class="cp2-review-part-list">${group.items.map(({part,count,purposes})=>`<li class="cp2-review-part-row">${diagram(part.catalogId)}<div><strong>${esc(catalogById[part.catalogId]?.name||part.name)}${part.value?' '+esc(part.value)+(part.catalogId==='resistor'?' Ω':''):''}${count>1?' ×'+count:''}</strong>${purposes.length?`<p>${purposes.map(esc).join(', ')}</p>`:''}</div></li>`).join('')}</ul>${group.notes.length?`<footer class="cp2-review-part-footer"><ul>${group.notes.map(note=>`<li>${esc(note)}</li>`).join('')}</ul></footer>`:''}</section>`).join('')}</div>`;
}

// The circuit review: what the circuit is built from, as one even grid of tiles
// (picture on the left, name, a ×count chip): the board, the breadboard, then
// each part. Same specification counts once ("저항 330Ω ×3").
const ohms=v=>{const n=Number(v);return n>=1000?(n/1000).toString().replace(/\.0$/,'')+'kΩ':n+'Ω';};
// Every tile carries its count as a chip right after the name (×1, ×3).
const tile=(art,name,count,use='')=>`<li><span class="cp2-review-chip-art">${art}</span>${use?`<span class="cp2-review-chip-text"><span class="cp2-review-chip-name">${esc(name)}</span><small class="cp2-review-chip-use">${esc(use)}</small></span>`:`<span class="cp2-review-chip-name">${esc(name)}</span>`}<b class="cp2-review-qty">×${count}</b></li>`;
// Jumper wires the laid-out circuit needs, by the ends they must have. Arduino
// headers, breadboard holes and a servo's plug are sockets, so the end that goes
// in is 수 (male). A bare leg or header pin of a part set beside the board
// (an LCD) takes a 암 (female) end. Parts that come with
// their own leads (DC motor, battery) plug straight in and need no jumper.
const PART_END={servo:'socket','dc-motor':'lead',battery:'lead'};
export const JUMPER_KINDS=['수-수','암-수','암-암'];
export function jumperCounts(plan){
  const counts=Object.fromEntries(JUMPER_KINDS.map(k=>[k,0]));if(!plan)return counts;
  const kind=ends=>{const female=ends.filter(e=>e==='pin').length;return female===2?'암-암':female===1?'암-수':'수-수';};
  // Planned wires run between the Arduino header and breadboard holes.
  for(const w of plan.wires||[])counts[kind([w.from,w.to].map(e=>/^(UNO|B\d+):/.test(String(e))?'socket':'pin'))]++;
  // An external part is wired from each of its terminals to its marked hole.
  for(const c of plan.components||[]){if(c.mount!=='external')continue;const end=PART_END[c.type]||'pin';if(end==='lead')continue;counts[kind([end,'socket'])]+=c.terminals?.length||0;}
  return counts;
}
// The review's part list in four groups, each shown only when it has parts:
// 보드 (the Arduino and the breadboard everything sits on), 입력장치 and
// 출력장치 (by the catalog role), and 보조부품 for parts that only support the
// others (resistors, diodes, driver chips, a battery) and the jumper wires.
export const REVIEW_GROUPS=['보드','입력장치','출력장치','보조부품'];
// What each support part is for, shown under it and read from the circuit's connections: the input/output parts each one shares a signal net with (not 5V or GND).
// 저항 with an LED: it keeps the LED from burning out; with a 조도센서 (or another analog sensor):
// it lets the Arduino read the sensor; with a 택트 스위치: it keeps the switch's signal steady.
const SUPPLY=/^UNO:(GND\d*|5V|3V3|3\.3V|VIN)$/;
const shortName=id=>(catalogById[id]?.name||id).replace(' 단색 LED',' LED').replace(/\s*\(.*\)$/,'');
export function supportUse(draft,entries){
  const nets=draft.nets||[],parts=draft.parts||[],io=id=>['input','output'].includes(catalogById[parts.find(p=>p.id===id)?.catalogId]?.role);
  const served=new Map();
  for(const {part} of entries)for(const n of nets){if(!n.endpoints.some(e=>e.startsWith(part.id+':'))||n.endpoints.some(e=>SUPPLY.test(e)))continue;
    for(const e of n.endpoints){const id=e.split(':')[0];if(id!==part.id&&io(id)){const c=parts.find(p=>p.id===id).catalogId;served.set(c,(served.get(c)||0)+1);}}}
  const ids=[...served.keys()];if(!ids.length)return '';
  const leds=ids.filter(id=>id.startsWith('led-')||id.startsWith('rgb-led')),sensors=ids.filter(id=>['ldr','phototransistor','tmp36'].includes(id)),switches=ids.filter(id=>['pushbutton','tilt-switch'].includes(id));
  const list=xs=>xs.map(shortName).join(', ');
  if(leds.length&&leds.length===ids.length)return `${list(leds)}가 타지 않게 보호`;
  if(sensors.length&&sensors.length===ids.length)return `${list(sensors)} 값을 읽는 데 씀`;
  if(switches.length&&switches.length===ids.length)return `${list(switches)} 신호를 안정되게 유지`;
  return `${list(ids)}에 연결`;
}
const groupOf=id=>({input:'입력장치',output:'출력장치'})[catalogById[id]?.role]||'보조부품';
export function reviewPartSections(draft,boardName='',plan=null){
  const sections=Object.fromEntries(REVIEW_GROUPS.map(g=>[g,[]]));
  if(boardName)sections['보드'].push(tile(boardDiagram(boardName),boardName.replace(/^Arduino /,''),1),tile(breadboardIcon(),'브레드보드',1));
  for(const entries of groupParts(draft.parts||[])){const part=entries[0].part,id=part.catalogId;
    const name=id==='resistor'&&part.value?`저항 ${ohms(part.value)}`:(catalogById[id]?.name||part.name||id).replace(' 단색 LED',' LED');
    const group=groupOf(id);sections[group].push(tile(diagram(id),name,entries.length,group==='보조부품'?supportUse(draft,entries):''));}
  const counts=plan?.counts||jumperCounts(plan);   // (a saved 회로 계획 card keeps only its counts)
  for(const k of JUMPER_KINDS)if(counts[k])sections['보조부품'].push(tile(jumperIcon(k),`점퍼선 (${k})`,counts[k],k==='수-수'?'부품과 아두이노를 잇는 선':'브레드보드 밖 부품을 잇는 선'));
  return REVIEW_GROUPS.filter(g=>sections[g].length).map(g=>({title:g,tiles:sections[g]}));
}
export function reviewPartChips(draft,boardName='',plan=null){
  return `<div class="cp2-review-groups">${reviewPartSections(draft,boardName,plan).map(({title,tiles})=>`<section class="cp2-review-group" aria-label="${esc(title)}"><h5 class="cp2-review-group-title">${esc(title)}</h5><ul class="cp2-review-chips${title==='보조부품'?' is-support':''}">${tiles.join('')}</ul></section>`).join('')}</div>`;
}
