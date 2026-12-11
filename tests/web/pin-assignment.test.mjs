import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {generateGeneralPlan,planPlacements} from '../../public/js/domain/general-plan.mjs';
import {pinChoices,reassignPin} from '../../public/js/domain/pin-assignment.mjs';
import {renderBoard,beginnerSteps} from '../../public/js/domain/assembly-guide.mjs';
import {routeWires} from '../../public/js/domain/wire-routing.mjs';
const draft=()=>JSON.parse(readFileSync(new URL('./traffic.fixture.json',import.meta.url)));
test('pin changes reject occupied, power and reserved destinations',()=>{
 const d=draft(),p=generateGeneralPlan(d);
 for(const to of ['UNO:D2','UNO:D4','UNO:D0','UNO:5V','UNO:GND','UNO:A0'])assert.throws(()=>reassignPin(d,p,'UNO:D3',to));
 assert.deepEqual(pinChoices(d,'UNO:GND'),[]);
 const before=JSON.stringify(d),next=reassignPin(d,p,'UNO:D3','UNO:D6');assert.equal(JSON.stringify(d),before);assert.deepEqual(planPlacements(next.plan),planPlacements(p));assert.equal(next.plan.components.find(c=>c.id==='LED0').pins.A,'D6');assert.ok(!next.plan.nets.some(n=>n.endpoints.includes('UNO:D3')));assert.equal(next.plan.revision,p.revision+1);
 assert.deepEqual(next.plan.components.map(c=>c.terminals),p.components.map(c=>c.terminals));
 assert.deepEqual(next.plan.wires,p.wires.map(w=>({...w,from:w.from==='UNO:D3'?'UNO:D6':w.from,to:w.to==='UNO:D3'?'UNO:D6':w.to})));
 // Other wires keep both ends (their header stubs may restack); the
 // reassigned wire ends on the D6 header pin of the Uno.
 const changed=p.wires.find(w=>w.from==='UNO:D3'||w.to==='UNO:D3').id,keep=routes=>routes.filter(r=>r.id!==changed).map(r=>[r.points[0],r.points.at(-1)]);
 assert.deepEqual(keep(routeWires(next.plan)),keep(routeWires(p)));assert.equal(routeWires(next.plan).find(r=>r.id===changed).unoPin.label,'D6');
});
test('analog sensor reassignment stays analog and rejects occupied inputs',()=>{
 const d={board:'uno-r3',behavior:'온도 측정',parts:[{id:'T',catalogId:'tmp36'}],nets:[{id:'g',endpoints:['T:GND','UNO:GND']},{id:'v',endpoints:['T:VCC','UNO:5V']},{id:'s',endpoints:['T:OUT','UNO:A0']},{id:'used',endpoints:['UNO:A1','X:1']}]};
 const choices=pinChoices(d,'UNO:A0');assert.ok(choices.find(c=>c.pin==='D6').disabled);assert.ok(choices.find(c=>c.pin==='A1').disabled);assert.equal(choices.find(c=>c.pin==='A2').disabled,false);
});
test('unselected wire labels and sockets dim together with their paths',()=>{
 const p=generateGeneralPlan(draft()),step=beginnerSteps(p).find(s=>s.kind==='wire'),svg=renderBoard(p,1,{connections:true,step});
 assert.match(svg,/class="cp2-external-pin"[^>]* opacity=".22"/);assert.match(svg,/<circle class="cp22-wire-end" opacity=".22"/);assert.match(svg,/class="cp2-external-pin"[^>]* opacity="1"/);
});

test('identical on/off LEDs have the same capabilities regardless of original PWM pin',()=>{
 const d=JSON.parse(readFileSync(new URL('./actual-pulldown.fixture.json',import.meta.url)));
 const choices=['D4','D5','D6','D7'].map(pin=>pinChoices(d,'UNO:'+pin));
 for(const list of choices){assert.equal(list.find(c=>c.pin==='D8').disabled,false);assert.equal(list.some(c=>c.reason==='PWM 필요'),false);}
 for(const pin of ['D8','D9','D10','D11','D12','D13'])assert.equal(new Set(choices.map(list=>JSON.stringify(list.find(c=>c.pin===pin)))).size,1);
});
test('brightness control still requires PWM even when original pin was non-PWM',()=>{
 const d=draft();d.behavior='버튼으로 LED 밝기를 조절합니다.';
 const options=pinChoices(d,'UNO:D3');
 assert.equal(options.find(c=>c.pin==='D12').reason,'PWM 필요');
 assert.equal(options.find(c=>c.pin==='D6').disabled,false);
 const net=d.nets.find(n=>n.endpoints.includes('UNO:D3'));net.endpoints=net.endpoints.map(e=>e==='UNO:D3'?'UNO:D12':e);
 assert.equal(pinChoices(d,'UNO:D12').find(c=>c.pin==='D7').reason,'PWM 필요');
});
