import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {generateGeneralPlan,planPlacements} from '../../public/js/domain/general-plan.mjs';
import {hole} from '../../public/js/domain/board-profile.mjs';
import {nearestHole,dropOffsets,moveWireEnd,recordWireEdit,applyWireEdits,boardOf} from '../../public/js/domain/layout-drag.mjs';
const draft=JSON.parse(fs.readFileSync(new URL('./traffic.fixture.json',import.meta.url)));
const plan=generateGeneralPlan(draft);
const board=boardOf(plan),pitch=board.mainSpan/(board.columns-1);
const railWire=plan.wires.find(w=>/R\dH/.test(w.from)&&/^B1:[A-J]/.test(w.to));
const col=+railWire.to.slice(4);
// Free holes on the same five-hole strip as the wire's board end.
const sameStrip=['A','B','C','D','E'].map(r=>'B1:'+r+col).filter(a=>a!==railWire.to);

test('drop point snaps to the nearest hole, or nothing far from holes',()=>{
  const p=hole('C7',board);
  assert.equal(nearestHole(plan,p.x+.4,p.y-.3),'B1:C7');
  const r=hole('R1H4',board);
  assert.equal(nearestHole(plan,r.x,r.y),'B1:R1H4');
  assert.equal(nearestHole(plan,-20,-20),null);
});
test('drag distance becomes the closest column and row offsets',()=>{
  const led=plan.components.find(c=>c.id==='LED0'),position=planPlacements(plan).LED0;
  const [best]=dropOffsets(plan,led,position,pitch*2.2,0);
  assert.deepEqual([best.dc,best.dr],[2,0]);
  const down=dropOffsets(plan,led,position,0,board.rows.B-board.rows.A);
  assert.deepEqual([down[0].dc,down[0].dr],[0,1]);
  assert.ok(dropOffsets(plan,led,position,.1,.1).every(o=>o.dc||o.dr),'no zero move is proposed');
});
test('a wire end moves within its strip and keeps the circuit',()=>{
  const moved=sameStrip.map(target=>{try{return [target,moveWireEnd(plan,railWire.id,'to',target)];}catch{return null;}}).find(Boolean);
  assert.ok(moved,'at least one free hole on the strip');
  const [target,next]=moved;
  assert.equal(next.wires.find(w=>w.id===railWire.id).to,target);
  assert.equal(next.wires.length,plan.wires.length);
  assert.deepEqual(next.nets,plan.nets);
});
test('wire ends cannot change conductor, land on used holes, or leave the Arduino',()=>{
  const other='B1:A'+(col+1);
  assert.throws(()=>moveWireEnd(plan,railWire.id,'to',other),/같은 연결 줄/);
  const used=plan.wires.find(w=>w!==railWire&&/^B1:[A-J]/.test(w.to)&&+w.to.slice(4)===col);
  const part=plan.components.flatMap(c=>c.terminals).find(t=>hole(t.hole.split(':')[1],board).bus===hole(railWire.to.split(':')[1],board).bus);
  if(part)assert.throws(()=>moveWireEnd(plan,railWire.id,'to',part.hole),/사용 중/);
  else assert.equal(used,undefined);
  const uno=plan.wires.find(w=>w.from.startsWith('UNO:'));
  assert.throws(()=>moveWireEnd(plan,uno.id,'from','B1:A1'),/아두이노/);
});
test('wire edits chain, and reapply only where the original end still exists',()=>{
  const [target]=sameStrip.map(t=>{try{moveWireEnd(plan,railWire.id,'to',t);return t;}catch{return null;}}).filter(Boolean);
  let edits=recordWireEdit([],railWire.net,railWire.to,target);
  edits=recordWireEdit(edits,railWire.net,target,railWire.to);
  assert.deepEqual(edits,[],'moving back cancels the edit');
  edits=recordWireEdit([],railWire.net,railWire.to,target);
  const {plan:again,edits:applied}=applyWireEdits(plan,edits);
  assert.equal(again.wires.find(w=>w.id===railWire.id).to,target);
  assert.equal(applied.length,1);
  assert.equal(applyWireEdits(plan,[{net:railWire.net,from:'B1:J30',to:'B1:I30'}]).edits.length,0);
});
test('drop targets avoid other devices',async()=>{
  const {feasibleSpots,nearestSpot}=await import('../../public/js/domain/layout-drag.mjs');
  const {isMovablePart}=await import('../../public/js/domain/general-plan.mjs');
  const {componentObstacle}=await import('../../public/js/domain/footprints.mjs');
  const led=plan.components.find(c=>c.id==='LED0'),position=planPlacements(plan).LED0;
  const spots=feasibleSpots(plan,led,position,{isDevice:isMovablePart});
  assert.ok(spots.length>10);
  const others=plan.components.filter(c=>c.id!=='LED0'&&isMovablePart(c)).map(componentObstacle);
  assert.ok(spots.every(s=>others.every(o=>!(s.body.x1<o.x2&&s.body.x2>o.x1&&s.body.y1<o.y2&&s.body.y2>o.y1))));
  assert.equal(nearestSpot(spots,spots[5].x,spots[5].y),spots[5]);
});
test('wire end targets are the free holes on the same conductor',async()=>{
  const {wireEndTargets}=await import('../../public/js/domain/layout-drag.mjs');
  const targets=wireEndTargets(plan,railWire.id,'to');
  const bus=hole(railWire.to.split(':')[1],board).bus;
  assert.ok(targets.length>=1);
  assert.ok(targets.every(t=>hole(t.address.split(':')[1],board).bus===bus&&t.address!==railWire.to));
  assert.deepEqual(wireEndTargets(plan,plan.wires.find(w=>w.from.startsWith('UNO:')).id,'from'),[]);
});
test('a dragged part can always go back to where it was',async()=>{
  const {feasibleSpots,nearestSpot}=await import('../../public/js/domain/layout-drag.mjs');
  const {isMovablePart}=await import('../../public/js/domain/general-plan.mjs');
  const led=plan.components.find(c=>c.id==='LED0'),spots=feasibleSpots(plan,led,planPlacements(plan).LED0,{isDevice:isMovablePart});
  const home=spots.find(s=>s.home);
  assert.ok(home);assert.deepEqual([home.dc,home.dr],[0,0]);
  assert.equal(nearestSpot(spots,home.x,home.y),home);
  assert.equal(spots.filter(s=>!s.dc&&!s.dr).length,1);
});

// Swapping places: a part dropped on another trades places with it.
import {swapSpot as swapSpotOf} from '../../public/js/domain/layout-drag.mjs';
import {generateGeneralPlan as makePlan,planPlacements as placementsOf} from '../../public/js/domain/general-plan.mjs';
import {readFileSync as readSwapFixture} from 'node:fs';
test('swapSpot sends each part to the other one\'s place, and the layout accepts the first pair', () => {
  const circuit=JSON.parse(readSwapFixture(new URL('./swap.fixture.json',import.meta.url),'utf8'));
  const plan=makePlan(circuit,1,{}),pos=placementsOf(plan),part=id=>plan.components.find(c=>c.id===id);
  const spot=swapSpotOf(plan,part('led_red'),part('led_yellow'),pos);
  assert.ok(spot&&spot.swap&&spot.with==='led_yellow');
  const [first]=spot.candidates;
  assert.deepEqual([first.led_red.col,first.led_yellow.col],[pos.led_yellow.col,pos.led_red.col]);
  assert.deepEqual([first.led_red.row,first.led_yellow.row],[pos.led_yellow.row,pos.led_red.row]);
  const swapped=makePlan(circuit,2,first),at=id=>swapped.components.find(c=>c.id===id).terminals[0].hole;
  assert.equal(at('led_red'),plan.components.find(c=>c.id==='led_yellow').terminals[0].hole);
  assert.equal(at('led_yellow'),plan.components.find(c=>c.id==='led_red').terminals[0].hole);
  // Parts of different kinds trade places too (an LED and a knob).
  const mixed=swapSpotOf(plan,part('led_blue'),part('pot1'),pos);
  assert.ok(mixed.candidates.some(c=>{try{makePlan(circuit,2,c);return true;}catch{return false;}}));
});
