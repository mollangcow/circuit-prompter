import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {generateGeneralPlan} from '../../public/js/domain/general-plan.mjs';
import {partInfoHtml,partTitle,resistorBands} from '../../public/js/domain/part-info.mjs';
import {renderBoard} from '../../public/js/domain/assembly-guide.mjs';
const plan=generateGeneralPlan(JSON.parse(fs.readFileSync(new URL('./ldr.fixture.json',import.meta.url))));
const part=id=>plan.components.find(c=>c.id===id);
test('resistor colour bands follow the 4-band code',()=>{
  assert.deepEqual(resistorBands(10000),['갈색','검정','주황','금색']);
  assert.deepEqual(resistorBands(220),['빨강','빨강','갈색','금색']);
  assert.equal(resistorBands(4.7),null);
});
test('a part card names the part and lists its legs, without the Arduino pin',()=>{
  assert.equal(partTitle(part('R1')),'저항 10kΩ');
  const led=partInfoHtml(plan,part('LED1'));
  assert.match(led,/<strong>초록 LED<\/strong>/);assert.match(led,/출력장치/);
  // One line per leg: a red dot for the long + leg, a black one for the short − leg.
  assert.match(led,/<i style="background:#\w+"><\/i><span>\+ 긴 다리<\/span><b>[A-J]\d+<\/b><i style="background:#\w+"><\/i><span>− 짧은 다리<\/span><b>[A-J]\d+<\/b>/);
  assert.deepEqual([...led.matchAll(/<i style="background:(#\w+)">/g)].map(m=>m[1]),['#dc2626','#111827']);
  assert.match(led,/class="cp22-tip-art"><svg/,'the card starts with the part drawing');
  assert.doesNotMatch(led,/<dt>아두이노<\/dt>/,'the pin is drawn as a wire on the board');
  const r=partInfoHtml(plan,part('R1'));assert.match(r,/보조부품/);
  // Bands appear as named swatches and on the drawn resistor, in code order.
  assert.deepEqual([...r.matchAll(/<span class="cp22-band"><i style="background:(#\w+)"><\/i>([^<]+)</g)].map(m=>m[2]),['갈색','검정','주황','금색']);
  assert.deepEqual([...r.matchAll(/<rect data-band [^>]*fill="(#\w+)"/g)].map(m=>m[1]),['#8b5a2b','#1f2329','#f08a24','#c9a227']);
});
test('a device group card shows its drawing and name',async()=>{
  const {deviceCardHtml}=await import('../../public/js/domain/part-info.mjs');
  const card=deviceCardHtml(part('LDR1'));
  assert.match(card,/cp22-tip-art/);assert.match(card,/<strong>조도센서/);
});
test('name tags are no longer printed on the board',()=>{
  assert.doesNotMatch(renderBoard(plan,1,{connections:true}),/cp22-group-label/);
});
test('crossing wires are drawn whole: no gaps, masks or white halos',()=>{
  const svg=renderBoard(plan,1,{connections:true});
  assert.doesNotMatch(svg,/<mask|mask="url|cp22-wire-gap|cp22-wire-halo/);
  assert.equal((svg.match(/<path data-wire=/g)||[]).length,plan.wires.length);
});
test('each wire end on a strip has a dashed link to the part leg it reaches',()=>{
  const svg=renderBoard(plan,1,{connections:true});
  const links=[...svg.matchAll(/class="cp22-node-link"[^>]* x1="([\d.-]+)" y1="([\d.-]+)" x2="([\d.-]+)" y2="([\d.-]+)"/g)];
  assert.ok(links.length>0);
  for(const l of links)assert.ok(Math.abs(+l[1]-+l[3])<1e-6,'links run along the strip (same column)');
});
test('legs sharing a strip are linked too, and links sit under the parts',()=>{
  const svg=renderBoard(plan,1,{connections:true});
  const pairs=[...svg.matchAll(/data-node-members="([^"]+)"/g)].map(m=>m[1].split(' '));
  const led=plan.components.find(c=>c.id==='LED1'),resistor=plan.components.find(c=>c.id==='R2');
  assert.ok(pairs.some(p=>p.includes(led.id)&&p.includes(resistor.id)),'LED and its resistor share a strip and are linked');
  assert.ok(svg.lastIndexOf('cp22-node-link')<svg.indexOf('class="cp2-io-part"'),'links are drawn before (under) the parts');
});
test('legs are white-ringed dots whose fill shows polarity, with one stroke width',()=>{
  const svg=renderBoard(plan,1,{connections:true}),legs=[...svg.matchAll(/<circle class="cp22-terminal[^"]*"[^>]*fill="([^"]+)" stroke="([^"]+)" stroke-width="([^"]+)"/g)];
  assert.ok(legs.length>0);
  assert.deepEqual([...new Set(legs.map(l=>l[2]+' '+l[3]))],['#fff .4']);
  assert.ok(legs.some(l=>l[1]==='#dc2626')&&legs.some(l=>l[1]==='#111827'),'+ red and − black fills');
});
test('rails read − + from the top on both sides, like the measured board and the planner',()=>{
  const svg=renderBoard(plan,1,{connections:true}),tint=[...svg.matchAll(/cp22-rail cp22-rail-(plus|minus)" data-bus="[^"]+" d="M[\d.-]+ ([\d.-]+)/g)].map(m=>[+m[2],m[1]]).sort((a,b)=>a[0]-b[0]).map(x=>x[1]);
  assert.deepEqual(tint.filter((t,i)=>t!==tint[i-1]),['minus','plus','minus','plus']);
  // The printed tint follows the class: red-ish for +, blue-ish for −.
  for(const m of svg.matchAll(/cp22-rail-(plus|minus)"[^>]*fill="(#\w+)"/g))assert.equal(m[2],m[1]==='plus'?'#f8e1e1':'#dfe8f9');
  // Supply wires land on + rails and GND on − rails.
  const railOf=a=>/R(\d)H/.exec(a)?.[1];
  for(const w of plan.wires){const r=railOf(w.from)??railOf(w.to);if(r===undefined)continue;assert.equal(['1','3'].includes(r),w.net!=='GND',w.id);}
});
