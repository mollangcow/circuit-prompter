// The assembly guide's board drawing for one step, and its motion: earlier
// steps' items faint, the current step's at full strength, later ones left
// out; the rows to plug into tinted with their numbers; part name tags and
// the Arduino pin of each jumper wire end laid out in pixels over the drawing;
// items landing one by one going forward and lifting off going back.
import {renderBoard} from '../domain/assembly-guide.mjs';
import {hole,withBoardProfile,boardProfileId} from '../domain/board-profile.mjs';
import {displayName,facingSide} from '../domain/assembly-stages.mjs';
import {tagGroups,deviceGroups} from '../domain/board-groups.mjs';
import {plainPin} from '../domain/arduino-board.mjs';
import {labelColor} from '../domain/diagram-colors.mjs';
import {esc} from '../ui/dom.js';

export function stageBoard(plan,stages,index){
  const current=new Set(stages[index].targetIds),visible=new Set(stages.slice(0,index+1).flatMap(s=>s.targetIds));
  const parts=plan.components.filter(c=>current.has(c.id)).map(c=>c.id),wired=stages.slice(0,index+1).some(s=>s.items.some(i=>i.kind==='wire'));
  const box=document.createElement('div');
  box.innerHTML=renderBoard(plan,1,{step:{id:'stage',kind:'part',details:[]},selected:parts,connections:wired,interactive:true,showUno:true});
  const svg=box.querySelector('svg');if(!svg)return box;
  svg.removeAttribute('width');svg.removeAttribute('height');svg.setAttribute('aria-label',`${index+1}단계 부품과 점퍼선 위치`);
  // What earlier steps placed stays as faint context: parts at 16%, wires,
  // wire ends and Arduino pin marks at 12% (the drawing's own dimming is
  // 30% and 22%). The current step's items are set back to full below.
  for(const el of svg.querySelectorAll('[opacity=".3"]'))el.setAttribute('opacity','.16');
  for(const el of svg.querySelectorAll('[opacity=".22"]'))el.setAttribute('opacity','.12');
  for(const el of svg.querySelectorAll('[stroke-opacity=".22"]'))el.setAttribute('stroke-opacity','.12');
  for(const g of svg.querySelectorAll('[data-part]')){if(!visible.has(g.dataset.part))g.remove();else{g.removeAttribute('role');g.removeAttribute('tabindex');g.removeAttribute('aria-label');g.querySelector('.cp2-part-number')?.remove();}}
  // Wire ends carry no ids; match them by hole position.
  const ends=new Map();withBoardProfile(boardProfileId(plan),()=>{for(const w of plan.wires)for(const a of [w.from,w.to]){const h=String(a).replace(/^B\d+:/,'');if(String(a).startsWith('UNO:'))continue;const p=hole(h);ends.set(`${p.x},${p.y}`,(ends.get(`${p.x},${p.y}`)||[]).concat(w.id));}});
  for(const c of svg.querySelectorAll('.cp22-wire-end')){const ids=ends.get(`${c.getAttribute('cx')},${c.getAttribute('cy')}`)||[];if(ids.length&&!ids.some(id=>visible.has(id)))c.remove();else if(ids.some(id=>current.has(id)))c.setAttribute('opacity','1');}
  // No dotted node lines here: on 조립 the one thing to read is which row to
  // use (the tinted, dash-outlined rows below), and the dots crossed that outline.
  for(const link of svg.querySelectorAll('[data-node-members]'))link.remove();
  for(const path of svg.querySelectorAll('[data-wire]')){const id=path.dataset.wire;if(!visible.has(id))path.remove();else if(current.has(id)){path.setAttribute('stroke-opacity','1');path.setAttribute('stroke-width','.95');}}
  tagGroups(svg,plan);
  // TMP36: a ▲ just outside the body on the side its flat face must face, so
  // the leg order in the step list can be read. (A potentiometer's shaft,
  // drawn on the part, already shows which way its knob faces.)
  withBoardProfile(boardProfileId(plan),()=>{for(const c of plan.components){if(!visible.has(c.id)||c.mount==='external'||c.type!=='tmp36')continue;
    const at=a=>hole(String(a).replace(/^B\d+:/,'')),side=c.type==='potentiometer'?facingSide(c,at,'GND','VCC'):facingSide(c,at);if(!side)continue;
    const ps=c.terminals.map(t=>at(t.hole)),x1=Math.min(...ps.map(p=>p.x))-1.6,x2=Math.max(...ps.map(p=>p.x))+1.6,y1=Math.min(...ps.map(p=>p.y))-1.6,y2=Math.max(...ps.map(p=>p.y))+1.6,mx=(x1+x2)/2,my=(y1+y2)/2,k=1.1;
    const tip={bottom:[mx,y2+2.4],top:[mx,y1-2.4],right:[x2+2.4,my],left:[x1-2.4,my]}[side],[tx,ty]=tip,d={bottom:[0,1],top:[0,-1],right:[1,0],left:[-1,0]}[side];
    const pts=[[tx,ty],[tx-d[0]*k*1.4-d[1]*k,ty-d[1]*k*1.4-d[0]*k],[tx-d[0]*k*1.4+d[1]*k,ty-d[1]*k*1.4+d[0]*k]].map(p=>p.map(v=>v.toFixed(2)).join(',')).join(' ');
    const mark=document.createElementNS('http://www.w3.org/2000/svg','polygon');mark.setAttribute('class','cp22-facing-mark');mark.setAttribute('points',pts);svg.append(mark);}});
  // Every placed part is named (labels are laid out in pixels by placeBoardLabels).
  for(const g of svg.querySelectorAll('[data-part]')){const c=plan.components.find(x=>x.id===g.dataset.part);if(!c)continue;g.dataset.label=displayName(c);if(current.has(c.id))g.dataset.now='1';}
  const labels=document.createElement('div');labels.className='cp22-board-labels';labels.setAttribute('aria-hidden','true');box.append(labels);
  // The rows the current group goes into are tinted, and the parts
  // already placed on those rows (the guide's reference) get an outline.
  const busOf=a=>withBoardProfile(boardProfileId(plan),()=>hole(String(a).replace(/^B\d+:/,'')).bus);
  const endsOf=it=>it.kind==='part'?it.component.terminals.map(t=>t.hole):[it.wire.from,it.wire.to];
  const targets=new Set(stages[index].items.flatMap(endsOf).filter(a=>!String(a).startsWith('UNO:')).map(busOf));
  for(const bar of svg.querySelectorAll('.cp22-strip[data-bus],.cp22-rail[data-bus]'))bar.classList.toggle('is-target',targets.has(bar.dataset.bus));
  // Row numbers: only the rows to plug into now carry their number, at
  // the strip's outer end as printed on a breadboard, so nobody counts rows.
  for(const bar of svg.querySelectorAll('.cp22-strip.is-target[data-col]')){const x=+bar.getAttribute('x'),y=+bar.getAttribute('y'),w=+bar.getAttribute('width'),h=+bar.getAttribute('height'),top=bar.dataset.half==='top';
    const n=document.createElementNS('http://www.w3.org/2000/svg','text');n.setAttribute('class','cp22-row-num');n.dataset.bus=bar.dataset.bus;n.setAttribute('x',(x+w/2).toFixed(2));n.setAttribute('y',(top?y-.75:y+h+.75).toFixed(2));n.setAttribute('text-anchor','middle');n.setAttribute('dominant-baseline',top?'text-after-edge':'text-before-edge');n.textContent=bar.dataset.col;svg.append(n);}
  const earlier=stages.slice(0,index).flatMap(st=>st.items).filter(it=>it.kind==='part'&&endsOf(it).some(a=>targets.has(busOf(a)))).map(it=>it.id);
  // Earlier parts on those rows are the reference for where to plug: a bit
  // stronger than other context (30%) with a dashed outline.
  for(const id of earlier){const g=svg.querySelector(`[data-part="${CSS.escape(id)}"]`);g?.classList.add('is-ref');g?.setAttribute('opacity','.3');}
  // Nothing here is clickable or draggable: no native tooltips (they reset the
  // cursor when they pop up) and the plain arrow cursor (assembly.css).
  for(const t of svg.querySelectorAll('title'))t.remove();
  const pinUse=new Map();for(const w of plan.wires)for(const a of [w.from,w.to])if(String(a).startsWith('UNO:'))pinUse.set(a,(pinUse.get(a)||[]).concat(w.id));
  // Header pins whose wire is not placed yet look like any unused pin.
  for(const pin of svg.querySelectorAll('.cp2-external-pin')){const ids=pinUse.get(pin.dataset.pin)||[];
    if(!ids.some(id=>visible.has(id)))plainPin(pin);
    else if(ids.some(id=>current.has(id)))pin.setAttribute('opacity','1');}
  // The current step's jumper wires: beside each breadboard end, the Arduino
  // pin that end is joined to (its own other end on the Arduino, or the pin on
  // the same net: GND, 5V, D3...). A wire whose net reaches no Arduino pin gets
  // no chip. Positions in svg units, for placeBoardLabels.
  const board=plan.components.find(c=>c.mount==='board'),boardStrips=new Set(board?withBoardProfile(boardProfileId(plan),()=>board.terminals.map(t=>hole(t.hole.replace(/^B\d+:/,'')).bus)):[]);
  const pinOf=w=>{const own=[w.from,w.to].find(a=>String(a).startsWith('UNO:'));if(own)return own.slice(4);
    const net=(plan.nets||[]).find(n=>n.id===w.net)||(plan.nets||[]).find(n=>[w.from,w.to].some(a=>n.endpoints.includes(String(a))));
    return net?.endpoints.find(e=>String(e).startsWith('UNO:'))?.slice(4)||(net?.id==='GND'?'GND':null);};
  box._holeChips=withBoardProfile(boardProfileId(plan),()=>plan.wires.filter(w=>current.has(w.id)).flatMap(w=>{const pin=pinOf(w);if(!pin)return [];
    // The end on a power rail needs no chip when the other end is on a row:
    // the rail already says what it carries, and two chips per wire crowd.
    // The end at a board mounted on the breadboard needs none either: the pin is right there.
    const ends=[w.from,w.to].filter(a=>!String(a).startsWith('UNO:')&&!(/:[A-J]\d+$/.test(String(a))&&boardStrips.has(hole(String(a).replace(/^B\d+:/,'')).bus))),rows=ends.filter(a=>!/:R\d+H\d+$/.test(String(a)));
    // The chip takes the wire's own colour (as drawn, after the device tint).
    const color=svg.querySelector(`[data-wire="${CSS.escape(w.id)}"]`)?.getAttribute('stroke')||'#1C2433';
    return (rows.length?rows:ends).map(a=>{const p=hole(String(a).replace(/^B\d+:/,''));return {x:p.x,y:p.y,text:pin==='3V3'?'3.3V':pin,color,wire:w.id};});}));
  focusOnHover(box,svg,plan,current,visible,ends,busOf);
  return box;
}
// Hover focus: the row numbers are hidden (the wire tags stay); pointing at a
// part or jumper wire of this step (or clicking it, which keeps it until the next
// click) shows its group, the device with its resistors and wires, at full
// strength with its rows' numbers and its wires' tags, and fades the rest
// (assembly.css, has-focus). A part or wire of no group is its own unit.
function focusOnHover(box,svg,plan,current,visible,ends,busOf){
  const groups=deviceGroups(plan);
  const unitOf=el=>{
    const gid=el?.closest?.('[data-group]')?.dataset.group,g=gid&&groups.find(x=>x.id===gid);
    const ids=g?[...g.parts,...g.wires].filter(id=>visible.has(id)):[el?.closest?.('[data-part]')?.dataset.part||el?.closest?.('[data-wire]')?.dataset.wire].filter(Boolean);
    return ids.some(id=>current.has(id))?{key:ids.slice().sort().join(' '),ids:new Set(ids)}:null;};
  const apply=u=>{
    const ids=u?.ids||new Set(),wires=plan.wires.filter(w=>ids.has(w.id)),parts=plan.components.filter(c=>ids.has(c.id));
    const buses=new Set([...parts.flatMap(c=>c.terminals.map(t=>t.hole)),...wires.flatMap(w=>[w.from,w.to])].filter(a=>!String(a).startsWith('UNO:')).map(busOf));
    const pins=new Set(wires.flatMap(w=>[w.from,w.to]).filter(a=>String(a).startsWith('UNO:')));
    svg.classList.toggle('has-focus',!!u);
    for(const el of svg.querySelectorAll('[data-part],[data-wire],.cp22-wire-end,.cp2-external-pin,.cp22-strip[data-bus],.cp22-rail[data-bus],.cp22-row-num,.cp22-facing-mark')){
      const on=!!u&&(ids.has(el.dataset.part)||ids.has(el.dataset.wire)||(el.dataset.bus&&buses.has(el.dataset.bus))||(el.classList.contains('cp22-wire-end')&&(ends.get(`${el.getAttribute('cx')},${el.getAttribute('cy')}`)||[]).some(id=>ids.has(id)))||(el.dataset.pin&&pins.has(el.dataset.pin)));
      el.classList.toggle('is-focus',on);}
    for(const el of box.querySelectorAll('.cp22-hole-chip,.cp22-board-label'))el.classList.toggle('is-focus',!!u&&(ids.has(el.dataset.wire)||ids.has(el.dataset.part)));};
  let pinned=null,shown=null;
  const show=u=>{if((u?.key||'')===(shown?.key||''))return;shown=u;apply(u);};
  box.addEventListener('pointerover',e=>{if(!pinned)show(unitOf(e.target));});
  box.addEventListener('pointerleave',()=>{if(!pinned)show(null);});
  box.addEventListener('click',e=>{const u=unitOf(e.target);pinned=u&&u.key!==pinned?.key?u:null;show(pinned||u);});
  // Chips and labels are laid out again (resize, step motion): keep the focus on the new ones.
  box._refocus=()=>apply(shown);
}

// "상단 + 레일" reads like "상단 and 레일": the rail's sign is shown as a
// symbol, a red disc with + or a blue disc with −, between the words.
export const signs=text=>esc(text).replace(/([+−]) 레일/g,(m,s)=>`<i class="cp22-sign ${s==='+'?'is-plus':'is-minus'}" role="img" aria-label="${s==='+'?'플러스':'마이너스'}">${s}</i> 레일`);
// Part name tags over the board at a fixed text size (the drawing itself is
// scaled down to fit), set away from their part like callouts: a dot on the
// part's middle and a thin leader line out to the tag. Each tag tries rings of
// spots around its part (above, below, the sides and the corners, nearer
// first) and takes the one that covers the fewest parts, other tags, jumper
// wires and dash-outlined target rows; the current step's parts are placed first so they get the
// best spots.
export function placeBoardLabels(box){
  const layer=box?.querySelector('.cp22-board-labels'),svg=box?.querySelector('svg'),origin=box?.getBoundingClientRect();if(!layer||!svg||!origin.width)return;
  // Measured on screen, laid out in the box's own (untransformed) pixels: the
  // board is often mid-move or scaled when this runs (a stage switch carries
  // and scales the panes), and screen pixels would leave every label and dot
  // off its part once the move ends.
  const kx=box.offsetWidth/origin.width||1,ky=box.offsetHeight/origin.height||1,X=x=>(x-origin.left)*kx,Y=y=>(y-origin.top)*ky;
  const W=box.offsetWidth,H=box.offsetHeight,rel=r=>({x1:X(r.left),y1:Y(r.top),x2:X(r.right),y2:Y(r.bottom)});
  // A part's box from its own rect, mapped with the drawing's matrix: a part
  // that is still animating in (scaled, shifted; placeStep) or out must not
  // move its label, which would then stay off the part once it lands.
  const root=svg.getScreenCTM(),boxOf=g=>{const r=g.querySelector(':scope>rect'),x=+r.getAttribute('x'),y=+r.getAttribute('y'),w=+r.getAttribute('width'),h=+r.getAttribute('height');
    if(!root)return rel(r.getBoundingClientRect());const a=new DOMPoint(x,y).matrixTransform(root),b=new DOMPoint(x+w,y+h).matrixTransform(root);return {x1:X(Math.min(a.x,b.x)),y1:Y(Math.min(a.y,b.y)),x2:X(Math.max(a.x,b.x)),y2:Y(Math.max(a.y,b.y))};};
  // Only the parts of the current step are named; the others are context.
  const parts=[...svg.querySelectorAll('[data-label][data-now]')].map(g=>({g,r:boxOf(g)}));
  // Wires as sample points (and their end dots), in the box's pixels.
  const wirePts=[],wireOf=[];
  for(const path of svg.querySelectorAll('[data-wire]')){let L=0;try{L=path.getTotalLength();}catch{}const m=path.getScreenCTM();if(!L||!m)continue;
    for(let t=0;t<=L;t+=Math.max(.6,L/80)){const q=path.getPointAtLength(t),sp=new DOMPoint(q.x,q.y).matrixTransform(m);wirePts.push([X(sp.x),Y(sp.y)]);wireOf.push(path.dataset.wire);}}
  for(const dot of svg.querySelectorAll('.cp22-wire-end')){const r=rel(dot.getBoundingClientRect());wirePts.push([(r.x1+r.x2)/2,(r.y1+r.y2)/2]);wireOf.push(null);}
  // Wire ends and part legs: a wire tag covers neither.
  const centre=el=>{const r=rel(el.getBoundingClientRect());return [(r.x1+r.x2)/2,(r.y1+r.y2)/2];};
  const endPts=[...svg.querySelectorAll('.cp22-wire-end')].map(centre),legPts=[...svg.querySelectorAll('[data-part] .cp22-terminal')].map(centre);
  // The Arduino's pins and their names: a wire tag never covers one (a tag on D11 hid D11 and D10).
  const pinMarks=[...svg.querySelectorAll('.cp22-uno :is(.cp22-uno-pad,.cp22-pin-hit,text)')].map(el=>rel(el.getBoundingClientRect())).filter(r=>r.x2>r.x1&&r.y2>r.y1);
  // The rows to plug into now (dash-outlined) must stay readable too.
  const targets=[...svg.querySelectorAll('.cp22-strip.is-target,.cp22-rail.is-target,.cp22-facing-mark,.cp22-row-num')].map(el=>{const r=rel(el.getBoundingClientRect());return {x1:r.x1-2,y1:r.y1-2,x2:r.x2+2,y2:r.y2+2};});
  const NS='http://www.w3.org/2000/svg',lines=document.createElementNS(NS,'svg');lines.setAttribute('class','cp22-label-leaders');lines.setAttribute('width',W);lines.setAttribute('height',H);
  const tags=parts.map(p=>{const tag=document.createElement('span');tag.className='cp22-board-label'+(p.g.dataset.now?' is-now':'');tag.textContent=p.g.dataset.label;tag.dataset.part=p.g.dataset.part;return tag;});
  layer.replaceChildren(lines,...tags);
  const hit=(a,b)=>a.x1<b.x2&&b.x1<a.x2&&a.y1<b.y2&&b.y1<a.y2,placed=[],leaders=[];
  // Segment tests, so leaders never cross each other or run under another tag.
  const ccw=(a,b,c)=>(c[1]-a[1])*(b[0]-a[0])>(b[1]-a[1])*(c[0]-a[0]);
  const cross=(a,b,c,d)=>ccw(a,c,d)!==ccw(b,c,d)&&ccw(a,b,c)!==ccw(a,b,d);
  const through=(a,b,r)=>{if(Math.max(a[0],b[0])<r.x1||Math.min(a[0],b[0])>r.x2||Math.max(a[1],b[1])<r.y1||Math.min(a[1],b[1])>r.y2)return false;
    const c=[[r.x1,r.y1],[r.x2,r.y1],[r.x2,r.y2],[r.x1,r.y2]];return [0,1,2,3].some(i=>cross(a,b,c[i],c[(i+1)%4]))||(a[0]>r.x1&&a[0]<r.x2&&a[1]>r.y1&&a[1]<r.y2);};
  // Pin chips, set before the part names: a chip must stay on its
  // own wire, while a name can go anywhere with its leader, so the names make
  // room for the chips. Beside each breadboard end of the current step's wires, the
  // Arduino pin it is joined to, with no line; set where it covers no tag,
  // leader, part, target row or other chip, and as few wires as can be.
  const m=svg.getScreenCTM();
  // Parts, and the Arduino with its pin labels.
  const chips=[],partBoxes=[...[...svg.querySelectorAll('[data-part]')].filter(g=>g.querySelector(':scope>rect')).map(boxOf),...[...svg.querySelectorAll('.cp22-uno')].map(u=>rel(u.getBoundingClientRect()))];
  for(const c of m?box._holeChips||[]:[]){
    const sp=new DOMPoint(c.x,c.y).matrixTransform(m),px=X(sp.x),py=Y(sp.y);
    const chip=document.createElement('span');chip.className='cp22-hole-chip';chip.dataset.wire=c.wire;chip.textContent=c.text;
    if(/^#[0-9a-f]{6}$/i.test(c.color)){chip.style.background=c.color;chip.style.color=labelColor(c.color);}layer.append(chip);
    // Jumper wire tags: laid over its own wire, anywhere along it (it need
    // not sit by the hole), where it covers no other wire, no wire end or leg,
    // no Arduino pin or pin name, no part, no row to plug into now and no other
    // tag. Among the free spots, the one nearest the breadboard end; the
    // Arduino end of the wire loses a little (the Arduino has its own pin
    // labels). Only when every spot on the wire covers a pin, an end or a tag
    // does the tag sit beside its hole instead.
    const w=chip.offsetWidth,h=chip.offsetHeight;let best=null;
    const cover=(a,q)=>Math.max(0,Math.min(a.x2,q.x2)-Math.max(a.x1,q.x1))*Math.max(0,Math.min(a.y2,q.y2)-Math.max(a.y1,q.y1));
    const rate=(b,base)=>{if(b.x1<2||b.y1<2||b.x2>W-2||b.y2>H-2)return;
      const pad={x1:b.x1-3,y1:b.y1-3,x2:b.x2+3,y2:b.y2+3},inPad=([qx,qy])=>qx>pad.x1&&qx<pad.x2&&qy>pad.y1&&qy<pad.y2;
      let others=0;wirePts.forEach((q,k)=>{if(wireOf[k]!==c.wire&&wireOf[k]!==null&&inPad(q))others++;});
      const dots=endPts.filter(inPad).length+legPts.filter(inPad).length+pinMarks.filter(r=>hit(pad,r)).length*10;
      const blocked=[...placed,...chips].filter(q=>hit(pad,q)).length+leaders.filter(l=>through(l[0],l[1],pad)).length;
      const onParts=partBoxes.reduce((n,r)=>n+cover(pad,r),0),onRows=targets.reduce((n,q)=>n+cover(pad,q),0);
      // Never: a pin, wire end, leg, or another tag or leader. Then, as little as
      // can be: a part, a row to plug into, a neighbouring wire (in a bundle the
      // middle wire's tag can only sit across its neighbours).
      const score=dots*1e5+blocked*1e5+(others?1e3+others*20:0)+(onParts?3e3+onParts:0)+(onRows?2e3+onRows:0)+base;
      if(!best||score<best.score)best={b,score};};
    {const own=wirePts.map((q,k)=>[q,k]).filter(([,k])=>wireOf[k]===c.wire).map(([q])=>q),far=own.reduce((m,q)=>Math.max(m,Math.hypot(q[0]-px,q[1]-py)),0);
      // The wire passes under the tag: through its middle, or nearer one side
      // when that keeps the tag off something.
      for(const q of own){const dist=Math.hypot(q[0]-px,q[1]-py);for(const [ox,oy] of [[0,0],[-.3,0],[.3,0],[0,-.25],[0,.25]])rate({x1:q[0]-w/2+ox*w,y1:q[1]-h/2+oy*h,x2:q[0]+w/2+ox*w,y2:q[1]+h/2+oy*h},dist*.25+(far&&dist>far*.85?40:0)+(ox||oy?4:0));}}
    // Beside the hole: only when every spot on the wire covers a pin, an end or a tag.
    for(const d of [6,10,16,24,34])for(const [dx,dy] of [[1,-1],[-1,-1],[1,1],[-1,1],[0,-1],[0,1],[1,0],[-1,0]]){
      const x=dx>0?px+d:dx<0?px-d-w:px-w/2,y=dy>0?py+d:dy<0?py-d-h:py-h/2;rate({x1:x,y1:y,x2:x+w,y2:y+h},5e4+d*2);}
    const b=best?.b||{x1:px+6,y1:py-6-h,x2:px+6+w,y2:py-6};chips.push(b);chip.style.transform=`translate(${Math.round(b.x1)}px,${Math.round(b.y1)}px)`;
  }
  // Where a leader meets its tag: the nearest point on the tag's outline. The
  // tag has 9px rounded corners, so near a corner the point is on the arc (the
  // box's own corner would leave the line short of the visible edge).
  const end=(b,cx,cy)=>{const R=Math.min(9,(b.x2-b.x1)/2,(b.y2-b.y1)/2),x=Math.max(b.x1,Math.min(cx,b.x2)),y=Math.max(b.y1,Math.min(cy,b.y2));
    const kx=x<b.x1+R?b.x1+R:x>b.x2-R?b.x2-R:null,ky=y<b.y1+R?b.y1+R:y>b.y2-R?b.y2-R:null;if(kx===null||ky===null)return [x,y];
    const dx=cx-kx,dy=cy-ky,l=Math.hypot(dx,dy)||1;return [kx+dx/l*R,ky+dy/l*R];};
  const cover=(a,t)=>Math.max(0,Math.min(a.x2,t.x2)-Math.max(a.x1,t.x1))*Math.max(0,Math.min(a.y2,t.y2)-Math.max(a.y1,t.y1));
  // The leader starts on the part's body, never on a leg marker: from the
  // body's centre, the centres of its drawn details (an LED's dome, a
  // potentiometer's shaft, a TMP36's D, a switch's button) and points along
  // the capsule, the one furthest from every leg (the centre while that is
  // clear). In drawing units, then mapped like the part box.
  const anchor=g=>{const r=g.querySelector(':scope>rect'),x=+r.getAttribute('x'),y=+r.getAttribute('y'),w=+r.getAttribute('width'),h=+r.getAttribute('height');
    const legs=[...g.querySelectorAll('.cp22-terminal')].map(t=>[+t.getAttribute('cx'),+t.getAttribute('cy'),+t.getAttribute('r')+.25]);
    const k=root?Math.hypot(root.a,root.b)||1:1,dot=3.5/k+.15,clear=([px,py])=>Math.min(Infinity,...legs.map(([lx,ly,lr])=>Math.hypot(px-lx,py-ly)-lr-dot));
    const centre=[x+w/2,y+h/2],cands=[centre];
    for(const el of g.querySelectorAll('.cp22-part-art>*')){try{const b=el.getBBox();cands.push([b.x+b.width/2,b.y+b.height/2]);}catch{}}
    for(const fx of [.2,.35,.5,.65,.8])for(const fy of [.2,.5,.8])cands.push([x+w*fx,y+h*fy]);
    const best=clear(centre)>=0?centre:cands.reduce((m,c)=>clear(c)>clear(m)?c:m,centre);
    if(!root)return null;const q=new DOMPoint(best[0],best[1]).matrixTransform(root);return [X(q.x),Y(q.y)];};
  const info=parts.map((p,i)=>{const [cx,cy]=anchor(p.g)||[(p.r.x1+p.r.x2)/2,(p.r.y1+p.r.y2)/2];return {p,w:tags[i].offsetWidth,h:tags[i].offsetHeight,cx,cy,b:null,seg:null};});
  // Spots around a part: above, below, the sides and the corners, at growing
  // distances, and along each side (start, middle, end), inside the board.
  const spots=o=>{const {p,w,h,cx,cy}=o,out=[];
    for(const d of [12,22,32,44,58,74,92,112,136,164,196])for(const [dx,dy] of [[0,-1],[0,1],[1,0],[-1,0],[1,-1],[-1,-1],[1,1],[-1,1]])for(const s of dx&&dy?[0]:[-1,-.5,0,.5,1]){
      const x=dx>0?p.r.x2+d:dx<0?p.r.x1-d-w:cx-w/2+s*w,y=dy>0?p.r.y2+d:dy<0?p.r.y1-d-h:cy-h/2+s*h;
      const b={x1:x,y1:y,x2:x+w,y2:y+h};if(b.x1<2||b.y1<2||b.x2>W-2||b.y2>H-2)continue;out.push({b,d,diag:!!(dx&&dy),off:Math.abs(s)});}
    return out;};
  // A leader or tag must never touch another tag, leader or leader dot (a
  // dot is a 3.5px circle at the leader's start): those count as forbidden.
  const near=(q,a,b)=>{const dx=b[0]-a[0],dy=b[1]-a[1],l=dx*dx+dy*dy,t=l?Math.max(0,Math.min(1,((q[0]-a[0])*dx+(q[1]-a[1])*dy)/l)):0;return Math.hypot(a[0]+t*dx-q[0],a[1]+t*dy-q[1]);};
  const DOT=7,inBox=(q,r)=>q[0]>r.x1-DOT&&q[0]<r.x2+DOT&&q[1]>r.y1-DOT&&q[1]<r.y2+DOT;
  const clash=(o,seg,b,q)=>cross(seg[0],seg[1],q.seg[0],q.seg[1])||through(seg[0],seg[1],q.b)||through(q.seg[0],q.seg[1],b)||hit(b,q.b)
    ||near([q.cx,q.cy],seg[0],seg[1])<DOT||near([o.cx,o.cy],q.seg[0],q.seg[1])<DOT||inBox([q.cx,q.cy],b)||inBox([o.cx,o.cy],q.b);
  // Every part on the board (this step's and earlier ones) and every leg
  // marker, in the box's pixels: a tag never sits on a part, and a leader
  // never runs over a leg marker (its own part's included).
  const mapBox=b=>{if(!root)return null;const a=new DOMPoint(b.x,b.y).matrixTransform(root),c=new DOMPoint(b.x+b.width,b.y+b.height).matrixTransform(root);return {x1:X(Math.min(a.x,c.x)),y1:Y(Math.min(a.y,c.y)),x2:X(Math.max(a.x,c.x)),y2:Y(Math.max(a.y,c.y))};};
  const bodies=[...svg.querySelectorAll('[data-part]')].flatMap(g=>[...g.querySelectorAll(':scope>rect,:scope>.cp22-body-ext')].map(el=>{try{return mapBox(el.getBBox());}catch{return null;}})).filter(Boolean);
  const pins=root?[...svg.querySelectorAll('[data-part] .cp22-terminal')].map(t=>{const q=new DOMPoint(+t.getAttribute('cx'),+t.getAttribute('cy')).matrixTransform(root),k=Math.hypot(root.a,root.b);return [X(q.x),Y(q.y),(+t.getAttribute('r')+.25)*k];}):[];
  const offLimits=(seg,b)=>bodies.some(r=>hit(b,{x1:r.x1-2,y1:r.y1-2,x2:r.x2+2,y2:r.y2+2}))||pins.some(([px,py,pr])=>near([px,py],seg[0],seg[1])<pr+1.5);
  // Cost of a spot for label i against every other label already set.
  // The wire chips are set already: a name or its leader never covers one.
  const onChip=(seg,b)=>chips.some(r=>hit(b,r)||through(seg[0],seg[1],r));
  const cost=(i,c)=>{const o=info[i],b=c.b,pad={x1:b.x1-3,y1:b.y1-3,x2:b.x2+3,y2:b.y2+3},seg=[[o.cx,o.cy],end(b,o.cx,o.cy)];let n=offLimits(seg,b)||onChip(seg,pad)?1e5:0;
    for(const [j,q] of info.entries()){if(j===i||!q.b)continue;
      if(clash(o,seg,pad,q))n+=1e5;}
    return n+targets.reduce((m,t)=>m+cover(pad,t),0)*.35+wirePts.filter(([px,py])=>px>pad.x1&&px<pad.x2&&py>pad.y1&&py<pad.y2).length*4+c.d*.4+(c.diag?3:0)+c.off*2;};
  const settle=i=>{let best=null;for(const c of spots(info[i])){const v=cost(i,c);if(!best||v<best.v)best={c,v};}
    const o=info[i];o.b=best?.c.b||(()=>{const x1=Math.max(0,Math.min(W-o.w,o.cx-o.w/2)),y1=Math.max(0,o.p.r.y1-o.h-4);return {x1,y1,x2:x1+o.w,y2:y1+o.h};})();o.seg=[[o.cx,o.cy],end(o.b,o.cx,o.cy)];return best?.v??Infinity;};
  // Repair: a label whose leader still crosses another (or runs under a tag)
  // is placed again against all the others, a few rounds, until none do.
  const tangled=i=>{const o=info[i];return offLimits(o.seg,o.b)||onChip(o.seg,o.b)||info.some((q,j)=>j!==i&&clash(o,o.seg,o.b,q));};
  // On a small, crowded board the first labels can take every free spot of
  // a later one, so the whole layout is tried in several orders (as given,
  // reversed, each rotation) and the one with fewest broken rules is kept.
  const layout=order=>{for(const o of info){o.b=null;o.seg=null;}order.forEach(settle);
    for(let round=0;round<6;round++){const bad=order.filter(tangled);if(!bad.length)break;for(const i of [...bad].reverse())settle(i);}
    return {bad:info.filter((o,i)=>tangled(i)).length,at:info.map(o=>({b:o.b,seg:o.seg}))};};
  const ids=info.map((o,i)=>i),orders=[ids,[...ids].reverse(),...ids.slice(1).map(k=>[...ids.slice(k),...ids.slice(0,k)])];
  let best=null;for(const order of orders){const r=layout(order);if(!best||r.bad<best.bad)best=r;if(!best.bad)break;}
  best?.at.forEach((a,i)=>Object.assign(info[i],a));
  info.forEach((o,i)=>{const b=o.b,tag=tags[i],[ex,ey]=o.seg[1],cx=o.cx,cy=o.cy,p=o.p;
    placed.push(b);leaders.push(o.seg);tag.style.transform=`translate(${Math.round(b.x1)}px,${Math.round(b.y1)}px)`;
    const now=p.g.dataset.now?' is-now':'';
    const line=document.createElementNS(NS,'line');line.setAttribute('class','cp22-label-leader'+now);for(const [k,v] of [['x1',cx],['y1',cy],['x2',ex],['y2',ey]])line.setAttribute(k,v.toFixed(1));
    const dot=document.createElementNS(NS,'circle');dot.setAttribute('class','cp22-label-dot'+now);dot.setAttribute('cx',cx.toFixed(1));dot.setAttribute('cy',cy.toFixed(1));dot.setAttribute('r','3.5');
    dot.dataset.part=line.dataset.part=p.g.dataset.part;lines.append(line,dot);
  });
  box._refocus?.();
}
// The step's items go in one after another, in step order: a part drops into
// place, a jumper wire draws itself from one end to the other and its far end
// dot lands when the line arrives.
// Step changes take the same time whatever the jump: an item sequence is
// built at its natural pace, then its delays and durations are scaled so
// the last item ends at STEP_MS.
export const STEP_MS=620;
function playScaled(list,end,total=STEP_MS){const k=end>0?total/end:1;for(const [el,frames,o] of list)el.animate(frames,{...o,delay:o.delay*k,duration:o.duration*k});return end>0?total:0;}
// Returns when the last item has landed (ms).
export function placeStep(box,items){
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return 0;
  const svg=box.querySelector('svg');if(!svg)return 0;const list=[];let end=0;
  const ends=[...svg.querySelectorAll('.cp22-wire-end')],near=p=>ends.find(c=>Math.hypot(+c.getAttribute('cx')-p.x,+c.getAttribute('cy')-p.y)<1.6);
  let at=120;
  for(const item of items){
    if(item.kind==='part'){
      const g=svg.querySelector(`[data-part="${CSS.escape(item.id)}"]`);if(!g)continue;
      g.style.transformBox='fill-box';g.style.transformOrigin='center';
      list.push([g,[{opacity:0,transform:'translateY(-1.5px) scale(1.25)'},{opacity:1,transform:'none'}],{duration:320,delay:at,easing:'cubic-bezier(.2,.8,.2,1)',fill:'backwards'}]);
      end=Math.max(end,at+320);at+=110;continue;
    }
    const path=svg.querySelector(`[data-wire="${CSS.escape(item.id)}"]`);if(!path)continue;
    let length=0;try{length=path.getTotalLength();}catch{}if(!length)continue;
    const duration=Math.min(460,220+length*3),dash=`${length} ${length}`;
    list.push([path,[{strokeDasharray:dash,strokeDashoffset:length},{strokeDasharray:dash,strokeDashoffset:0}],{duration,delay:at,easing:'cubic-bezier(.45,0,.2,1)',fill:'backwards'}]);
    const [first,last]=[near(path.getPointAtLength(0)),near(path.getPointAtLength(length))];
    for(const [dot,when] of [[first,at],[last,at+duration-60]])if(dot)list.push([dot,[{opacity:0},{opacity:dot.getAttribute('opacity')||1}],{duration:160,delay:when,fill:'backwards'}]);
    end=Math.max(end,at+duration+100);at+=Math.round(duration*.45);
  }
  return playScaled(list,end);
}
// Going back: the items of the steps being undone leave the board, last placed
// first. A part lifts off and fades, a jumper wire draws itself back to its
// start, and its end dots, links and name tag fade with it. Returns how long
// it takes, so the old drawing can stay until everything is gone.
export function liftStep(box,items){
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return 0;
  const svg=box.querySelector('svg');if(!svg)return 0;
  const ends=[...svg.querySelectorAll('.cp22-wire-end')],near=p=>ends.filter(c=>Math.hypot(+c.getAttribute('cx')-p.x,+c.getAttribute('cy')-p.y)<1.6);
  // (Each element it moves is marked is-lifting: showBoard lifts them off a copy that shows only them.)
  const list=[],out=(el,delay,duration=180)=>{if(el){el.classList.add('is-lifting');list.push([el,[{opacity:getComputedStyle(el).opacity},{opacity:0}],{duration,delay,easing:'ease-in',fill:'forwards'}]);}};
  let at=0,end=0;
  for(const item of [...items].reverse()){
    for(const link of svg.querySelectorAll('[data-node-members]'))if(link.dataset.nodeMembers.split(' ').includes(item.id))out(link,at,140);
    if(item.kind==='part'){
      const g=svg.querySelector(`[data-part="${CSS.escape(item.id)}"]`);if(!g)continue;
      g.style.transformBox='fill-box';g.style.transformOrigin='center';g.classList.add('is-lifting');
      list.push([g,[{opacity:1,transform:'none'},{opacity:0,transform:'translateY(-1.5px) scale(1.2)'}],{duration:220,delay:at,easing:'cubic-bezier(.4,0,1,1)',fill:'forwards'}]);
      for(const el of box.querySelectorAll(`.cp22-board-labels [data-part="${CSS.escape(item.id)}"]`))out(el,at,160);
      end=Math.max(end,at+220);at+=70;continue;
    }
    const path=svg.querySelector(`[data-wire="${CSS.escape(item.id)}"]`);if(!path)continue;
    let length=0;try{length=path.getTotalLength();}catch{}if(!length)continue;
    const duration=Math.min(320,160+length*2),dash=`${length} ${length}`;
    path.classList.add('is-lifting');list.push([path,[{strokeDasharray:dash,strokeDashoffset:0},{strokeDasharray:dash,strokeDashoffset:length}],{duration,delay:at,easing:'cubic-bezier(.55,0,.8,.2)',fill:'forwards'}]);
    for(const dot of [...near(path.getPointAtLength(length)),...near(path.getPointAtLength(0))])out(dot,at,duration);
    end=Math.max(end,at+duration);at+=Math.round(duration*.4);
  }
  // Going back, the old drawing then fades (200 ms from 80 ms before the
  // end), so the lift gets STEP_MS-120 and both directions take STEP_MS.
  return playScaled(list,end,STEP_MS-120);
}
