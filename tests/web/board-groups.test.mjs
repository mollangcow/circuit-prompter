import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {generateGeneralPlan} from '../../public/js/domain/general-plan.mjs';
import {deviceGroups,deviceLabel,partMark} from '../../public/js/domain/board-groups.mjs';
const plan=generateGeneralPlan(JSON.parse(fs.readFileSync(new URL('./traffic.fixture.json',import.meta.url))));

test('each LED groups with its own series resistor and wires',()=>{
  const groups=deviceGroups(plan);
  assert.deepEqual(groups.map(g=>g.id),['SW1','LED0','LED1','LED2']);
  for(const [led,resistor] of [['LED0','R0'],['LED1','R1'],['LED2','R2']])assert.deepEqual(groups.find(g=>g.id===led).parts.sort(),[led,resistor].sort());
  const drive=plan.wires.find(w=>w.from==='UNO:D3'||w.to==='UNO:D3');
  assert.ok(groups.find(g=>g.id==='LED0').wires.includes(drive.id));
  const claimed=groups.flatMap(g=>g.parts);assert.equal(new Set(claimed).size,claimed.length,'no part belongs to two devices');
});
test('labels name devices and mark supporting parts by value',()=>{
  assert.equal(deviceLabel(plan.components.find(c=>c.id==='LED0')),'빨강 LED');
  assert.equal(deviceLabel(plan.components.find(c=>c.id==='SW1')),'택트 스위치');
  assert.equal(partMark({type:'resistor',value:'10000'}),'10k');
  assert.equal(partMark({type:'resistor',value:'220'}),'220');
});
test('sensor supply and data wires join the sensor group, even through a jumper strip',()=>{
  const draft={title:'조도',behavior:'x',board:'uno-r3',parts:[{id:'LDR1',catalogId:'ldr',name:'조도센서',pinOrder:['1','2']},{id:'R1',catalogId:'resistor',value:'10000',pinOrder:['1','2']},{id:'LED1',catalogId:'led-green',pinOrder:['A','K']},{id:'R2',catalogId:'resistor',value:'220',pinOrder:['1','2']}],
    nets:[{id:'5V',endpoints:['LDR1:1','UNO:5V']},{id:'sense',endpoints:['LDR1:2','R1:1','UNO:A0']},{id:'GND',endpoints:['R1:2','UNO:GND','LED1:K']},{id:'d1',endpoints:['UNO:D2','R2:1']},{id:'a1',endpoints:['R2:2','LED1:A']}]};
  const p=generateGeneralPlan(draft),ldr=deviceGroups(p).find(g=>g.id==='LDR1');
  // 5V for one part only goes straight from the Arduino to its strip, no rail.
  const five=p.wires.filter(w=>w.net==='5V');assert.equal(five.length,1);assert.doesNotMatch(five[0].from+five[0].to,/R\dH/);
  assert.ok(ldr.wires.includes(five[0].id));
  // The shared GND rail feed belongs to no single group.
  const gnd=p.wires.find(w=>w.from==='UNO:GND'||w.to==='UNO:GND');assert.ok(deviceGroups(p).every(g=>!g.wires.includes(gnd.id)));

  assert.ok(ldr.wires.includes(p.wires.find(w=>w.from==='UNO:A0'||w.to==='UNO:A0').id),'UNO:A0');
  // Rename nets on the wires: grouping must not depend on net names.
  const renamed={...p,wires:p.wires.map(w=>({...w,net:'x-'+w.id}))};
  const again=deviceGroups(renamed).find(g=>g.id==='LDR1');
  for(const id of [five[0].id,p.wires.find(w=>w.from==='UNO:A0'||w.to==='UNO:A0').id])assert.ok(again.wires.includes(id),'renamed '+id);
  assert.ok(!again.wires.includes(p.wires.find(w=>w.from==='UNO:D2'||w.to==='UNO:D2').id));
});

test('a 조도센서 disc is part of its body: no other part is packed under it',async()=>{
  const {componentBody}=await import('../../public/js/domain/footprints.mjs');
  const draft={title:'조도',behavior:'x',board:'uno-r3',parts:[{id:'LDR1',catalogId:'ldr',name:'조도센서',pinOrder:['1','2']},{id:'R1',catalogId:'resistor',value:'10000',pinOrder:['1','2']}],
    nets:[{id:'5V',endpoints:['LDR1:1','UNO:5V']},{id:'sense',endpoints:['LDR1:2','R1:1','UNO:A0']},{id:'GND',endpoints:['R1:2','UNO:GND']}]};
  const p=generateGeneralPlan(draft),ldr=p.components.find(c=>c.id==='LDR1'),r=p.components.find(c=>c.id==='R1');
  // The disc's side: above the legs, below them in the bottom row J.
  const body=componentBody(ldr),legs=componentBody({...ldr,type:'x'}),inJ=ldr.terminals.every(t=>/:J\d+$/.test(t.hole));
  assert.ok(inJ?body.y2>legs.y2+3:body.y1<legs.y1-3,'the disc reaches beyond the legs on its side');
  // Bodies, not packing boxes: the resistor sits right behind the sensor so the wires go in beyond it.
  const a=componentBody(ldr),b=componentBody(r);assert.ok(!(a.x1<b.x2&&a.x2>b.x1&&a.y1<b.y2&&a.y2>b.y1),'the resistor stays off the disc');
});
