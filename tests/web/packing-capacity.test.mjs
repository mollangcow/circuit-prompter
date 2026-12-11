import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {packGeneralPlan} from '../../public/js/domain/general-plan.mjs';
import {findDraftLayout} from '../../public/js/domain/draft-layout.mjs';
import {routeWires} from '../../public/js/domain/wire-routing.mjs';
import {wireKind} from '../../public/js/domain/wire-style.mjs';
import {segmentDistance} from '../../public/js/domain/route-geometry.mjs';
import {hole} from '../../public/js/domain/board-profile.mjs';
import {componentBox,componentBody} from '../../public/js/domain/footprints.mjs';
import {catalogById} from '../../public/js/domain/catalog.mjs';
const draft=()=>JSON.parse(readFileSync(new URL('./actual-pulldown.fixture.json',import.meta.url)));

function verifyPackedCircuit(plan,circuit){
 const parent=new Map(),root=x=>{if(!parent.has(x))parent.set(x,x);return parent.get(x)===x?x:root(parent.get(x));},join=(a,b)=>parent.set(root(a),root(b));
 const bus=a=>a.startsWith('UNO:')?a:'B1:'+hole(a.slice(3)).bus;
 const terminals=new Map(plan.components.flatMap(c=>c.terminals.map(t=>[c.id+':'+t.label,bus(t.hole)])));
 for(const c of plan.components)for(const group of catalogById[c.type].internal||[])for(const pin of group.slice(1))join(terminals.get(c.id+':'+group[0]),terminals.get(c.id+':'+pin));
 for(const w of plan.wires)join(bus(w.from),bus(w.to));
 const roots=plan.nets.map(n=>{const nodes=n.endpoints.map(e=>root(terminals.get(e)||e));assert.equal(new Set(nodes).size,1,n.id+' connected');return nodes[0];});
 assert.equal(new Set(roots).size,roots.length,'different nets remain isolated');
 assert.deepEqual(plan.nets,circuit.nets);
 assert.equal(plan.components.length,circuit.parts.length);
 const allHoles=[...plan.components.flatMap(c=>c.terminals.map(t=>t.hole)),...plan.wires.flatMap(w=>[w.from,w.to])];
 assert.equal(new Set(allHoles).size,allHoles.length,'every physical socket has a single occupant');
 for(const address of plan.wires.flatMap(w=>[w.from,w.to]).filter(a=>!a.startsWith('UNO:'))){
  const p=hole(address.slice(3));
  for(const c of plan.components)for(const [r,gap] of [[componentBody(c),.85],[componentBox(c),1.95]])assert.ok(!(p.x>=r.x1-gap&&p.x<=r.x2+gap&&p.y>=r.y1-gap&&p.y<=r.y2+gap),address+' accessible next to '+c.id);
 }
 const leds=plan.components.filter(c=>c.type==='led-white');
 assert.equal(new Set(leds.map(c=>hole(c.terminals[0].hole.slice(3)).y)).size,1,'four LEDs stay in one row');
 const power=plan.wires.find(w=>w.from==='UNO:5V'),ground=plan.wires.find(w=>w.from==='UNO:GND');
 assert.match(power.to,/^B1:R[03]H/);assert.match(ground.to,/^B1:R[12]H/);
 assert.notEqual(bus(power.to),bus(ground.to));
 for(const supply of ['5V','GND'])assert.equal(plan.wires.filter(w=>[w.from,w.to].includes('UNO:'+supply)).length,1);
}

test('actual two-pulldown circuit keeps accessible sockets and electrical connectivity in all eight packing variants',()=>{
 const circuit=draft();
 for(let variant=0;variant<8;variant++)verifyPackedCircuit(packGeneralPlan(circuit,1,{},variant),circuit);
});

test('net endpoint ordering cannot force a one-socket switch to become a daisy-chain hub',()=>{
 const circuit=draft();
 for(const net of circuit.nets)net.endpoints.reverse();
 verifyPackedCircuit(packGeneralPlan(circuit),circuit);
});

// Captured from the user's failed project, including external pulldowns and 5V.
test('the actual failed draft completes the full solver without changing its circuit',()=>{
 const circuit=draft(),before=structuredClone(circuit),plan=findDraftLayout(circuit),routes=routeWires(plan);
 verifyPackedCircuit(plan,circuit);assert.deepEqual(circuit,before);assert.equal(plan.intent.description,circuit.behavior);
 assert.ok(routes.every(r=>r.points),'every jumper must have a rendered path');
 for(let i=0;i<routes.length;i++)for(let j=i+1;j<routes.length;j++){
  if(wireKind(plan,plan.wires[i])!==wireKind(plan,plan.wires[j]))continue;
  for(const key of ['points','renderPoints'])for(let a=1;a<routes[i][key].length;a++)for(let b=1;b<routes[j][key].length;b++)assert.ok(segmentDistance(routes[i][key][a-1],routes[i][key][a],routes[j][key][b-1],routes[j][key][b])>=1.049,'same-color paths remain separated');
 }
});
