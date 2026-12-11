import {COLOR_FIELDS,getDiagramColors} from './diagram-colors.mjs';
import {catalogById} from './catalog.mjs';
// Same catalog part and electrical specification share an identity and color.
export function partGroupKey(part){
  const type=part.catalogId||part.type;
  return [type,type==='resistor'?Number(part.value):part.value||'',part.variant||'',part.currentLimiting||''].join('|');
}
export function groupParts(components){
  const groups=new Map();
  for(const [index,part] of components.entries()){
    const key=partGroupKey(part);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push({part,index});
  }
  return [...groups.values()];
}
// Colour identity: an LED is drawn in its own light colour; every other part
// takes the next free palette colour, input/output devices before supporting
// parts. Stored colours are ignored, so older projects get the same palette.
// Red belongs to the power wires: a red LED's group (its wires and resistor)
// is pink, close to its light but never read as a power wire, and only its
// body stays red (partBodyColor). A white LED's group is a hueless gray.
const LIGHT={'led-red':'red','led-yellow':'amber','led-green':'green','led-blue':'blue'};
const OWN_COLOR={'led-red':'pink','led-yellow':'amber','led-green':'green','led-blue':'blue','led-white':'gray'};
const POOL=['violet','teal','orange','pink','blue','green','amber'];
// Pool colours that read as their neighbour on a thin wire; red is always
// taken by the power wires.
const NEAR={teal:'green',orange:'amber',pink:'red'};
const typeOf=p=>({rgb:'rgb-led',button:'pushbutton'})[p.type]||p.type||p.catalogId;
// Each input/output device has a colour of its own, even next to a part of
// the same kind (two tact switches), so its wires are never
// mixed up: another palette colour, or for an LED, whose colour is its light,
// a darker or lighter shade of that colour. Supporting parts (resistors…)
// keep one colour per specification; the board paints them in their
// device's colour anyway.
const SHADES=[0,-.3,.32,-.5,.5];
const shadeOf=(color,k)=>{const t=SHADES[k%SHADES.length];return t<0?mix(color,'#000000',-t):t>0?mix(color,'#ffffff',t):color;};
function mix(c,to,t){const h=v=>{const m=/^#([\da-f]{6})$/i.exec(String(v).trim());return m?[0,2,4].map(i=>parseInt(m[1].slice(i,i+2),16)):null;},a=h(c),b=h(to);if(!a||!b)return c;return '#'+a.map((v,i)=>Math.round(v+(b[i]-v)*t).toString(16).padStart(2,'0')).join('').toUpperCase();}
const isDevicePart=p=>!!OWN_COLOR[typeOf(p)]||['input','output'].includes(catalogById[typeOf(p)]?.role);
// One colour per device, one per supporting-part specification: {key, shade}
// (a palette field and how far it is shaded) or {hsl} past the palette.
function assignColors(components){
  const units=[];
  for(const group of groupParts(components)){
    if(isDevicePart(group[0].part))for(const entry of group)units.push([entry]);else units.push(group);
  }
  const rank=u=>{const t=typeOf(u[0].part);return OWN_COLOR[t]?0:isDevicePart(u[0].part)?1:2;};
  units.sort((a,b)=>rank(a)-rank(b)||a[0].index-b[0].index);
  const used=new Set(['red']),ownCount=new Map(),out=new Map();let extra=0;
  for(const unit of units){
    const own=OWN_COLOR[typeOf(unit[0].part)];let pick;
    if(own){const k=ownCount.get(own)||0;ownCount.set(own,k+1);
      // The first LED of a colour takes it; later ones a shade of it.
      pick=k===0&&!used.has(own)?{key:own,shade:0}:{key:own,shade:k||1};used.add(own);}
    else{const key=POOL.find(k=>!used.has(k)&&!used.has(NEAR[k]))||POOL.find(k=>!used.has(k));
      if(key){used.add(key);pick={key,shade:0};}else pick={hsl:`hsl(${(extra++*137.508)%360} 45% 50%)`};}
    for(const {index} of unit)out.set(index,pick);
  }
  return out;
}
const pickOf=(part,components)=>{const i=components.indexOf(part);return assignColors(components).get(i>=0?i:components.findIndex(c=>c===part||c.id&&c.id===part.id));};
export function partBaseColor(part,components){
  const pick=pickOf(part,components);if(!pick)return '#64748b';if(pick.hsl)return pick.hsl;
  const field=Object.fromEntries(COLOR_FIELDS.filter(([group])=>group==='parts').map(([,key,,value])=>[key,value]));
  return shadeOf(field[pick.key],pick.shade);
}

export function partColor(part,components){
  const pick=pickOf(part,components);if(!pick)return '#64748b';if(pick.hsl)return pick.hsl;
  return shadeOf(getDiagramColors()[pick.key],pick.shade);
}
// Fill of the part's own body: an LED shows its light colour even when its
// group colour differs.
export function partBodyColor(part,components){const own=LIGHT[typeOf(part)];return own?getDiagramColors()[own]:partColor(part,components);}
