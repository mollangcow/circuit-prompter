import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {generateGeneralPlan} from '../../public/js/domain/general-plan.mjs';
import {routeWires} from '../../public/js/domain/wire-routing.mjs';
import {renderBoard} from '../../public/js/domain/assembly-guide.mjs';
import {UNO,UNO_SCALE,UNO_UPRIGHT,UNO_PINS,unoPlacement,toBoard,assignUnoPins,withUnoGap} from '../../public/js/domain/arduino-board.mjs';
import {boardProfile,hole} from '../../public/js/domain/board-profile.mjs';
const plan=generateGeneralPlan(JSON.parse(fs.readFileSync(new URL('./traffic.fixture.json',import.meta.url))));
const board=boardProfile('measured-400-v1');

test('plans use the 400-hole breadboard',()=>{
  assert.equal(plan.breadboardProfile,'measured-400-v1');
});
test('headers follow the UNO R4 WiFi datasheet layout, including the D7–D8 gap',()=>{
  const at=label=>UNO_PINS.find(p=>p.label===label);
  assert.equal(UNO_PINS.filter(p=>p.label==='GND').length,3);
  assert.ok(Math.abs(at('D7').x-at('D8').x-160*.0254)<1e-9);
  assert.ok(Math.abs(at('D0').x-at('D1').x-2.54)<1e-9);
  assert.equal(at('A0').header,'bottom');assert.equal(at('D13').header,'top');
  // Datasheet: digital header housing starts 17.29 mm from the left edge, power header 26.42 mm.
  assert.ok(Math.abs(at('SCL').x-(17.29+1.27))<.3);assert.ok(Math.abs(at('BOOT').x-(26.42+1.27))<.3);
});
test('the Uno stands upright left or right of the breadboard, digital header facing it',()=>{
  const left=unoPlacement(board,'left'),right=unoPlacement(board,'right');
  assert.ok(UNO_UPRIGHT.height>UNO_UPRIGHT.width,'upright');
  assert.ok(left.x+UNO_UPRIGHT.width<0);assert.ok(right.x>board.width);
  const d0=UNO_PINS.find(p=>p.label==='D0'),a0=UNO_PINS.find(p=>p.label==='A0');
  assert.ok(toBoard(left,d0).x>left.x+UNO_UPRIGHT.width/2&&toBoard(left,a0).x<left.x+UNO_UPRIGHT.width/2);
  assert.ok(toBoard(right,d0).x<right.x+UNO_UPRIGHT.width/2&&toBoard(right,a0).x>right.x+UNO_UPRIGHT.width/2);
  // Header runs vertically: neighbouring pins share x and differ by one pitch in y.
  const d1=UNO_PINS.find(p=>p.label==='D1');assert.equal(toBoard(left,d0).x,toBoard(left,d1).x);assert.ok(Math.abs(Math.abs(toBoard(left,d0).y-toBoard(left,d1).y)-2.54*UNO_SCALE)<1e-9);
  assert.ok(UNO_UPRIGHT.height<board.height,'drawn shorter than the breadboard');
});
test('every Arduino wire starts on its own header pin of the matching name',()=>{
  for(const side of ['left','right']){
    // The pins as placed for this plan (the Arduino stands further off with more leads).
    const p={...plan,arduinoSide:side},routes=routeWires(p),at=a=>hole(a.replace(/^B\d+:/,''),board),pins=withUnoGap(p,board,side,at,()=>assignUnoPins(p,board,side,at));
    for(const w of p.wires.filter(w=>[w.from,w.to].some(a=>a.startsWith('UNO:')))){
      const r=routes.find(x=>x.id===w.id),pin=pins.get(w.id),name=[w.from,w.to].find(a=>a.startsWith('UNO:')).slice(4);
      assert.equal(pin.label,name);const end=w.from.startsWith('UNO:')?r.points[0]:r.points.at(-1);
      assert.ok(Math.hypot(end.x-pin.x,end.y-pin.y)<1e-9,`${side} ${w.id}`);
    }
  }
});
test('the drawing contains the Uno and marks the used pins',()=>{
  const svg=renderBoard(plan,1,{connections:true});
  assert.match(svg,/class="cp22-uno"/);
  for(const pin of ['D2','D3','D4','D5','GND'])assert.match(svg,new RegExp(`data-pin="UNO:${pin}"`));
  assert.doesNotMatch(renderBoard(plan,1,{}),/cp22-uno/,'parts-only drawings omit the Arduino');
});
test('the drawing follows the chosen board, simplified, with only horizontal pin names',()=>{
  const draft=JSON.parse(fs.readFileSync(new URL('./traffic.fixture.json',import.meta.url)));
  for(const [id,name] of [['uno-r3','UNO R3'],['uno-r4-wifi','UNO R4 WiFi']]){
    const svg=renderBoard(generateGeneralPlan({...draft,board:id}),1,{connections:true});
    assert.match(svg,new RegExp(`aria-label="아두이노 ${name} `),id);
  }
  const wifi=renderBoard(generateGeneralPlan({...draft,board:'uno-r4-wifi'}),1,{connections:true});
  assert.equal((wifi.match(/fill="#9ca8b6"/g)||[]).length,96,'12 × 8 LED matrix');
  assert.deepEqual([UNO.width,UNO.height],[68.58,53.34],'datasheet outline, drawn at UNO_SCALE');
  assert.equal((wifi.match(/fill="#fff" stroke="#94a3b8"/g)||[]).length,4,'four mounting holes');
  const group=wifi.slice(wifi.indexOf('class="cp22-uno"'));const unoOnly=group.slice(0,group.indexOf('<path class="cp2-board-surface"'));
  assert.equal((unoOnly.match(/<text /g)||[]).length,UNO_PINS.length,'only pin names are written on the board');
  const uno=wifi.slice(wifi.indexOf('class="cp22-uno"'),wifi.indexOf('</g>',wifi.indexOf('data-pin="UNO:D2"')));
  assert.doesNotMatch(uno,/rotate\(/,'nothing is drawn rotated; the board itself stands upright');
  assert.match(uno,/>D2<\/text>/,'pin names read horizontally');
});

test('Arduino wires never pass through the board',()=>{
  const d=JSON.parse(fs.readFileSync(new URL('./ldr.fixture.json',import.meta.url)));
  const p=generateGeneralPlan({...d,board:'uno-r4-wifi'});
  for(const side of ['left','right']){
    p.arduinoSide=side;const pl=unoPlacement(board,side),x1=pl.x,x2=pl.x+UNO_UPRIGHT.width,y1=pl.y,y2=pl.y+UNO_UPRIGHT.height;
    const routes=routeWires(p).filter(r=>r.unoPin);assert.ok(routes.some(r=>!r.unoPin.near),'has a far-header wire');
    for(const r of routes){const inside=r.renderPoints.slice(1,-1).filter(q=>q.x>x1+3&&q.x<x2-3&&q.y>y1+.5&&q.y<y2-.5);assert.equal(inside.length,0,`${side} ${r.id}`);}
  }
});
test('looped wires only cross at right angles beside the Arduino, never on the run to the breadboard',()=>{
  const d=JSON.parse(fs.readFileSync(new URL('./ldr.fixture.json',import.meta.url)));
  const p=generateGeneralPlan({...d,board:'uno-r4-wifi'});
  for(const side of ['left','right']){
    p.arduinoSide=side;const rs=routeWires(p).filter(r=>r.unoPin&&!r.unoPin.near),edge=unoPlacement(board,side);
    for(let i=0;i<rs.length;i++)for(let j=i+1;j<rs.length;j++){const a=rs[i].points,b=rs[j].points;
      for(let m=1;m<a.length;m++)for(let n=1;n<b.length;n++){const p1=a[m-1],q1=a[m],p2=b[n-1],q2=b[n],den=(q1.x-p1.x)*(q2.y-p2.y)-(q1.y-p1.y)*(q2.x-p2.x);if(Math.abs(den)<1e-9)continue;
        const t=((p2.x-p1.x)*(q2.y-p2.y)-(p2.y-p1.y)*(q2.x-p2.x))/den,u=((p2.x-p1.x)*(q1.y-p1.y)-(p2.y-p1.y)*(q1.x-p1.x))/den;if(!(t>0&&t<1&&u>0&&u<1))continue;
        const dot=(q1.x-p1.x)*(q2.x-p2.x)+(q1.y-p1.y)*(q2.y-p2.y);assert.ok(Math.abs(dot)<1e-6,`${side}: crossing is perpendicular`);
        const x=p1.x+t*(q1.x-p1.x);assert.ok(side==='left'?x<edge.x:x>edge.x+UNO_UPRIGHT.width,`${side}: crossing sits beside the Arduino`);}}
  }
});
test('nested loops bend concentrically: outer radius = inner radius + spacing',()=>{
  const d=JSON.parse(fs.readFileSync(new URL('./ldr.fixture.json',import.meta.url)));
  const p=generateGeneralPlan({...d,board:'uno-r4-wifi'});p.arduinoSide='left';
  const loops=routeWires(p).filter(r=>r.unoPin&&!r.unoPin.near).map(r=>({r,corner:r.points[2]})).sort((a,b)=>a.corner.y-b.corner.y);
  const radius=x=>+[...x.r.d.matchAll(/A([\d.]+)/g)][1][1];
  // Lane spacing is 2.1: more than one wire's width (1 mm) between wires side by side.
  assert.ok(Math.abs(radius(loops[1])-radius(loops[0])-2.1)<1e-6);
  const centre=x=>({x:x.corner.x+radius(x),y:x.corner.y-radius(x)});
  assert.ok(Math.hypot(centre(loops[0]).x-centre(loops[1]).x,centre(loops[0]).y-centre(loops[1]).y)<1e-6,'same centre');
});
test('PWM pins carry a spelled-out PWM tag and every pad names its pin',async()=>{
  const {renderUno,UNO_PWM}=await import('../../public/js/domain/arduino-board.mjs');
  const svg=renderUno(board,'left',new Map(),'uno-r4-wifi');
  assert.deepEqual([...svg.matchAll(/data-uno-pin="(\w+)" data-pwm="true"/g)].map(m=>m[1]),UNO_PWM);
  assert.equal((svg.match(/class="cp22-pwm-mark"/g)||[]).length,UNO_PWM.length);
  assert.equal((svg.match(/>PWM<\/tspan>/g)||[]).length,UNO_PWM.length);assert.doesNotMatch(svg,/~/);
  for(const pin of ['D2','D13','A0','A5'])assert.match(svg,new RegExp(`data-uno-pin="${pin}"`));
});
test('Arduino runs never pass over another wire end or leg, and keep lane spacing',()=>{
  const p=generateGeneralPlan(JSON.parse(fs.readFileSync(new URL('./ldr.fixture.json',import.meta.url))));p.arduinoSide='left';
  const routes=routeWires(p),pt=a=>hole(String(a).replace(/^B\d+:/,''),board),ends=w=>[w.from,w.to].filter(a=>!String(a).startsWith('UNO:'));
  const dist=(q,a,b)=>{const dx=b.x-a.x,dy=b.y-a.y,l=dx*dx+dy*dy,t=l?Math.max(0,Math.min(1,((q.x-a.x)*dx+(q.y-a.y)*dy)/l)):0;return Math.hypot(a.x+t*dx-q.x,a.y+t*dy-q.y);};
  const marks=[...p.wires.flatMap(w=>ends(w).map(a=>({w:w.id,...pt(a)}))),...p.components.flatMap(c=>c.terminals.map(t=>({w:null,...pt(t.hole)})))];
  for(const r of routes.filter(r=>r.unoPin&&r.points.length>4)){
    const run=r.points.slice(3),own=ends(p.wires.find(w=>w.id===r.id)).map(pt);
    for(const m of marks){if(own.some(o=>Math.hypot(o.x-m.x,o.y-m.y)<1e-6))continue;
      for(let i=1;i<run.length;i++)assert.ok(dist(m,run[i-1],run[i])>=.9,`${r.id} runs over a mark at ${m.x.toFixed(1)},${m.y.toFixed(1)}`);}
  }
  // The 5V feed and the A0 lead must not run 0.47 apart along one diagonal.
  const diag=id=>{const ps=routes.find(r=>r.id===id).points;for(let i=1;i<ps.length;i++){const a=ps[i-1],b=ps[i];if(Math.abs(Math.abs(b.x-a.x)-Math.abs(b.y-a.y))<1e-6&&Math.abs(b.x-a.x)>.5)return a.x+a.y;}return null;};
  const five=p.wires.find(w=>w.from==='UNO:5V').id,a0=p.wires.find(w=>w.from==='UNO:A0').id;
  if(diag(five)!==null&&diag(a0)!==null)assert.ok(Math.abs(diag(five)-diag(a0))/Math.SQRT2>=1.09);
});
