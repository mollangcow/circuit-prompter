// What a beginner can find: a leg is named by its job (전원, 신호, GND) and,
// where it goes to the board, by the pin name printed on the board (5V, A0,
// 3). Datasheet labels such as VCC, WIPER or OUT are printed on neither the
// part nor the board, so they are never shown.
import {SUPPLY_ENDPOINT,GROUND_ENDPOINT,SIGNAL_ENDPOINT} from './board-endpoints.mjs';
const ROLE={VCC:'전원',WIPER:'신호',OUT:'신호',SIGNAL:'신호',GND:'GND'};
export const roleName=label=>ROLE[label]||label;
// "전원 (5V)", "신호 (A0)", "GND".
export function legRole(plan,c,label){
  const ends=(plan?.nets||[]).find(n=>n.endpoints.includes(c.id+':'+label))?.endpoints||[];
  const printed=e=>{const pin=String(e).split(':')[1];return pin==='3V3'?'3.3V':pin;};
  if(label==='GND'||ends.some(e=>GROUND_ENDPOINT.test(e)))return 'GND';
  if(!ROLE[label])return label;
  const supply=ends.find(e=>SUPPLY_ENDPOINT.test(e));if(supply)return `전원 (${printed(supply)})`;
  const signal=ends.find(e=>SIGNAL_ENDPOINT.test(e))||(c.pins?.[label]?'UNO:'+c.pins[label]:null);
  return signal?`${ROLE[label]} (${printed(signal)})`:ROLE[label];
}
