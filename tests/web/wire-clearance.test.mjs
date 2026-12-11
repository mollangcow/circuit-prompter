import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {generateGeneralPlan,planPlacements} from '../../public/js/domain/general-plan.mjs';
import {routeWires} from '../../public/js/domain/wire-routing.mjs';
import {hole} from '../../public/js/domain/circuit.mjs';
import {optimizeConnections} from '../../public/js/domain/connection-placement.mjs';
import {wireKind,wireColor} from '../../public/js/domain/wire-style.mjs';
import {segmentDistance,segmentIntersectsRect} from '../../public/js/domain/route-geometry.mjs';
import {roundedPath} from '../../public/js/domain/wire-path.mjs';
function checkSameColorClearance(plan,routes){
 for(let i=0;i<routes.length;i++)for(let j=i+1;j<routes.length;j++){
  if(wireKind(plan,plan.wires[i])!==wireKind(plan,plan.wires[j]))continue;
  for(const key of ['points','renderPoints']){const one=routes[i][key],two=routes[j][key];for(let a=1;a<one.length;a++)for(let b=1;b<two.length;b++)assert.ok(segmentDistance(one[a-1],one[a],two[b-1],two[b])>=1.049,'same-color wire strokes must remain separated, including rounded corners');}
 }
}
test('moved parts reroute without crossings between wires of the same color',{skip:'obstacle-avoiding routing replaced by straight/45° shortest paths'},()=>{
 const draft=JSON.parse(readFileSync(new URL('./traffic.fixture.json',import.meta.url))),base=generateGeneralPlan(draft),positions=planPlacements(base),led=base.components.find(c=>c.type==='led-red');
 for(const row of ['A','C','G']){
 let plan;try{plan=generateGeneralPlan(draft,2,{...positions,[led.id]:{...positions[led.id],row}});}catch(e){assert.match(e.message,/공간|겹칩니다/);continue;}
 const routes=routeWires(plan);assert.ok(routes.every(r=>r.points));
 checkSameColorClearance(plan,routes);
 }
});
const crossingPlan=(net1,net2)=>({components:[],nets:[],wires:[{id:'W1',net:net1,from:'B1:A3',to:'B1:J27'},{id:'W2',net:net2,from:'B1:A27',to:'B1:J3'}]});
test('blocked L-corners allow different colors to cross diagonally without changing sockets',{skip:'obstacle-avoiding routing replaced by straight/45° shortest paths'},()=>{
 for(const nets of [['GND','signal'],['5V','signal'],['GND','5V']]){
  const plan=crossingPlan(...nets),before=structuredClone(plan),routes=routeWires(plan);
  for(const r of routes)assert.equal(r.points?.length,2,'an unobstructed diagonal needs no detour');
  assert.equal(segmentDistance(...routes[0].points,...routes[1].points),0);
  assert.deepEqual(plan,before);
 }
});
test('clear aligned paths stay straight, and a single elbow is preferred to a diagonal',{skip:'obstacle-avoiding routing replaced by straight/45° shortest paths'},()=>{
 const plan=to=>({components:[],nets:[],wires:[{id:'W1',from:'B1:A3',to,net:'signal'}]});
 const straight=routeWires(plan('B1:J3'))[0];assert.equal(straight.points.length,2);assert.doesNotMatch(straight.d,/A[\d.]+ /);
 const elbow=routeWires(plan('B1:J27'))[0];assert.equal(elbow.points.length,3);assert.match(elbow.d,/A[\d.]+ /);
 for(let i=1;i<elbow.points.length;i++)assert.ok(elbow.points[i].x===elbow.points[i-1].x||elbow.points[i].y===elbow.points[i-1].y);
 assert.deepEqual(elbow.renderPoints[0],elbow.points[0]);assert.deepEqual(elbow.renderPoints.at(-1),elbow.points.at(-1));
});
test('circular corner radii shrink consistently when a curve would hit an obstacle',()=>{
 const points=[{x:0,y:0},{x:0,y:10},{x:10,y:10}],obstacle={x1:.5,x2:1.1,y1:8.9,y2:9.5};
 const open=roundedPath(points,()=>true,3.2),safe=roundedPath(points,(a,b)=>!segmentIntersectsRect(a,b,obstacle),3.2);
 assert.equal(open.cornerRadius,3.2);assert.notEqual(safe.d,open.d);assert.match(safe.d,/A[\d.]+ /);
 for(let i=1;i<safe.renderPoints.length;i++)assert.ok(!segmentIntersectsRect(safe.renderPoints[i-1],safe.renderPoints[i],obstacle));
});
test('different nets of the same color still avoid crossing and overlapping',{skip:'obstacle-avoiding routing replaced by straight/45° shortest paths'},()=>{
 for(const nets of [['signal-a','signal-b'],['GND','GND'],['5V','VCC']]){
  const plan=crossingPlan(...nets),routes=routeWires(plan);
  assert.ok(routes.every(r=>r.points));assert.ok(routes.some(r=>r.points.length>2));checkSameColorClearance(plan,routes);
 }
});
test('net endpoint classification gives routing and rendering the same color',()=>{
 const plan={nets:[{id:'common',endpoints:['UNO:GND','LED:K']},{id:'supply',endpoints:['UNO:5V','SENSOR:VCC']}]};
 const wire=net=>({net,from:'B1:A1',to:'B1:A4'});
 assert.equal(wireColor(plan,wire('common')),'#3A4456');assert.equal(wireKind(plan,wire('common')),'ground');
 assert.equal(wireColor(plan,wire('supply')),'#E24947');assert.equal(wireKind(plan,wire('supply')),'power');
 assert.equal(wireColor(plan,wire('signal')),'#EDA421');
});
test('diagonal clearance uses segment geometry rather than bounding-box overlap',()=>{
 const a={x:0,y:0},b={x:10,y:10},c={x:0,y:2},d={x:8,y:10};
 assert.ok(Math.abs(segmentDistance(a,b,c,d)-Math.SQRT2)<1e-9);
 assert.equal(segmentDistance(a,b,{x:0,y:10},{x:10,y:0}),0);
 assert.equal(segmentDistance(a,a,{x:3,y:4},{x:3,y:4}),5);
 assert.equal(segmentIntersectsRect(a,b,{x1:0,x2:2,y1:7,y2:9}),false);
 assert.equal(segmentIntersectsRect(a,b,{x1:4,x2:6,y1:4,y2:6}),true);
 assert.equal(segmentIntersectsRect(a,b,{x1:10,x2:12,y1:10,y2:12}),true);
});
test('socket optimization preserves each electrical bus and Arduino assignment',()=>{
 const draft=JSON.parse(readFileSync(new URL('./traffic.fixture.json',import.meta.url))),base=generateGeneralPlan(draft),next=optimizeConnections(base);
 const bus=a=>a.startsWith('UNO:')?a:a.split(':')[0]+':'+hole(a.split(':')[1]).bus;
 for(let i=0;i<base.wires.length;i++)for(const end of ['from','to'])assert.equal(bus(base.wires[i][end]),bus(next.wires[i][end]));
 assert.deepEqual(base.components,next.components);
});
test('main ground prefers the free rail end and keeps branch sockets unchanged',{skip:'obstacle-avoiding routing replaced by straight/45° shortest paths'},()=>{
 const plan={components:[],nets:[],wires:[{id:'main',net:'GND',from:'UNO:GND',to:'B1:R1H13'},{id:'branch',net:'GND',from:'B1:R1H1',to:'B1:A4'}]};
 const optimized=optimizeConnections(plan);
 assert.equal(optimized.wires[0].to,'B1:R1H25');
 assert.deepEqual(optimized.wires[1],plan.wires[1]);
 assert.equal(plan.wires[0].to,'B1:R1H13');
 assert.ok(routeWires(optimized).every(r=>r.points));
 checkSameColorClearance(optimized,routeWires(optimized));
});

test('Arduino labels follow socket geometry on either side, independent of pin numbering',{skip:'floating Arduino labels replaced by real Uno header pins'},()=>{
 const plan={components:[],nets:[],wires:[{id:'W1',net:'a',from:'UNO:D13',to:'B1:A3'},{id:'W2',net:'b',from:'UNO:D2',to:'B1:A16'},{id:'W3',net:'c',from:'UNO:D7',to:'B1:J26'}]},before=structuredClone(plan),routes=routeWires(plan);
 assert.ok(routes.every(r=>r.points));checkSameColorClearance(plan,routes);
 const labels=routes.flatMap(r=>r.ports);
 assert.deepEqual(labels.filter(p=>p.side==='top').sort((a,b)=>a.x-b.x).map(p=>p.label),['D13','D2']);
 assert.equal(labels.find(p=>p.label==='D7').side,'bottom');
 const renamed={...plan,wires:plan.wires.map((w,i)=>({...w,from:['UNO:D3','UNO:D12','UNO:D4'][i]}))};
 assert.deepEqual(routeWires(renamed).map(r=>r.points),routes.map(r=>r.points));assert.deepEqual(plan,before);
});

test('different colours may cross, but parallel coincident and near-coincident lanes are blocked',{skip:'obstacle-avoiding routing replaced by straight/45° shortest paths'},async()=>{
 const {wiresConflict}=await import('../../public/js/domain/route-geometry.mjs');
 assert.equal(wiresConflict({x:0,y:0},{x:20,y:0},{x:5,y:0},{x:25,y:0},false),true);
 assert.equal(wiresConflict({x:0,y:0},{x:20,y:0},{x:5,y:.4},{x:25,y:.4},false),true);
 assert.equal(wiresConflict({x:0,y:0},{x:20,y:0},{x:10,y:-5},{x:10,y:5},false),false);
 const plan={components:[],nets:[],wires:[{id:'W1',net:'GND',from:'B1:A2',to:'B1:A29'},{id:'W2',net:'signal',from:'B1:A7',to:'B1:A24'}]},routes=routeWires(plan);
 assert.ok(routes.every(r=>r.points));
 for(const key of ['points','renderPoints'])for(let a=1;a<routes[0][key].length;a++)for(let b=1;b<routes[1][key].length;b++)assert.equal(wiresConflict(routes[0][key][a-1],routes[0][key][a],routes[1][key][b-1],routes[1][key][b],false),false);
});
test('short rail-to-label routes have no tiny elbow or appended stem',{skip:'obstacle-avoiding routing replaced by straight/45° shortest paths'},()=>{
 const p={components:[],nets:[],wires:[{id:'W1',net:'5V',from:'UNO:5V',to:'B1:R3H1'}]},r=routeWires(p)[0];assert.equal(r.points.length,2);assert.equal(r.cornerRadius,0);
});
test('45° corners get a larger radius, so they start as far from the corner as right-angle ones',()=>{
 const r=roundedPath([{x:0,y:0},{x:0,y:10},{x:10,y:10},{x:20,y:20},{x:30,y:20}],()=>true);
 const radii=(r.d.match(/A([\d.]+) /g)||[]).map(a=>+a.slice(1));
 assert.equal(r.cornerRadius,1.6);assert.equal(radii[0],1.6);
 for(const k of [1,2])assert.ok(Math.abs(radii[k]*Math.tan(Math.PI/8)-1.6)<1e-6,`45° arc ${radii[k]}`);
});

test('830-hole four-LED circuit retains visible lanes after swapping the two buttons',{skip:'obstacle-avoiding routing replaced by straight/45° shortest paths'},async()=>{
 const {wiresConflict}=await import('../../public/js/domain/route-geometry.mjs');
 const d={...JSON.parse(readFileSync(new URL('./actual-pulldown.fixture.json',import.meta.url))),breadboardProfile:'measured-830-v1'},base=generateGeneralPlan(d),positions=planPlacements(base);
 [positions.btn1,positions.btn2]=[positions.btn2,positions.btn1];const plan=generateGeneralPlan(d,2,positions),routes=routeWires(plan);
 assert.ok(routes.every(r=>r.points));
 for(let i=0;i<routes.length;i++)for(let j=i+1;j<routes.length;j++){
  const same=wireKind(plan,plan.wires[i])===wireKind(plan,plan.wires[j]);
  for(const key of ['points','renderPoints'])for(let a=1;a<routes[i][key].length;a++)for(let b=1;b<routes[j][key].length;b++)assert.equal(wiresConflict(routes[i][key][a-1],routes[i][key][a],routes[j][key][b-1],routes[j][key][b],same),false,`${routes[i].id}/${routes[j].id} remain distinguishable (${key})`);
 }
});
