import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {connectedDevices} from '../../public/js/domain/part-connections.mjs';
test('passive device associations exclude shared power and ground',()=>{
 const draft=JSON.parse(readFileSync(new URL('./actual-pulldown.fixture.json',import.meta.url)));
 const plan={components:draft.parts,nets:draft.nets};
 for(const [resistor,device] of [['r1','led1'],['r4','led4'],['r_btn1','btn1'],['r_btn2','btn2']])assert.deepEqual(connectedDevices(plan.components.find(p=>p.id===resistor),plan).map(e=>e.part.id),[device]);
});
