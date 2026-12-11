import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {generateGeneralPlan,planPlacements,isMovablePart,generalInstructions} from '../../public/js/domain/general-plan.mjs';
import {beginnerSteps,renderBoard,renderBoardPins,renderPaperGuide} from '../../public/js/domain/assembly-guide.mjs';
import {hole} from '../../public/js/domain/circuit.mjs';
import {componentBody,componentBox,partDisplayBox} from '../../public/js/domain/footprints.mjs';
import {roundRectPath} from '../../public/js/domain/part-art.mjs';
import {routeWires} from '../../public/js/domain/wire-routing.mjs';
import {segmentIntersectsRect,segmentDistance} from '../../public/js/domain/route-geometry.mjs';
const draft=()=>JSON.parse(readFileSync(new URL('./traffic.fixture.json',import.meta.url)));
function checkConnectivity(plan){
  const parents=new Map(),root=x=>{if(!parents.has(x))parents.set(x,x);return parents.get(x)===x?x:root(parents.get(x));},join=(a,b)=>parents.set(root(a),root(b));
  const bus=a=>a.startsWith('UNO:')?a:a.split(':')[0]+':'+hole(a.split(':')[1]).bus;
  const terminals=new Map(plan.components.flatMap(c=>c.terminals.map(t=>[c.id+':'+t.label,bus(t.hole)])));
  for(const c of plan.components)if(c.type==='pushbutton')for(const [a,b] of [['A1','A2'],['B1','B2']])join(terminals.get(c.id+':'+a),terminals.get(c.id+':'+b));
  for(const w of plan.wires)join(bus(w.from),bus(w.to));
  const netRoots=plan.nets.map(n=>{const nodes=n.endpoints.map(e=>root(terminals.get(e)||e));assert.equal(new Set(nodes).size,1,n.id+' must remain connected');return nodes[0];});
  assert.equal(new Set(netRoots).size,netRoots.length,'distinct nets must stay isolated');
  const holes=plan.components.flatMap(c=>c.terminals.map(t=>t.hole)).concat(plan.wires.flatMap(w=>[w.from,w.to]));assert.equal(new Set(holes).size,holes.length);
}
test('moving a part reroutes wires without changing electrical intent, other input/output positions or board pins',()=>{
  const d=draft(),old=generateGeneralPlan(d),positions=planPlacements(old),id=old.components.find(c=>c.type==='led-red').id;
  for(const position of [{...positions[id],row:'C'},{board:1,col:16,row:'G'},{board:1,col:27,row:'J'}]){
    const next=generateGeneralPlan(d,2,{...positions,[id]:position});checkConnectivity(next);assert.deepEqual(next.nets,old.nets);assert.equal(next.intent.description,old.intent.description);
    for(const c of next.components){assert.deepEqual(c.pins,old.components.find(x=>x.id===c.id).pins);if(c.id!==id&&isMovablePart(c))assert.deepEqual(c.terminals,old.components.find(x=>x.id===c.id).terminals);}
    assert.notEqual(next.id,old.id);assert.equal(next.revision,2);
  }
  checkConnectivity(old);
});
test('occupied holes, hidden breadboard shorts and footprint overflow are rejected before applying',()=>{
  const d=draft(),p=generateGeneralPlan(d),positions=planPlacements(p),id=p.components.find(c=>c.type==='led-red').id;
  assert.throws(()=>generateGeneralPlan(d,2,{...positions,[id]:{board:1,col:positions.SW1.col,row:positions.SW1.row}}));
  assert.throws(()=>generateGeneralPlan(d,2,{...positions,[id]:{board:1,col:positions.SW1.col,row:'F'}}),/연결/);
  assert.throws(()=>generateGeneralPlan(d,2,{...positions,[id]:{board:1,col:30,row:'A'}}),/브레드보드/);
  assert.throws(()=>generateGeneralPlan(d,2,{...positions,SW1:{board:1,col:1,row:'H'}}),/E줄과 F줄 사이 홈/);
  assert.deepEqual(planPlacements(p),positions);
});
test('saved positions round-trip and moving back restores the same hole addresses and jumpers',()=>{
  const d=draft(),p=generateGeneralPlan(d),positions=planPlacements(p),restored=generateGeneralPlan(d,3,JSON.parse(JSON.stringify(positions)));
  assert.deepEqual(restored.components,p.components);assert.deepEqual(restored.wires,p.wires);checkConnectivity(restored);
});
test('beginner steps explain leg polarity and physical sockets without exposing net IDs',()=>{
  const p=generateGeneralPlan(draft()),steps=beginnerSteps(p),led=steps.find(s=>s.title.includes('빨강'));
  assert.match(led.details[0].text,/긴 다리/);assert.match(led.details[1].text,/짧은 다리/);
  const words=generalInstructions(p).map(x=>x.text).join('\n');assert.doesNotMatch(words,/UNO:|B1:|redDrive|SW1|LED0/);assert.match(words,/아두이노에서 2번/);
  const wire=steps.find(s=>s.kind==='wire');assert.match(renderBoardPins(wire),/D2/);assert.match(renderBoard(p,1,{step:led}),/#1d2433/,'the active marker uses the black primary');assert.match(renderPaperGuide(p),/class="cp2-board-surface" d="M1\.65 0\.25H79\.85C/);
});

test('support positions are automatic, movable positions only include input/output devices, and a second board is rejected',()=>{
  const d=draft(),p=generateGeneralPlan(d),positions=planPlacements(p),res=p.components.find(c=>c.type==='resistor');
  assert.ok(!Object.hasOwn(positions,res.id));
  const withPassive=generateGeneralPlan(d,2,{...positions,[res.id]:{board:1,col:26,row:'J'}});
  assert.deepEqual(withPassive.components,p.components);
  assert.throws(()=>generateGeneralPlan(d,2,{...positions,SW1:{board:2,col:1,row:'E'}}),/한 개/);
  checkConnectivity(withPassive);
});
test('jumpers avoid part bodies and occupied holes at any angle; all power rails contain sockets',{skip:'obstacle-avoiding routing replaced by straight/45° shortest paths'},()=>{
  const p=generateGeneralPlan(draft()),routes=routeWires(p);checkConnectivity(p);
  for(const route of routes){assert.ok(route.points?.length>=2,route.id+' has a route');const w=p.wires.find(w=>w.id===route.id);
    for(let i=1;i<route.renderPoints.length;i++){const a=route.renderPoints[i-1],b=route.renderPoints[i];
      for(const c of p.components){const body=componentBody(c),box=componentBox(c),bounds={x1:Math.min(body.x1,box.x1),x2:Math.max(body.x2,box.x2),y1:Math.min(body.y1,box.y1),y2:Math.max(body.y2,box.y2)};assert.ok(!segmentIntersectsRect(a,b,bounds),'route avoids component body');}

      for(const other of p.components.flatMap(c=>c.terminals.map(t=>t.hole)).concat(p.wires.flatMap(w=>[w.from,w.to]))){if(other.startsWith('UNO:')||[w.from,w.to].includes(other))continue;const h=hole(other.split(':')[1]);assert.ok(segmentDistance(a,b,h,h)>=.5,'route avoids occupied '+other);}
    }
  }
  const svg=renderBoard(p,1,{connections:true,editing:true});assert.equal((svg.match(/class="cp2-power-hole"/g)||[]).length,100);assert.match(svg,/<path[^>]* d="[^"<>]*L/);assert.match(svg,/stroke-linejoin="round"/);assert.doesNotMatch(svg,/1번 브레드보드/);
  const passive=p.components.find(c=>c.type==='resistor');assert.ok(!svg.includes('data-part="'+passive.id+'"'));
});
test('LEDs share internal strips with series resistors, eliminating every resistor-to-LED jumper',()=>{
 const d=draft(),p=generateGeneralPlan(d);checkConnectivity(p);
 for(const color of ['red','yellow','green'])assert.ok(!p.wires.some(w=>w.net===color+'Led'));
 assert.equal(p.wires.length,9,'ground uses one rail feed and four device branches while LED/resistor buses need no jumper');
 for(const led of p.components.filter(c=>c.type.startsWith('led-'))){const a=led.terminals.find(t=>t.label==='A');const net=d.nets.find(n=>n.endpoints.includes(led.id+':A'));const ep=net.endpoints.find(x=>!x.startsWith(led.id+':'));const [id,label]=ep.split(':');const r=p.components.find(c=>c.id===id).terminals.find(t=>t.label===label);assert.notEqual(a.hole,r.hole);assert.equal(hole(a.hole.split(':')[1]).bus,hole(r.hole.split(':')[1]).bus);}
 const moved=generateGeneralPlan(d,2,{...planPlacements(p),LED0:{board:1,col:25,row:'J'}});checkConnectivity(moved);assert.ok(!moved.wires.some(w=>w.net==='redLed'));
});
test('LED and resistor footprints span exactly four holes and every LED retains its ground return',()=>{
 const p=generateGeneralPlan(draft());checkConnectivity(p);
 for(const c of p.components.filter(c=>c.type==='resistor'||c.type.startsWith('led-'))){
  const hs=c.terminals.map(t=>t.hole.split(':')[1]);assert.equal(hs[0][0],hs[1][0]);assert.equal(Math.abs(+hs[0].slice(1)- +hs[1].slice(1)),3);
 }
 const ground=p.nets.find(n=>n.endpoints.includes('UNO:GND'));
 for(const c of p.components.filter(c=>c.type.startsWith('led-')))assert.ok(ground.endpoints.includes(c.id+':K'));
 const wires=p.wires.filter(w=>w.net===ground.id);assert.equal(wires.length,5);
 const feed=wires.filter(w=>w.from==='UNO:GND');assert.equal(feed.length,1);assert.match(feed[0].to,/^B1:R[02]H\d+$/,'GND uses the − rails, rows 0/2 on the measured board');const railBus=hole(feed[0].to.split(':')[1]).bus;for(const w of wires.filter(w=>w!==feed[0])){assert.equal(hole(w.from.split(':')[1]).bus,railBus);assert.match(w.to,/^B1:[A-J]\d+$/);}
 for(const w of wires)assert.throws(()=>checkConnectivity({...p,wires:p.wires.filter(other=>other.id!==w.id)}),'missing ground return must fail');
 const svg=renderBoard(p,1,{connections:true});assert.equal((svg.match(/<title>GND 연결선<\/title>/g)||[]).length,5);
});
test('Arduino leads exit the breadboard while internal jumpers stay inside; screen and print retain millimetre scale',{skip:'floating Arduino labels replaced by real Uno header pins'},()=>{
 const p=generateGeneralPlan(draft()),before=JSON.stringify(p.wires),routes=routeWires(p);
 for(const route of routes){
  const w=p.wires.find(w=>w.id===route.id);assert.ok(route.points);
  if(route.ports.length){
   const port=route.ports[0],socket=hole([w.from,w.to].find(a=>!a.startsWith('UNO:')).split(':')[1]);
   assert.ok(port.y<0||port.y>53.25,'Arduino pin must be outside the board');
   assert.equal(port.side,port.y<0?'top':'bottom');
   const startIsArduino=w.from.startsWith('UNO:');
   assert.deepEqual(route.points[startIsArduino?0:route.points.length-1],{x:port.x,y:port.y+(port.side==='bottom'?-3:3)});
   assert.deepEqual(route.points[startIsArduino?route.points.length-1:0],{x:socket.x,y:socket.y});
  }else for(const point of route.points)assert.ok(point.x>=0&&point.x<=81.5&&point.y>=0&&point.y<=53.25);
 }
 assert.equal(JSON.stringify(p.wires),before,'visual routing never changes the electrical sockets');
 for(const options of [{connections:true},{paper:true},{editing:true}]){
  const svg=renderBoard(p,1,options),dimensions=svg.match(/width="81.5mm" height="([\d.]+)mm" viewBox="0 ([\d.-]+) 81.5 ([\d.]+)"/);
  assert.ok(dimensions);const [,physicalHeight,top,height]=dimensions.map(Number);assert.equal(physicalHeight,height);
  for(const port of routes.flatMap(r=>r.ports)){assert.ok(port.y-3>=top);assert.ok(port.y+3<=top+height);}
  assert.equal((svg.match(/class="cp2-external-pin"/g)||[]).length,routes.filter(r=>r.ports.length).length);
 }
});
test('automatic LEDs remain spaced and board names move to the matching color legend',async()=>{
 const {partColor}=await import('../../public/js/domain/part-colors.mjs');const p=generateGeneralPlan(draft()),leds=p.components.filter(c=>c.type.startsWith('led-')).map(c=>hole(c.terminals[0].hole.split(':')[1]));
 assert.equal(new Set(leds.map(p=>p.y)).size,1);for(let i=1;i<leds.length;i++)assert.ok(leds[i].x-leds[i-1].x>=15);
 const resistors=p.components.filter(c=>c.type==='resistor');// Rules taken from a hand-made layout: the LEDs by the centre groove (row E), their resistors above them (row C).
 for(const t of p.components.filter(c=>c.type.startsWith('led-')).flatMap(c=>c.terminals))assert.match(t.hole,/^B1:E/,'LEDs by the groove');
 for(const c of resistors)for(const t of c.terminals)assert.match(t.hole,/^B1:C/,'resistors sit outward from the LEDs');const {passOvers}=await import('../../public/js/domain/connection-placement.mjs');assert.equal(passOvers(p),0,'no jumper runs over another jumper end or a leg (this outranks keeping jumper ends on the outside row)');assert.equal(new Set(resistors.map(c=>c.color)).size,1);
 // Old saved plans receive the same presentation without changing their wiring.
 const saved=structuredClone(p);saved.components.filter(c=>c.type==='resistor').forEach((c,i)=>c.color=['#112233','#445566','#778899'][i]);
 assert.equal(new Set(saved.components.filter(c=>c.type==='resistor').map(c=>partColor(c,saved.components))).size,1);
 for(const plan of [p,saved])for(const options of [{connections:true},{paper:true}])assert.doesNotMatch(renderBoard(plan,1,options),/cp2-board-label|data-label-part/);
});

test('tact switch uses three columns and a long vertical contact axis across the channel',async()=>{
 const {tactTerminals}=await import('../../public/js/domain/footprints.mjs');
 for(const row of ['C','D','E'])for(const col of [1,10,25]){
  const ts=tactTerminals(col,row),bottom={C:'F',D:'G',E:'H'}[row];
  assert.deepEqual(ts.map(t=>t.hole),[row+col,row+(col+2),bottom+col,bottom+(col+2)]);
 }
 for(const row of ['A','B','F','G','H','I','J'])assert.throws(()=>tactTerminals(4,row));
 assert.throws(()=>tactTerminals(29,'D'));
 checkConnectivity(generateGeneralPlan(draft()));
});

test('tact body reserves six by six holes independently from its three by six pins',()=>{
 const p=generateGeneralPlan(draft()),sw=p.components.find(c=>c.type==='pushbutton'),body=componentBody(sw);
 assert.ok(Math.abs(body.x2-body.x1-5*72.25/29)<1e-9);assert.equal(body.y2-body.y1,12.5);
 for(const w of p.wires)for(const a of [w.from,w.to])if(!a.startsWith('UNO:')){const h=hole(a.split(':')[1]);assert.ok(h.x<body.x1-.85||h.x>body.x2+.85||h.y<body.y1-.85||h.y>body.y2+.85,'jumper insertion clears the entire switch body');}
 checkConnectivity(p);
});

// Packing keeps the 2.45 mm print-era box; the screen draws a snug box (no print guide).
test('recognition boxes keep packing padding while the screen draws a snug part box',()=>{
 const p=generateGeneralPlan(draft());
 for(const c of p.components){const ps=c.terminals.map(t=>hole(t.hole.split(':')[1])),body={x1:Math.min(...ps.map(p=>p.x)),x2:Math.max(...ps.map(p=>p.x)),y1:Math.min(...ps.map(p=>p.y)),y2:Math.max(...ps.map(p=>p.y))},box=componentBox(c);
  assert.ok(Math.abs(body.x1-box.x1-2.45)<1e-9);assert.ok(Math.abs(box.x2-body.x2-2.45)<1e-9);
  assert.ok(Math.abs(body.y1-box.y1-2.45)<1e-9);assert.ok(Math.abs(box.y2-body.y2-2.45)<1e-9);
  const view=partDisplayBox(c),svg=renderBoard(p,1,{connections:true});assert.ok(svg.includes(`x="${view.x1}" y="${view.y1}" width="${view.x2-view.x1}" height="${view.y2-view.y1}"`));
  // A tact switch keeps that box around its legs and grows its square cap out
  // of it (one body shape): one hole past the legs left and right.
  if(['pushbutton','button'].includes(c.type||c.catalogId)){const pitch=hole('A2').x-hole('A1').x,narrow=Math.min(body.x2-body.x1,body.y2-body.y1),cx=(body.x1+body.x2)/2,cy=(body.y1+body.y2)/2;
   assert.ok(Math.abs(narrow-2*pitch)<1e-9);
   assert.ok(svg.includes(roundRectPath(cx-narrow,cy-narrow,cx+narrow,cy+narrow,1.4)));}
 }
 checkConnectivity(p);
});

test('large Arduino labels fit outside either board edge without overlaps or print clipping',{skip:'floating Arduino labels replaced by real Uno header pins'},()=>{
 const p={components:[],wires:Array.from({length:13},(_,i)=>({id:'W'+i,from:'UNO:D'+i,to:'B1:A'+(i+1)}))};
 const ports=routeWires(p).flatMap(r=>r.ports); // Crowded synthetic endpoints may be unroutable; labels must still fit.
 for(const [i,a] of ports.entries()){assert.ok(a.x-6>=0&&a.x+6<=81.5&&(a.y+3<0||a.y-3>53.25));for(const b of ports.slice(i+1))assert.ok(Math.abs(a.x-b.x)>=12||Math.abs(a.y-b.y)>=6);}
 const svg=renderBoard(p,1,{paper:true}),box=svg.match(/viewBox="0 ([\d.-]+) 81.5 ([\d.]+)"/),top=+box[1],bottom=top+(+box[2]);for(const p of ports){assert.ok(p.y-3>=top);assert.ok(p.y+3<=bottom);}assert.match(svg,/width="12" height="6"/);assert.match(svg,/font-size="3.6"/);
});
