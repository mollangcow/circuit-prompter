// Pin change confirmation: after the board is built, a change that has to move
// some signals to other Arduino pins (e.g. LED brightness needs PWM pins) is
// asked first with the app's own card. 핀 변경 applies it with the parts where
// the user put them (only the jumper wires to the moved pins change); 지금 동작
// 유지 leaves the circuit and the code as they are.
import {catalogById} from './catalog.mjs';
import {displayName,josa} from './assembly-stages.mjs';

export const PIN_QUESTION='핀 변경';
export const PIN_MOVE='pin-move',PIN_KEEP='pin-keep';
export const PIN_KEEP_MESSAGE='지금 회로와 동작을 유지합니다.';

const role=c=>catalogById[c.catalogId||c.type]?.role;
const firstPin=pins=>Object.values(pins||{}).find(Boolean)||'';
// The input and output devices whose Arduino pin changed between two plans.
export function movedDevices(before,after){
  const old=new Map((before?.components||[]).map(c=>[c.id,c]));
  return (after?.components||[]).filter(c=>['input','output'].includes(role(c))).map(c=>{const o=old.get(c.id);
    if(!o||JSON.stringify(o.pins||{})===JSON.stringify(c.pins||{}))return null;
    return {id:c.id,name:displayName(c),from:firstPin(o.pins),to:firstPin(c.pins)};}).filter(Boolean);
}
// 으로 after a pin read with a final consonant: 0 (영), 3 (삼), 6 (육); 로 otherwise.
export function pinMoveCard(devices){
  const list=devices.map(d=>`${josa(d.name,['을','를'])} ${d.from}에서 ${d.to}${/[036]$/.test(d.to)?'으로':'로'}`).join(', ');
  return {question:PIN_QUESTION,subtitle:`${list} 옮겨야 합니다.`,options:[
    {id:PIN_MOVE,label:'핀 변경',description:'점퍼선을 옮기고 동작 코드를 새로 만듭니다'},
    {id:PIN_KEEP,label:'지금 동작 유지',description:'회로와 코드를 그대로 둡니다'}]};
}
// The chat reply's rule: the device pins as built and which of them can dim.
export const PWM_PINS=['D3','D5','D6','D9','D10','D11'];
export function builtPinsNote(plan){
  const devices=(plan?.components||[]).filter(c=>['input','output'].includes(role(c))).map(c=>`${displayName(c)} ${firstPin(c.pins)}`).filter(x=>!/ $/.test(x));
  return devices.join(', ');
}
