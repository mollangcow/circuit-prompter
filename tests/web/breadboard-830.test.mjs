import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {BOARD,boardProfile,withBoardProfile,hole,powerHoles} from '../../public/js/domain/board-profile.mjs';
import {findDraftLayout} from '../../public/js/domain/draft-layout.mjs';
import {packGeneralPlan,planPlacements} from '../../public/js/domain/general-plan.mjs';
import {routeWires} from '../../public/js/domain/wire-routing.mjs';
import {renderBoard,renderPaperGuide} from '../../public/js/domain/assembly-guide.mjs';
import {catalogById} from '../../public/js/domain/catalog.mjs';
const id='measured-830-v1',board=boardProfile(id),near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
const draft=()=>({...JSON.parse(readFileSync(new URL('./actual-pulldown.fixture.json',import.meta.url))),breadboardProfile:id});
function connected(plan){
 const parents=new Map(),root=x=>{if(!parents.has(x))parents.set(x,x);return parents.get(x)===x?x:root(parents.get(x));},join=(a,b)=>parents.set(root(a),root(b));
 const bus=a=>a.startsWith('UNO:')?a:hole(a.slice(3),board).bus;
 const terminals=new Map(plan.components.flatMap(c=>c.terminals.map(t=>[c.id+':'+t.label,bus(t.hole)])));
 for(const c of plan.components)for(const group of catalogById[c.type].internal||[])for(const pin of group.slice(1))join(terminals.get(c.id+':'+group[0]),terminals.get(c.id+':'+pin));
 for(const w of plan.wires)join(bus(w.from),bus(w.to));
 const nets=plan.nets.map(n=>n.endpoints.map(e=>root(terminals.get(e)||e)));
 return {all:nets.every(n=>new Set(n).size===1),isolated:new Set(nets.map(n=>n[0])).size===nets.length};
}
test('830 profile matches every measured centre span and keeps 400 geometry unchanged',()=>{
 assert.equal(board.width,163.25);assert.equal(board.height,54);assert.equal(board.columns,63);
 near(hole('A63',board).x-hole('A1',board).x,155);near(hole('J1',board).y-hole('A1',board).y,27.25);
 near(hole('F1',board).y-hole('E1',board).y,7.5);near(hole('A1',board).y-hole('R1H1',board).y,6.7);
 near(hole('R0H1',board).y,3.2);near(hole('R0H50',board).x-hole('R0H1',board).x,146);
 assert.equal(powerHoles(board).length,200);assert.equal(board.columns*10+powerHoles(board).length,830);
 assert.equal(BOARD.id,'measured-400-v1');assert.equal(BOARD.columns,30);assert.equal(hole('A1').x,4.625);
 assert.throws(()=>hole('A64',board));assert.throws(()=>hole('R0H51',board));
});
test('each power row has two isolated 25-hole electrical segments',()=>{
 for(let row=0;row<4;row++){
  assert.equal(hole(`R${row}H1`,board).bus,hole(`R${row}H25`,board).bus);
  assert.equal(hole(`R${row}H26`,board).bus,hole(`R${row}H50`,board).bus);
  assert.notEqual(hole(`R${row}H25`,board).bus,hole(`R${row}H26`,board).bus);
 }
 assert.equal(new Set(powerHoles(board).map(p=>p.bus)).size,8);
});
test('830 placement uses both halves and explicit supply bridges preserve all nets',{skip:'400-hole breadboard only; the drawing includes the Arduino'},()=>{
 const d=draft(),p=findDraftLayout(d);assert.deepEqual(p.nets,d.nets);assert.equal(p.breadboardProfile,id);
 assert.deepEqual(connected(p),{all:true,isolated:true});assert.ok(routeWires(p).every(r=>r.points));
 const cols=p.components.filter(c=>c.type==='led-white').map(c=>Number(c.terminals[0].hole.slice(4)));assert.ok(Math.max(...cols)>30);
 const bridges=p.wires.filter(w=>/^B1:R\dH/.test(w.from)&&/^B1:R\dH/.test(w.to)&&hole(w.from.slice(3),board).bus!==hole(w.to.slice(3),board).bus);
 assert.ok(bridges.length>=1);for(const bridge of bridges)assert.equal(connected({...p,wires:p.wires.filter(w=>w!==bridge)}).all,false,'split rails cannot be treated as continuous without their jumper');
 const slots=p.components.flatMap(c=>c.terminals.map(t=>t.hole)).concat(p.wires.flatMap(w=>[w.from,w.to]));assert.equal(new Set(slots).size,slots.length);
 const svg=renderBoard(p,1,{connections:true}),paper=renderPaperGuide(p);
 assert.equal((svg.match(/class="cp2-main-hole"/g)||[]).length,630);assert.equal((svg.match(/class="cp2-power-hole"/g)||[]).length,200);
 assert.match(paper,/width="163.25mm"/);assert.match(paper,/viewBox="0 [\d.-]+ 163.25 /);
 assert.equal(BOARD.id,'measured-400-v1','830 calculations must not leak into other plans');
 const again=packGeneralPlan(d,2,planPlacements(p));assert.deepEqual(planPlacements(again),planPlacements(p));
});
test('rendering profiles alternately never changes saved plan sizes or cached route geometry',()=>{
 const p=findDraftLayout(draft()),routes=structuredClone(routeWires(p));
 const small=renderBoard({components:[],wires:[]},1);assert.match(small,/width="81.5mm"/);assert.equal((small.match(/class="cp2-main-hole"/g)||[]).length,300);
 assert.match(renderBoard(p,1),/width="163.25mm"/);assert.deepEqual(routeWires(p),routes);
 assert.throws(()=>withBoardProfile(id,()=>{throw Error('abort');}));assert.equal(BOARD.id,'measured-400-v1');
});
