import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateCircuit} from '../../public/js/domain/general-plan.mjs';
import {findDraftLayout} from '../../public/js/domain/draft-layout.mjs';
import {routeWires} from '../../public/js/domain/wire-routing.mjs';
import {optimizeConnections} from '../../public/js/domain/connection-placement.mjs';
import {hole} from '../../public/js/domain/circuit.mjs';
import {pinChoices} from '../../public/js/domain/pin-assignment.mjs';
import {diagram} from '../../public/js/domain/catalog.mjs';
import {acceptDraft,emptyProjectState,canReviewProposal} from '../../public/js/domain/planning.mjs';
const fixture=()=>JSON.parse(readFileSync(new URL('./rgb-module.fixture.json',import.meta.url)));
test('confirmed B G R minus module reaches approval without inventing external resistors',()=>{
 const d=fixture(),before=structuredClone(d),plan=findDraftLayout(d);
 assert.deepEqual(d,before);assert.deepEqual(plan.nets,d.nets);assert.equal(plan.components.length,2);
 const rgb=plan.components.find(c=>c.id==='RGB');assert.deepEqual(rgb.terminals.map(t=>t.label),['B','G','R','COM']);assert.deepEqual(rgb.pins,{R:'D11',G:'D10',B:'D9'});
 assert.ok(routeWires(plan).every(r=>r.points));assert.equal(plan.wires.filter(w=>w.from==='UNO:GND').length,1);
 assert.match(diagram(rgb.type),/부품 다이어그램/);
 const s=emptyProjectState();acceptDraft(s,{circuit:d,questions:[],choices:[],readyForApproval:true},d.behavior,{plan});assert.ok(canReviewProposal(s));assert.equal(s.plan,null);
 const pins=pinChoices(d,'UNO:D9');assert.equal(pins.find(p=>p.pin==='D3').disabled,false);assert.equal(pins.find(p=>p.pin==='D10').disabled,true);assert.equal(pins.find(p=>p.pin==='D8').disabled,true);
});
test('bare RGB remains protected and unknown modules cannot bypass resistor confirmation',()=>{
 const d=fixture();delete d.parts[1].currentLimiting;assert.throws(()=>validateCircuit(d),/저항 내장/);
 d.parts[1].currentLimiting='onboard';d.parts[1].catalogId='rgb-led';assert.throws(()=>validateCircuit(d),/220Ω 이상의 저항/);
 d.parts[1].catalogId='rgb-led-module';delete d.parts[1].variant;assert.throws(()=>validateCircuit(d),/극성/);
});

test('RGB data sockets group above the part, including saved split layouts, without changing nets',()=>{
 const d=fixture(),plan=findDraftLayout(d);
 const split={...plan,wires:plan.wires.map(w=>w.from==='UNO:D11'?{...w,to:w.to.replace(':A',':E')}:w)};
 const grouped=optimizeConnections(split),data=grouped.wires.filter(w=>/^UNO:D(9|10|11)$/.test(w.from));
 assert.equal(new Set(data.map(w=>w.to.split(':')[1][0])).size,1);
 assert.ok(data.every(w=>hole(w.to.split(':')[1]).y<hole(grouped.components.find(c=>c.id==='RGB').terminals[0].hole.split(':')[1]).y));
 assert.deepEqual(grouped.components,split.components);assert.deepEqual(grouped.nets,split.nets);
 for(let i=0;i<split.wires.length;i++)for(const side of ['from','to']){const a=split.wires[i][side],b=grouped.wires[i][side];assert.equal(a.startsWith('UNO:')?a:hole(a.split(':')[1]).bus,b.startsWith('UNO:')?b:hole(b.split(':')[1]).bus);}
 assert.ok(routeWires(grouped).every(w=>w.points));
});
