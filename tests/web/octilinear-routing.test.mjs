import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {generateGeneralPlan} from '../../public/js/domain/general-plan.mjs';
import {routeWires,octilinear} from '../../public/js/domain/wire-routing.mjs';
const plan=generateGeneralPlan(JSON.parse(fs.readFileSync(new URL('./traffic.fixture.json',import.meta.url))));
const angleOk=(a,b)=>{const dx=Math.abs(b.x-a.x),dy=Math.abs(b.y-a.y);return dx<1e-6||dy<1e-6||Math.abs(dx-dy)<1e-6;};
const length=ps=>ps.slice(1).reduce((n,p,i)=>n+Math.hypot(p.x-ps[i].x,p.y-ps[i].y),0);

test('every wire uses only horizontal, vertical and 45° segments',()=>{
  // Arduino wires add a short stub straight out of the header pin.
  for(const r of routeWires(plan)){assert.ok(r.points.length<=(r.unoPin?4:3),r.id);for(let i=1;i<r.points.length;i++)assert.ok(angleOk(r.points[i-1],r.points[i]),r.id);}
});
test('the path is the shortest octilinear one: one straight leg plus one diagonal',()=>{
  const a={x:0,y:0},b={x:10,y:4},ps=octilinear(a,b);
  assert.deepEqual(ps,[a,{x:6,y:0},b]);
  assert.ok(Math.abs(length(ps)-(6+4*Math.SQRT2))<1e-9);
  assert.deepEqual(octilinear(a,b,false),[a,{x:4,y:4},b]);
  assert.deepEqual(octilinear(a,{x:0,y:7}),[a,{x:0,y:7}]);
  assert.deepEqual(octilinear(a,{x:3,y:3}),[a,{x:3,y:3}]);
});
test('routing never fails, so layouts are not rejected for blocked wires',()=>{
  assert.ok(routeWires(plan).every(r=>r.points&&r.d));
});
