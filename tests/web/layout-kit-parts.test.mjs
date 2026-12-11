// Layout of a typical kit circuit — three LEDs, a 택트 스위치, a 가변저항 and a
// 조도센서 — are laid out with the LEDs side by side on top, the inputs side by side below,
// and the same layout whatever order the AI lists the parts in.
import test from 'node:test';
import assert from 'node:assert/strict';
import {generateGeneralPlan} from '../../public/js/domain/general-plan.mjs';
import {passOvers,endsBelowParts} from '../../public/js/domain/connection-placement.mjs';
import {readFileSync} from 'node:fs';
import {hole} from '../../public/js/domain/circuit.mjs';
import {withBoardProfile} from '../../public/js/domain/board-profile.mjs';

const draft={title:'t',behavior:'x',board:'uno-r3',parts:[
  {id:'LED1',catalogId:'led-red',pinOrder:['A','K']},{id:'LED2',catalogId:'led-yellow',pinOrder:['A','K']},{id:'LED3',catalogId:'led-green',pinOrder:['A','K']},
  {id:'R1',catalogId:'resistor',value:'220',pinOrder:['1','2']},{id:'R2',catalogId:'resistor',value:'220',pinOrder:['1','2']},{id:'R3',catalogId:'resistor',value:'220',pinOrder:['1','2']},
  {id:'SW1',catalogId:'pushbutton',pinOrder:['A1','B1','A2','B2']},{id:'POT1',catalogId:'potentiometer',pinOrder:['VCC','WIPER','GND']},
  {id:'LDR1',catalogId:'ldr',pinOrder:['1','2']},{id:'R4',catalogId:'resistor',value:'10000',pinOrder:['1','2']}],
  nets:[{id:'d9',endpoints:['UNO:D9','R1:1']},{id:'a1',endpoints:['R1:2','LED1:A']},{id:'d10',endpoints:['UNO:D10','R2:1']},{id:'a2',endpoints:['R2:2','LED2:A']},
    {id:'d11',endpoints:['UNO:D11','R3:1']},{id:'a3',endpoints:['R3:2','LED3:A']},{id:'btn',endpoints:['UNO:D2','SW1:A1']},{id:'pot',endpoints:['UNO:A0','POT1:WIPER']},
    {id:'5V',endpoints:['UNO:5V','POT1:VCC','LDR1:1']},{id:'sense',endpoints:['LDR1:2','R4:1','UNO:A1']},
    {id:'GND',endpoints:['UNO:GND','LED1:K','LED2:K','LED3:K','SW1:B1','POT1:GND','R4:2']}]};
const rows=c=>c.terminals.map(t=>t.hole.split(':')[1][0]);
const col=c=>Math.min(...c.terminals.map(t=>+t.hole.split(':')[1].slice(1)));
const layout=p=>Object.fromEntries(p.components.map(c=>[c.id,c.terminals.map(t=>t.hole).join(' ')]));

// The big parts (택트 스위치, 가변저항) at the board's two ends, the 조도센서 between.
test('LEDs side by side on top, inputs side by side below, 스위치 · 조도센서 · 가변저항 left to right',()=>{
  const p=generateGeneralPlan(draft),by=id=>p.components.find(c=>c.id===id);
  for(const id of ['LED1','LED2','LED3'])assert.ok(rows(by(id)).every(r=>'ABCDE'.includes(r)),id+' on top');
  for(const id of ['POT1','LDR1'])assert.ok(rows(by(id)).every(r=>'FGHIJ'.includes(r)),id+' below');
  assert.ok(rows(by('LDR1')).every(r=>r==='J'),'the 조도센서 in the bottom row, its wires above it');
  assert.ok(rows(by('SW1')).some(r=>'FGHIJ'.includes(r)),'the 택트 스위치 reaches the lower half (it straddles the groove)');
  assert.ok(col(by('SW1'))<col(by('LDR1'))&&col(by('LDR1'))<col(by('POT1')),'inputs in one row, not stacked');
  assert.equal(col(by('SW1')),1,'the switch at the left end');assert.equal(Math.max(...by('POT1').terminals.map(t=>+t.hole.split(':')[1].slice(1))),30,'the 가변저항 at the right end');
  assert.ok(col(by('LED1'))<col(by('LED2'))&&col(by('LED2'))<col(by('LED3')));
  assert.equal(passOvers(p),0,'no wire over a part or an end');
  assert.equal(endsBelowParts(p),0,'wire ends below parts (the 조도센서 at row J)');
});

test('the same layout whatever order the parts come in',()=>{
  const base=layout(generateGeneralPlan(draft));
  for(const parts of [[...draft.parts].reverse(),[...draft.parts.slice(6),...draft.parts.slice(0,6)],[draft.parts[8],draft.parts[2],draft.parts[6],draft.parts[0],draft.parts[7],...draft.parts.filter((_,i)=>![8,2,6,0,7].includes(i))]]){
    const p=generateGeneralPlan({...draft,parts});
    assert.deepEqual(layout(p),base);
    assert.deepEqual(p.components.map(c=>c.id),parts.map(x=>x.id),'components keep the AI order (numbering)');
  }
});

// Each LED's resistor on its cathode (right) side: the last LED's resistor must still find room
// at the board's end instead of going one strip off its LED with a jumper wire between them.
const ownStrip=p=>withBoardProfile(p.breadboardProfile,()=>{const bus=a=>hole(a.split(':')[1]).bus;
  return p.components.filter(c=>c.type==='resistor').every(r=>r.terminals.some(t=>p.components.some(c=>c.type!=='resistor'&&c.terminals.some(u=>bus(u.hole)===bus(t.hole)))));});
test('every resistor shares a strip with the part it serves, the resistors on either side',()=>{
  const p0=JSON.parse(readFileSync(new URL('./cathode-resistors.fixture.json',import.meta.url),'utf8'));
  for(const d of [draft,p0]){const p=generateGeneralPlan(d);assert.ok(ownStrip(p),d.title);assert.equal(endsBelowParts(p),0,'wire ends below parts (the 조도센서 at row J)');}
});
// Plus marks: a white plus inside each red (+) leg dot.
test('the red (+) leg dots carry a plus',async()=>{
  const {renderBoard}=await import('../../public/js/domain/assembly-guide.mjs');
  const svg=renderBoard(generateGeneralPlan(draft),1,{paper:true});
  assert.equal((svg.match(/class="cp22-plus"/g)||[]).length,(svg.match(/fill="#dc2626" stroke="#fff"/g)||[]).length);
  assert.ok((svg.match(/class="cp22-plus"/g)||[]).length>=4);   // three LEDs' long legs and the 가변저항's VCC
});

// The generated layout follows a layout arranged by hand: LEDs in row E 8 columns apart from column 6, resistors in row C, the 조도센서 and the
// 가변저항 in row J.
test('the generated layout is the one arranged by hand',()=>{
  const d=JSON.parse(readFileSync(new URL('./user-layout.fixture.json',import.meta.url),'utf8'));
  const user='btn1@E1/E3/H1/H3 ldr1@J13/J14 res_ldr@I14/I17 pot1@J26/J28/J30 led_red@E14/E17 res_red@C17/C20 led_yellow@E22/E25 res_yellow@C25/C28 led_green@E6/E9 res_green@C9/C12';
  const p=generateGeneralPlan(d),at=Object.fromEntries(p.components.map(c=>[c.id,c.terminals.map(t=>t.hole.split(':')[1]).join('/')]));
  for(const item of user.split(' ')){const [id,holes]=item.split('@');assert.equal(at[id],holes,id);}
  assert.equal(endsBelowParts(p),0);assert.equal(passOvers(p),0);
});

// Supply leads: the Arduino's 5V and GND leads to the rails do not cross each other
// (GND must not run over the 5V lead by the rails' end).
test('the 5V and GND leads to the rails do not cross',async()=>{
  const {routeWires}=await import('../../public/js/domain/wire-routing.mjs');
  const cross=(a,b,c,d)=>{const o=(p,q,r)=>Math.sign((q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x));return o(a,b,c)*o(a,b,d)<0&&o(c,d,a)*o(c,d,b)<0;};
  for(const d of [draft,JSON.parse(readFileSync(new URL('./user-layout.fixture.json',import.meta.url),'utf8'))]){
    const p=generateGeneralPlan(d);withBoardProfile(p.breadboardProfile,()=>{const r=routeWires(p),v=p.wires.findIndex(w=>/UNO:5V/.test(w.from+w.to)),g=p.wires.findIndex(w=>/UNO:GND/.test(w.from+w.to));
      const a=r[v].points,b=r[g].points;for(let i=1;i<a.length;i++)for(let j=1;j<b.length;j++)assert.ok(!cross(a[i-1],a[i],b[j-1],b[j]),d.title);});
  }
});
