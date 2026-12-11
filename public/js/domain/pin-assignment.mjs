import {validateCircuit} from './general-plan.mjs';
import {uid} from './circuit.mjs';
import {UNO_PWM as PWM} from './arduino-board.mjs';
// UNO profiles: https://support.arduino.cc/hc/en-us/articles/9350537961500
export function pinChoices(draft,from){
 if(!draft||!['uno-r3','uno-r4-wifi'].includes(draft.board)||!/^UNO:[DA]\d+$/.test(from))return [];
 const first=draft.nets.find(n=>n.endpoints.includes(from));if(!first)return [];
 const seen=new Set(),queue=[first],parts=new Set();
 while(queue.length){const n=queue.shift();if(seen.has(n.id))continue;seen.add(n.id);if(n.endpoints.some(e=>/^UNO:(GND|5V|3V3)$/.test(e)))continue;
  for(const ep of n.endpoints){const p=draft.parts.find(p=>ep.startsWith(p.id+':'));if(!p)continue;if(p.catalogId==='resistor'){for(const next of draft.nets.filter(n=>n.endpoints.some(e=>e.startsWith(p.id+':'))))queue.push(next);}else parts.add(p.catalogId);}
 }
 const analog=['potentiometer','phototransistor','ldr','tmp36'],digital=['pushbutton','tilt-switch','piezo','servo','rgb-led','rgb-led-module'];
 if(!parts.size||[...parts].some(t=>!analog.includes(t)&&!digital.includes(t)&&!t.startsWith('led-')))return [];
 const input=[...parts].some(t=>analog.includes(t)),led=[...parts].some(t=>t.startsWith('led-')||['rgb-led','rgb-led-module'].includes(t));
 const pwm=led&&(parts.has('rgb-led')||parts.has('rgb-led-module')||/밝기|디밍|페이드|brightness|dimm|fade|PWM/i.test(draft.behavior));
 const interrupt=/인터럽트|interrupt/i.test(draft.behavior),taken=new Set(draft.nets.flatMap(n=>n.endpoints).filter(e=>e.startsWith('UNO:')&&e!==from));
 return [...Array.from({length:12},(_,i)=>'D'+(i+2)),...Array.from({length:6},(_,i)=>'A'+i)].map(pin=>{
  let reason=taken.has('UNO:'+pin)?'이미 사용 중':input&&!pin.startsWith('A')?'아날로그 입력 필요':!input&&from.startsWith('UNO:A')&&!pin.startsWith('A')?'아날로그 기능 유지':!input&&!from.startsWith('UNO:A')&&pin.startsWith('A')?'디지털 핀 사용':pwm&&!PWM.includes(pin)?'PWM 필요':interrupt&&!['D2','D3'].includes(pin)?'인터럽트 핀 필요':'';
  if(pwm&&draft.board==='uno-r3'&&draft.parts.some(p=>p.catalogId==='servo')&&['D9','D10'].includes(pin))reason='서보 타이머 사용';
  if(pwm&&draft.board==='uno-r3'&&draft.parts.some(p=>p.catalogId==='piezo')&&['D3','D11'].includes(pin))reason='부저 타이머 사용';
  return {pin,disabled:!!reason,reason};
 });
}
export function reassignPin(draft,plan,from,to){
 const choice=pinChoices(draft,from).find(x=>'UNO:'+x.pin===to);if(!choice||choice.disabled||from===to)throw Error('쓸 수 없는 핀입니다. 핀 배정과 기능을 확인해 주세요.');
 const next=structuredClone(draft);next.nets=next.nets.map(n=>({...n,endpoints:n.endpoints.map(e=>e===from?to:e)}));
 validateCircuit(next);
 // Changing a compatible Arduino pin does not change any breadboard socket.
 const changed=structuredClone(plan);changed.id=uid('plan');changed.revision=plan.revision+1;changed.nets=structuredClone(next.nets);
 for(const wire of changed.wires)for(const end of ['from','to'])if(wire[end]===from)wire[end]=to;
 for(const part of changed.components)for(const [key,pin] of Object.entries(part.pins||{}))if(pin===from.slice(4))part.pins[key]=to.slice(4);
 return {draft:next,plan:changed};
}
// Following the pin in use: the diagnosis found a device on another Arduino pin than the
// drawing's. Rather than asking the user to move the wire, the circuit takes the
// pin it is in: `from` becomes `to` (UNO:A0 → UNO:A1). When `to` is another device's
// pin, the two swap (the wires were crossed). No breadboard socket changes. Throws
// when a pin cannot do the device's job (an LED that dims on a pin with no PWM).
export function matchBoardPin(draft,plan,from,to){
  if(from===to)throw Error('같은 핀입니다.');
  const taken=draft.nets.some(n=>n.endpoints.includes(to));
  // Whether pin `pin` suits the device on `at`, the other pin of the pair left aside.
  const suits=(at,pin,aside)=>{const free={...draft,nets:draft.nets.map(n=>({...n,endpoints:n.endpoints.map(e=>e===aside?'UNO:-':e)}))};
    const c=pinChoices(free,at).find(x=>'UNO:'+x.pin===pin);return !!c&&!c.disabled;};
  if(!suits(from,to,to)||(taken&&!suits(to,from,from)))throw Error('쓸 수 없는 핀입니다. 핀 배정과 기능을 확인해 주세요.');
  const map=new Map([[from,to],...(taken?[[to,from]]:[])]),swap=e=>map.get(e)||e,bare=new Map([...map].map(([a,b])=>[a.slice(4),b.slice(4)]));
  const next=structuredClone(draft);next.nets=next.nets.map(n=>({...n,endpoints:n.endpoints.map(swap)}));validateCircuit(next);
  const changed=structuredClone(plan);changed.id=uid('plan');changed.revision=plan.revision+1;changed.nets=structuredClone(next.nets);
  for(const wire of changed.wires)for(const end of ['from','to'])wire[end]=swap(wire[end]);
  for(const part of changed.components)for(const [key,pin] of Object.entries(part.pins||{}))if(bare.has(pin))part.pins[key]=bare.get(pin);
  return {draft:next,plan:changed,moves:Object.fromEntries(bare),swapped:taken};
}
