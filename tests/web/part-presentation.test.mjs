import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {partColor,partBodyColor,groupParts} from '../../public/js/domain/part-colors.mjs';
import {requestLayoutPreference,selectedLayout,layoutQuestion} from '../../public/js/domain/layout-preference.mjs';
import {findDraftLayout} from '../../public/js/domain/draft-layout.mjs';
import {routeWires} from '../../public/js/domain/wire-routing.mjs';
import {renderBoard} from '../../public/js/domain/assembly-guide.mjs';
import {BOARD,hole} from '../../public/js/domain/circuit.mjs';
import {wireKind} from '../../public/js/domain/wire-style.mjs';
import {segmentDistance} from '../../public/js/domain/route-geometry.mjs';
const draft=()=>JSON.parse(readFileSync(new URL('./four-led.fixture.json',import.meta.url)));
// Each input/output device has its own colour, even beside the same kind of
// part; supporting parts of one specification share one.
test('each device has its own colour; identical supporting parts share one',()=>{
 const parts=[{type:'led-white',color:'red'},{type:'pushbutton',color:'blue'},{type:'led-white',color:'green'},{type:'resistor',value:'220',color:'orange'},{type:'resistor',value:220,color:'purple'},{type:'resistor',value:'330',color:'gray'}];
 const c=parts.map(p=>partColor(p,parts));
 assert.notEqual(c[0],c[2]);assert.equal(c[3],c[4]);assert.notEqual(c[3],c[5]);assert.equal(new Set([c[0],c[1],c[2],c[3],c[5]]).size,5);assert.deepEqual(groupParts(parts).map(g=>g.map(p=>p.index)),[[0,2],[1],[3,4],[5]]);
});
test('an LED is drawn in its own light colour; stored colours are ignored',()=>{
 const parts=[{type:'ldr',color:'#C83CFF'},{type:'led-blue',color:'#d96d88'},{type:'led-green'},{type:'led-red'},{type:'resistor',value:'220'}];
 const group=parts.map(p=>partColor(p,parts));
 assert.deepEqual(group.slice(0,3),['#9074E9','#3589ED','#10AE65']);
 // Red is the power wires' colour: a red LED's group (its wires, its resistor)
 // is pink, close to its light but not a power red; the body stays red.
 assert.equal(group[3],'#E25A98');assert.equal(partBodyColor(parts[3],parts),'#EC5B57');
 assert.ok(group.every(c=>c!=='#EC5B57'));
});
test('repeated LEDs ask for placement before approval, and the selected mode is retained',()=>{
 const r={circuit:draft(),choices:[],questions:[],readyForApproval:true};assert.ok(requestLayoutPreference(r));assert.equal(r.readyForApproval,false);assert.equal(r.choices[0].question,layoutQuestion);
 const mode=selectedLayout([{question:layoutQuestion,optionId:'layout-row'}]);assert.equal(mode,'row');const next={circuit:draft()};assert.equal(requestLayoutPreference(next,mode),false);assert.equal(next.circuit.layoutPreference,'row');
});
for(const mode of ['row','two-rows'])test(`four LEDs preserve ${mode} with valid routes and polarity marks`,()=>{
 const plan=findDraftLayout({...draft(),layoutPreference:mode}),leds=plan.components.filter(c=>c.type==='led-white'),routes=routeWires(plan);
 assert.deepEqual(leds.map(c=>c.terminals[0].hole[3]),mode==='row'?['C','C','C','C']:['C','C','H','H']);assert.ok(routes.every(r=>r.points));
 for(let i=0;i<routes.length;i++)for(let j=i+1;j<routes.length;j++)if(wireKind(plan,plan.wires[i])===wireKind(plan,plan.wires[j]))for(let a=1;a<routes[i].renderPoints.length;a++)for(let b=1;b<routes[j].renderPoints.length;b++)assert.ok(segmentDistance(routes[i].renderPoints[a-1],routes[i].renderPoints[a],routes[j].renderPoints[b-1],routes[j].renderPoints[b])>=1.049,'same-color wires stay separated in the complete LED layout');
 for(const r of routes)for(const p of r.ports){const owner=plan.components.find(c=>Object.values(c.pins).includes(p.label));if(owner){const y=owner.terminals.reduce((sum,t)=>sum+hole(t.hole.split(':')[1]).y,0)/owner.terminals.length;assert.equal(p.side,y>(BOARD.rows.E+BOARD.rows.F)/2?'bottom':'top');}}
 const svg=renderBoard(plan,1,{connections:true});assert.equal((svg.match(/긴 다리 · 플러스/g)||[]).length,4);
 const [,top,,height]=svg.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number);
 for(const r of routes){for(const p of r.points)assert.ok(p.y>top&&p.y<top+height);for(const p of r.ports)assert.ok(p.y-3>top&&p.y+3<top+height);}
});

test('saved palette collisions between resistor values are corrected in every presentation',()=>{
 const parts=[{type:'resistor',value:'220',color:'#d96d88'},{type:'resistor',value:'10000',color:'#d96d88'},{type:'resistor',value:'220',color:'#00CF53'}];
 assert.notEqual(partColor(parts[0],parts),partColor(parts[1],parts));assert.equal(partColor(parts[0],parts),partColor(parts[2],parts));assert.equal(groupParts(parts).length,2);
});
test('two tact switches and two LEDs of one colour are told apart',()=>{
 const parts=[{id:'SW1',type:'pushbutton'},{id:'SW2',type:'pushbutton'},{id:'L1',type:'led-yellow'},{id:'L2',type:'led-yellow'}],c=parts.map(p=>partColor(p,parts));
 assert.notEqual(c[0],c[1]);assert.equal(c[2],'#EDA421');assert.notEqual(c[3],c[2]);assert.equal(partBodyColor(parts[3],parts),'#EDA421','an LED body stays its light colour');
});
