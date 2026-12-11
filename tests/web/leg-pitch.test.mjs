import test from 'node:test';
import assert from 'node:assert/strict';
import {CATALOG} from '../../public/js/domain/catalog.mjs';
import {partFootprint} from '../../public/js/domain/general-plan.mjs';
import {withBoardProfile} from '../../public/js/domain/board-profile.mjs';

// Holes from each leg to the next along the row, as the parts are plugged in.
// The kit's 10kΩ potentiometer has its legs 5 mm apart (one empty hole
// between); LEDs and resistors are bent out to three holes; the piezo's legs
// are three holes apart under the buzzer; other parts sit on the 2.54 mm grid.
const EXPECTED={potentiometer:[2,2],'led-red':[3],resistor:[3],piezo:[3],diode:[3],'rgb-led':[1,1,1],'rgb-led-module':[1,1,1],tmp36:[1,1],phototransistor:[1],ldr:[1],'tilt-switch':[1],capacitor:[1],irf520:[1,1]};
test('each part plugs in with its real leg spacing',()=>withBoardProfile('measured-830-v1',()=>{
  for(const [id,gaps] of Object.entries(EXPECTED)){
    const cat=CATALOG.find(c=>c.id===id),{terminals}=partFootprint({id:'P',catalogId:id,pinOrder:cat.pins,variant:'cathode'},{board:1,col:5,row:'H'});
    const cols=terminals.map(t=>+/(\d+)$/.exec(t.hole)[1]).sort((a,b)=>a-b);
    assert.deepEqual(cols.slice(1).map((c,i)=>c-cols[i]),gaps,id);
  }
}));
