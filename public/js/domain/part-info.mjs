import {legRole} from './leg-roles.mjs';
import {SUPPLY_ENDPOINT} from './board-endpoints.mjs';
import {catalogById,diagram,resistorSvg} from './catalog.mjs';
import {deviceLabel,isDevice} from './board-groups.mjs';
import {shortPlace} from './assembly-state.mjs';
import {legColor} from './assembly-guide.mjs';
import {esc} from './circuit.mjs';

// Hover cards on the circuit page: a device group shows its name; a
// single part shows its value or colour bands and where each leg goes (the
// Arduino pin is left out: the board draws that wire). Both start with the
// part's drawing.
const partType=c=>({rgb:'rgb-led',button:'pushbutton'})[c.type]||c.type||c.catalogId;
const BANDS=['검정','갈색','빨강','주황','노랑','초록','파랑','보라','회색','흰색'];
export const BAND_COLORS={검정:'#1f2329',갈색:'#8b5a2b',빨강:'#d93b3b',주황:'#f08a24',노랑:'#f2cf2e',초록:'#3a9d5d',파랑:'#3b6fd8',보라:'#8a52c9',회색:'#8a9099',흰색:'#ffffff',금색:'#c9a227'};
export function resistorBands(value){
  const v=Math.round(Number(value));if(!(v>=10))return null;
  const digits=String(v),exp=digits.length-2;if(/[^0]/.test(digits.slice(2)))return null;
  return [BANDS[+digits[0]],BANDS[+digits[1]],BANDS[exp],'금색'];
}
// The catalog resistor drawing, with this resistor's own four bands.
const resistorArt=bands=>resistorSvg(bands.map(b=>BAND_COLORS[b]),' aria-hidden="true"');
const art=(type,c,variant)=>{const bands=type==='resistor'&&resistorBands(c.value);const svg=bands?resistorArt(bands):diagram(type,{variant});return svg?`<span class="cp22-tip-art">${svg}</span>`:'';};
const head=(type,c,role,variant)=>`<div class="cp22-tip-head">${art(type,c,variant)}<div><strong>${esc(partTitle(c))}</strong>${role?`<span class="cp22-tip-role">${esc(role)}</span>`:''}</div></div>`;
// Group hover: the device's drawing and name.
export const deviceCardHtml=c=>head(partType(c),c,'');
const ohms=v=>{const n=Number(v);return n>=1000?(n/1000).toString().replace(/\.0$/,'')+'kΩ':n+'Ω';};
const LEG_NAME={A:'+ 긴 다리',K:'− 짧은 다리','+':'+','-':'−',COM:'공통',R:'R',G:'G',B:'B',C:'C',E:'E'};
export function partTitle(c){
  const type=partType(c);
  if(type==='resistor')return `저항 ${c.value?ohms(c.value):''}`.trim();
  return isDevice(c)?deviceLabel(c):catalogById[type]?.name||c.name||type;
}
export function partInfoHtml(plan,c){
  const type=partType(c),cat=catalogById[type],rows=[];
  const role=cat?.role==='input'?'입력장치':cat?.role==='output'?'출력장치':'보조부품(자동 배치)';
  if(type==='resistor'){const bands=resistorBands(c.value);if(bands)rows.push(['색띠',bands.map(b=>`<span class="cp22-band"><i style="background:${BAND_COLORS[b]}"></i>${esc(b)}</span>`).join(''),true]);}
  if(type==='diode')rows.push(['방향','띠 쪽이 −(K)']);
  const plainLegs=['resistor','pushbutton','button','ldr','tilt-switch'].includes(type);
  // One line per leg, its dot coloured like the leg on the board (red +, black −, R/G/B).
  // Dot, name and hole sit in grid columns so the holes line up.
  const legs=c.terminals.map(t=>{const color=legColor(plan,c,t);return `<i${color?` style="background:${color}"`:''}></i><span>${plainLegs?'':esc(LEG_NAME[t.label]||legRole(plan,c,t.label))}</span><b>${esc(shortPlace(t.hole))}</b>`;});
  rows.push(['다리',legs.length>6?esc(c.terminals.map(t=>shortPlace(t.hole)).join(', ')):`<span class="cp22-tip-legs${plainLegs?' is-plain':''}">${legs.join('')}</span>`,true]);
  if(cat?.confirm)rows.push(['확인',cat.confirm]);
  // An RGB LED's common leg is drawn − or + as wired.
  const com=type==='rgb-led'&&(plan.nets||[]).find(n=>n.endpoints.includes(c.id+':COM'));
  const variant=type!=='rgb-led'?undefined:com?.endpoints.some(e=>SUPPLY_ENDPOINT.test(e))||plan.hardware?.polarity==='anode'?'anode':'cathode';
  return `${head(type,c,role,variant)}<dl>${rows.map(([k,v,html])=>`<dt>${esc(k)}</dt><dd>${html?v:esc(v)}</dd>`).join('')}</dl>`;
}
