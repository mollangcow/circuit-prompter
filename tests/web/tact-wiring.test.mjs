import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {generateGeneralPlan} from '../../public/js/domain/general-plan.mjs';
import {hole} from '../../public/js/domain/circuit.mjs';
import {catalogById} from '../../public/js/domain/catalog.mjs';
import {passOvers} from '../../public/js/domain/connection-placement.mjs';

// A tact switch's two legs across the groove (same column) are one contact
// set inside the switch; pressing joins the left set to the right one. So
// the two connections of a button must land on different sets: one wire on
// the left column's strips, one on the right's.
const traffic=JSON.parse(readFileSync(new URL('./traffic.fixture.json',import.meta.url)));
const pot={title:'mix',behavior:'t',board:'uno-r4-wifi',parts:[{id:'SW1',catalogId:'pushbutton',pinOrder:['A1','B1','A2','B2']},{id:'LED1',catalogId:'led-green',pinOrder:['A','K']},{id:'R1',catalogId:'resistor',value:'220',pinOrder:['1','2']},{id:'P1',catalogId:'potentiometer',pinOrder:['VCC','WIPER','GND']}],
  nets:[{id:'GND',endpoints:['SW1:B1','LED1:K','P1:GND','UNO:GND']},{id:'btn',endpoints:['SW1:A1','UNO:D2']},{id:'led',endpoints:['UNO:D3','R1:1']},{id:'la',endpoints:['R1:2','LED1:A']},{id:'vcc',endpoints:['P1:VCC','UNO:5V']},{id:'sig',endpoints:['P1:WIPER','UNO:A0']}]};

for(const [name,draft] of [['traffic light',traffic],['button, LED and potentiometer',pot]])
  test(`${name}: a button's two connections land on its two contact sets`,()=>{
    const plan=generateGeneralPlan(draft),at=a=>hole(a.split(':')[1]);
    for(const sw of plan.components.filter(c=>c.type==='pushbutton')){
      const setOf=new Map(catalogById.pushbutton.internal.flatMap((group,i)=>group.map(label=>[at(sw.terminals.find(t=>t.label===label).hole).bus,i])));
      const netsBySet=new Map();
      for(const w of plan.wires)for(const e of [w.from,w.to]){if(!/^B1:[A-J]/.test(e))continue;const set=setOf.get(at(e).bus);if(set===undefined)continue;
        if(!netsBySet.has(set))netsBySet.set(set,new Set());netsBySet.get(set).add(w.net);}
      assert.equal(netsBySet.size,2,'a wire on each side');
      const [a,b]=[...netsBySet.values()];for(const net of a)assert.ok(!b.has(net),'the two sides carry different nets');
    }
    assert.equal(passOvers(plan),0,'no wire runs over an end, a leg or under a part');
  });
