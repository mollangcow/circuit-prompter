import {opaque} from './part-art.mjs';
import {hole,boardProfile,boardProfileId} from './board-profile.mjs';
import {catalogById} from './catalog.mjs';
import {deviceLabel} from './assembly-stages.mjs';
import {partColor} from './part-colors.mjs';
import {labelColor} from './diagram-colors.mjs';
import {POWER_ENDPOINT} from './board-endpoints.mjs';
import {wireKind} from './wire-style.mjs';

// Which supporting parts and jumper wires belong to each input/output device,
// so the editor can draw and highlight them as one unit.
const local=a=>String(a).replace(/^B\d+:/,'');
const partType=c=>({rgb:'rgb-led',button:'pushbutton'})[c.type]||c.type||c.catalogId;
export const isDevice=c=>['input','output'].includes(catalogById[partType(c)]?.role);
const supply=net=>!net||net.id==='GND'||net.endpoints.some(ep=>POWER_ENDPOINT.test(ep));

export function deviceGroups(plan){
  const board=boardProfile(boardProfileId(plan)),nets=plan.nets||[],byId=new Map(plan.components.map(c=>[c.id,c]));
  const netsOf=id=>nets.filter(n=>n.endpoints.some(ep=>ep.startsWith(id+':')));
  const busOf=a=>String(a).startsWith('UNO:')?null:hole(local(a),board).bus,rail=bus=>bus?.startsWith('rail:');
  const groups=plan.components.filter(isDevice).map(device=>{
    const parts=new Set([device.id]),groupNets=new Set(),queue=netsOf(device.id).filter(n=>!supply(n));
    while(queue.length){const net=queue.shift();if(groupNets.has(net.id))continue;groupNets.add(net.id);
      for(const ep of net.endpoints){const id=ep.split(':')[0],c=byId.get(id);if(!c||parts.has(id)||isDevice(c)||c.mount==='board')continue;parts.add(id);queue.push(...netsOf(id).filter(n=>!supply(n)));}}
    // Wires join by the strips they touch, independent of net names: start from
    // the members' strips and follow jumpers strip to strip. Rails are shared
    // supplies, so a chain never continues through a rail.
    const buses=new Set([...parts].flatMap(id=>byId.get(id).terminals.map(t=>hole(local(t.hole),board).bus))),wires=new Set();
    for(let grew=true;grew;){grew=false;
      for(const w of plan.wires||[]){if(wires.has(w.id))continue;const ends=[busOf(w.from),busOf(w.to)];
        if(!groupNets.has(w.net)&&!ends.some(b=>b&&!rail(b)&&buses.has(b)))continue;
        wires.add(w.id);grew=true;for(const b of ends)if(b&&!rail(b))buses.add(b);}}
    return {id:device.id,device,name:deviceLabel(device),parts:[...parts],wires:[...wires]};
  });
  // Arduino-to-rail supply wires belong to no group: they feed the rail, not a
  // device, and keep their power/GND colour.
  return groups;
}
export {deviceLabel};
// Text inside a supporting part's body: its value, or a one-letter kind.
export function partMark(c){
  const type=partType(c);
  if(type==='resistor'&&c.value){const v=Number(c.value);return v>=1000?(v/1000).toString().replace(/\.0$/,'')+'k':String(v);}
  return ({diode:'D',capacitor:'C',battery:'BAT'})[type]||'';
}

// Tags board drawing elements with their group (data-group) and paints each
// group's supporting parts, signal wires, wire ends and Arduino tags in the
// device colour (power and GND wires keep their colour; their ends are the group's). Wires shared by no device (e.g. Arduino GND to a rail) keep their
// signal/power colour. Used by the editor and the assembly modal.
export function tagGroups(svg,plan){
  const groups=deviceGroups(plan),board=boardProfile(boardProfileId(plan)),groupOf=new Map(),colorOf=new Map();
  for(const g of groups){colorOf.set(g.id,partColor(g.device,plan.components));for(const id of g.parts)groupOf.set('part:'+id,g.id);for(const id of g.wires)groupOf.set('wire:'+id,g.id);}
  for(const el of svg.querySelectorAll('[data-part]')){const c=plan.components.find(x=>x.id===el.dataset.part),gid=groupOf.get('part:'+c.id);if(!gid)continue;el.dataset.group=gid;
    if(!isDevice(c))for(const body of el.querySelectorAll(':scope>rect,:scope>.cp22-body-ext')){body.setAttribute('fill',opaque(colorOf.get(gid),.38));body.removeAttribute('fill-opacity');body.dataset.color=colorOf.get(gid);}}
  // A group's power and GND jumpers stay red and dark along the wire (one rule
  // for every supply wire); only their end dots below take the
  // group's colour, so it still shows which part they belong to. Signal
  // jumpers are the group's colour all along.
  const kindOf=new Map((plan.wires||[]).map(w=>[w.id,wireKind(plan,w)]));
  for(const el of svg.querySelectorAll('[data-wire]')){const gid=groupOf.get('wire:'+el.dataset.wire);if(gid){el.dataset.group=gid;if(kindOf.get(el.dataset.wire)==='data')el.setAttribute('stroke',colorOf.get(gid));}}
  for(const el of svg.querySelectorAll('[data-node-members]')){const gid=el.dataset.nodeMembers.split(' ').map(id=>groupOf.get('wire:'+id)||groupOf.get('part:'+id)).find(Boolean);if(gid){el.dataset.group=gid;el.setAttribute('stroke',colorOf.get(gid));}}
  // Wire end dots carry no ids; match them by hole position.
  const ends=new Map();for(const w of plan.wires)for(const a of [w.from,w.to]){if(String(a).startsWith('UNO:'))continue;const p=hole(local(a),board),gid=groupOf.get('wire:'+w.id);if(gid)ends.set(`${p.x},${p.y}`,gid);}
  for(const c of svg.querySelectorAll('.cp22-wire-end')){const gid=ends.get(`${c.getAttribute('cx')},${c.getAttribute('cy')}`);if(gid){c.dataset.group=gid;c.setAttribute('fill',colorOf.get(gid));}}
  for(const pin of svg.querySelectorAll('.cp2-external-pin')){const w=plan.wires.find(w=>w.from===pin.dataset.pin||w.to===pin.dataset.pin),gid=w&&groupOf.get('wire:'+w.id);if(!gid)continue;pin.dataset.group=gid;const color=colorOf.get(gid);
    // Uno header pins: pad and highlight take the colour, the pin name keeps its dark ink.
    if(pin.closest('.cp22-uno')){for(const r of pin.querySelectorAll('.cp22-pin-hit,.cp22-uno-pad'))r.setAttribute('fill',color);continue;}
    pin.querySelector('rect')?.setAttribute('fill',color);pin.querySelector('text')?.setAttribute('fill',labelColor(color));pin.querySelector('path')?.setAttribute('stroke',labelColor(color));}
  return {groups,colorOf};
}
