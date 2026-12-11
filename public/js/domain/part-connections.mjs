import {POWER_ENDPOINT} from './board-endpoints.mjs';
import {catalogById} from './catalog.mjs';

// Follow signal connections through passive parts, never through a shared supply rail.
export function connectedDevices(part,plan){
  const byId=new Map(plan.components.map((p,index)=>[p.id,{part:p,index}]));
  const nets=(plan.nets||[]).filter(n=>!n.endpoints.some(e=>POWER_ENDPOINT.test(e)));
  const seen=new Set([part.id]),pending=[part.id],devices=new Map();
  while(pending.length){
    const id=pending.pop();
    for(const net of nets.filter(n=>n.endpoints.some(e=>e.split(':')[0]===id))){
      for(const endpoint of net.endpoints){
        const next=endpoint.split(':')[0],entry=byId.get(next);
        if(!entry||seen.has(next))continue;
        seen.add(next);
        const type=entry.part.catalogId||({button:'pushbutton',rgb:'rgb-led'})[entry.part.type]||entry.part.type;
        if(catalogById[type]?.role)devices.set(next,entry);
        else if(['resistor','capacitor','diode'].includes(type))pending.push(next);
      }
    }
  }
  return [...devices.values()].sort((a,b)=>a.index-b.index);
}
