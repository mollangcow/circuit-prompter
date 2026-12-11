// The Arduino drawn beside the breadboard so jumper wires end on real
// header pins. Geometry follows the official UNO R4 WiFi
// datasheet (ABX00087, "Board Topology" and "Mounting Holes And Board
// Outline"): 68.58 × 53.34 mm, 45° chamfers on the right edge, four Ø3.2 mm
// holes, USB-C and DC jack on the left edge. The R3 shares the outline,
// holes and headers; its parts are drawn simplified.
// The board stands upright beside the breadboard (digital header facing it)
// and is drawn at SCALE so it stays shorter than the breadboard; inside it
// only the pin names are written.
import {octilinear} from './wire-path.mjs';
import {runsAlong} from './route-check.mjs';
const MIL=.0254;
// Board-local frame (landscape, y down, origin top-left): USB on the left
// edge, digital header along the top, power/analog header along the bottom.
export const UNO={width:68.58,height:53.34};
// PWM-capable pins ("~" on the real silkscreen; UNO R3 and R4 alike).
export const UNO_PWM=['D3','D5','D6','D9','D10','D11'];
const PIN_INSET=2;
const TOP=[...Array.from({length:8},(_,i)=>['D'+i,2500-i*100]),...['D8','D9','D10','D11','D12','D13','GND','AREF','SDA','SCL'].map((label,i)=>[label,1640-i*100])];
const BOTTOM=[['BOOT',1100],['IOREF',1200],['RESET',1300],['3V3',1400],['5V',1500],['GND',1600],['GND',1700],['VIN',1800],...Array.from({length:6},(_,i)=>['A'+i,2000+i*100])];
export const UNO_PINS=[...TOP.map(([label,x],i)=>({label,key:'top'+i,x:x*MIL,y:PIN_INSET,header:'top'})),...BOTTOM.map(([label,x],i)=>({label,key:'bottom'+i,x:x*MIL,y:UNO.height-PIN_INSET,header:'bottom'}))];
const OUTLINE=[[0,0],[66.04,0],[66.04,13.35],[68.58,15.89],[68.58,48.2],[66.04,50.74],[66.04,53.34],[0,53.34]];
const HOLES=[[15.24,2.54],[13.97,50.8],[66.04,17.78],[66.04,45.72]];
// GAP leaves room between the Arduino and the breadboard for the vertical
// legs of the header-side leads, clear of the breadboard's outline.
const GAP=8,SCALE=.72;
export const UNO_SCALE=SCALE;
export const UNO_UPRIGHT={width:UNO.height*SCALE,height:UNO.width*SCALE};
// Left of the breadboard: turned clockwise (USB and DC jack point up, digital
// header faces the breadboard). Right: turned the other way.
export function unoPlacement(board,side='left'){
  const y=(board.height-UNO_UPRIGHT.height)/2;
  return side==='right'?{side,x:board.width+gapNow,y,clockwise:false}:{side,x:-gapNow-UNO_UPRIGHT.width,y,clockwise:true};
}
// Lead spacing: the leads of the facing header run side by side
// between the Arduino and the breadboard, each a lane (SPACING) apart, so with
// many of them the Arduino stands further off (never nearer than GAP). The gap
// holds for one plan while it is routed and drawn (withUnoGap).
let gapNow=GAP;
export function withUnoGap(plan,board,side,holePoint,fn){
  const prev=gapNow;gapNow=GAP;
  try{const near=[...assignUnoPins(plan,board,side,holePoint).values()].filter(p=>p.near).length;
    gapNow=Math.max(GAP,2+1.3+SPACING*Math.max(0,near-1));return fn();}
  finally{gapNow=prev;}
}
export function toBoard(place,p){return place.clockwise?{x:place.x+SCALE*(UNO.height-p.y),y:place.y+SCALE*p.x}:{x:place.x+SCALE*p.y,y:place.y+SCALE*(UNO.width-p.x)};}
function rectOn(place,r){const a=toBoard(place,{x:r.x,y:r.y}),b=toBoard(place,{x:r.x+r.w,y:r.y+r.h});return {x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),w:Math.abs(a.x-b.x),h:Math.abs(a.y-b.y)};}
// Parts per model, board-local mm, measured from the datasheet figures.
const USB_C={x:-1.2,y:11.2,w:7.4,h:8.9},JACK={x:-2,y:40.3,w:14.4,h:9};
export const UNO_MODELS={
  'uno-r4-wifi':{name:'UNO R4 WiFi',usb:USB_C,parts:[
    {kind:'button',x:3.1,y:1,w:6.3,h:6.3},
    {kind:'esp32',x:.3,y:24.3,w:20.8,h:15.5},   // the R4 WiFi's own ESP32-S3 Wi-Fi module
    {kind:'chip',x:46.8,y:11.9,w:11.5,h:11.5},
    {kind:'matrix',x:33,y:25.7,w:26,h:16.9},
  ]},
  'uno-r3':{name:'UNO R3',usb:{x:-6.3,y:9.5,w:16,h:12},parts:[
    {kind:'button',x:3.1,y:1,w:6.3,h:6.3},
    {kind:'chip',x:28,y:31,w:35,h:9},
  ]},
};
const modelOf=id=>UNO_MODELS[id]||UNO_MODELS['uno-r3'];
export function unoBounds(board,side,model){const place=unoPlacement(board,side),{usb}=modelOf(model),rs=[{x:0,y:0,w:UNO.width,h:UNO.height},usb,JACK].map(r=>rectOn(place,r));
  return {x1:Math.min(...rs.map(r=>r.x)),x2:Math.max(...rs.map(r=>r.x+r.w)),y1:Math.min(...rs.map(r=>r.y)),y2:Math.max(...rs.map(r=>r.y+r.h))};}
const norm=label=>({'3.3V':'3V3'})[label]||label;
// Each wire gets its own header pin; several GND wires spread over the three
// GND pins, nearest first. Returns Map(wireId -> pin in drawing coordinates;
// `toward` is the x direction of the breadboard, `near` marks the header
// that faces it).
export function assignUnoPins(plan,board,side,holePoint){
  const place=unoPlacement(board,side),taken=new Set(),out=new Map(),toward=side==='right'?-1:1;
  const wires=[...plan.wires].filter(w=>[w.from,w.to].some(a=>a.startsWith('UNO:')));
  const near=w=>{const a=[w.from,w.to].find(x=>!x.startsWith('UNO:'));const p=a?holePoint(a):{x:0,y:0};return Math.abs(p.x-(place.x+UNO_UPRIGHT.width/2));};
  for(const w of wires.sort((a,b)=>near(a)-near(b))){
    const label=norm([w.from,w.to].find(a=>a.startsWith('UNO:')).slice(4)),other=[w.from,w.to].find(a=>!a.startsWith('UNO:')),target=other?holePoint(other):null;
    const options=UNO_PINS.filter(p=>p.label===label).map(p=>({p,at:toBoard(place,p)}));if(!options.length)continue;
    const free=options.filter(o=>!taken.has(o.p.key)),pool=free.length?free:options;
    const pick=target?pool.sort((a,b)=>Math.hypot(a.at.x-target.x,a.at.y-target.y)-Math.hypot(b.at.x-target.x,b.at.y-target.y))[0]:pool[0];
    taken.add(pick.p.key);out.set(w.id,{...pick.p,...pick.at,toward,near:pick.p.header==='top'});
  }
  return out;
}
// Full path of each Arduino wire, pin to hole. Wires never cross the board:
// the facing header steps straight out; the far header steps outward and goes
// around the nearer end (top or bottom). Nested loops are spaced 1.1 mm and
// bend concentrically (outer radius = inner radius + spacing). Returns
// Map(wireId -> {points, radius(corner) for roundedPath}).
// Lead spacing: side by side, wires keep more than one wire's width
// (1 mm, the current step's) of space between them: 2.1 mm centre to centre.
const SPACING=2.1,BEND=1.6,CLEAR=.9;
// Geometry helpers for scoring candidate routes.
const segDist=(q,a,b)=>{const dx=b.x-a.x,dy=b.y-a.y,l=dx*dx+dy*dy,t=l?Math.max(0,Math.min(1,((q.x-a.x)*dx+(q.y-a.y)*dy)/l)):0;return Math.hypot(a.x+t*dx-q.x,a.y+t*dy-q.y);};
const segs=pts=>pts.slice(1).map((b,i)=>[pts[i],b]);
const crosses=([a,b],[c,d])=>{const o=(p,q,r)=>Math.sign((q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x));return o(a,b,c)*o(a,b,d)<0&&o(c,d,a)*o(c,d,b)<0;};
// Parallel segments closer than CLEAR over a real length read as one wire.
const overlapLength=([a,b],[c,d])=>{const ux=b.x-a.x,uy=b.y-a.y,l=Math.hypot(ux,uy),vx=d.x-c.x,vy=d.y-c.y,m=Math.hypot(vx,vy);if(l<1e-6||m<1e-6||Math.abs(ux*vy-uy*vx)/(l*m)>.02)return 0;
  if(Math.abs((c.x-a.x)*uy-(c.y-a.y)*ux)/l>=CLEAR)return 0;const t=q=>((q.x-a.x)*ux+(q.y-a.y)*uy)/l,lo=Math.max(0,Math.min(t(c),t(d))),hi=Math.min(l,Math.max(t(c),t(d)));return Math.max(0,hi-lo);};
// How far before its hole a sideways wire turns into its lane (mm).
const SIDEWAYS=7;
// obstacles: board points a wire must not run over (other wire ends, part legs).
// sideways: id → y of a hole-free lane the wire runs along before dropping
// into its hole (it ends behind a part with a front, so it must not come up
// across it).
// frame: the breadboard's top and bottom edge; loops pass outside it too, so
// no lead runs along the board's outline.
// hitsOf(id, points): how many leg markers, wire ends and part bodies a path
// runs over or under (route-check.mjs); paths are chosen to keep it lowest.
export function unoExits(pins,place,bounds,targets=new Map(),obstacles=[],sideways=new Map(),frame={y1:bounds.y1,y2:bounds.y2},hitsOf=()=>0,laneYs=[]){
  const out=new Map(),dir=place.side==='right'?-1:1,edgeNear=place.x+(dir>0?UNO_UPRIGHT.width:0);
  const near=[...pins].filter(([,p])=>p.near).sort((a,b)=>a[1].y-b[1].y);
  // Their vertical legs fit between the Arduino and the board, 1.3 mm short of
  // its outline; with many leads the lanes close up (never under 0.95 mm).
  const step=near.length>1?Math.min(SPACING,Math.max(.95,(gapNow-2-1.3)/(near.length-1))):SPACING;
  near.forEach(([id,p],i)=>{const start={x:p.x,y:p.y},exit={x:edgeNear+dir*(2+i*step),y:p.y},hole=targets.get(id);
    const lane=hole&&sideways.has(id)?{x:hole.x,y:sideways.get(id)}:null;
    // Besides the two bends, the lead may first run on along its exit line and
    // turn towards the hole later (past a part in the way), one hole pitch at a time.
    const goal=lane||hole,len=pts=>pts.slice(1).reduce((n,b,k)=>n+Math.hypot(b.x-pts[k].x,b.y-pts[k].y),0);
    const via=x=>[start,...octilinear({x,y:exit.y},goal),...(lane?[hole]:[])];
    const options=!hole?[[start,exit]]:[...(lane?[[start,...octilinear(exit,lane,false),hole],[start,...octilinear(exit,lane,true),hole]]:[[start,...octilinear(exit,hole)],[start,...octilinear(exit,hole,false)]]),
      ...Array.from({length:Math.max(0,Math.floor(Math.abs(goal.x-exit.x)/2.5))},(_,k)=>via(exit.x+dir*2.5*(k+1))),
       // So a lead does not run straight across a part at its pin's height (e.g. D8 and D9 across a
       // 택트 스위치): the lead may also turn up or down in the gap before the board, run along
       // a hole-free lane (by the top rails, the centre groove, by the bottom rails) and drop into its hole.
       ...(!lane&&hole?laneYs.map(y=>[start,exit,{x:exit.x,y},{x:hole.x,y},hole]):[])];
    // (A lane taken by an earlier lead is not shared: running along it counts like a hit.)
    const along=p=>[...out.values()].reduce((n,r)=>n+runsAlong(p,r.points),0);
    out.set(id,{points:options.map(p=>[hitsOf(id,p)+along(p),len(p),p]).sort((a,b)=>a[0]-b[0]||a[1]-b[1])[0][2],radius:BEND});});
  const far=[...pins].filter(([,p])=>!p.near),mid=(bounds.y1+bounds.y2)/2;
  for(const below of [true,false]){
    // Loops run under (or over) the Arduino in nested lanes, then take one 45°
    // run toward the breadboard. Along that run k = dir·x ± y is constant, so
    // each wire's run is a value k; neighbouring runs keep a full lane spacing
    // apart (SPACING·√2 in k), finishing with a short straight leg when a run
    // is pushed outward past its hole. The nesting order is chosen from all
    // orders (≤ 6 wires) so no run passes over another wire's end or a leg.
    const sy=below?1:-1,k=q=>dir*q.x+sy*q.y,gap=SPACING*Math.SQRT2;
    const build=order=>{let prev=-Infinity;return order.map(([id,p],i)=>{
      const outX=(dir>0?bounds.x1:bounds.x2)-dir*(2.4+i*SPACING),y=below?Math.max(bounds.y2,frame.y2)+2.4+i*SPACING:Math.min(bounds.y1,frame.y1)-2.4-i*SPACING,hole=targets.get(id),lane=[{x:p.x,y:p.y},{x:outX,y:p.y},{x:outX,y}];
      if(!hole)return [id,{points:lane,radius:BEND},i];
      const side=sideways.has(id),tgt=side?{x:hole.x,y:sideways.get(id)}:hole;
      const c=Math.max(k(tgt)-(side?SIDEWAYS:0),prev+gap,dir*edgeNear+1+i*SPACING+sy*y);prev=c;
      const rise={x:dir*(c-sy*y),y},bend=c<k(tgt)?{x:dir*(c-sy*tgt.y),y:tgt.y}:{x:tgt.x,y:sy*(c-dir*tgt.x)};
      return [id,{points:[...lane,rise,bend,tgt,...(side?[hole]:[])],radius:corner=>Math.abs(corner.y-p.y)<1e-6?.9:BEND+i*SPACING},i];});};
    const score=routes=>{let bad=0;const all=routes.map(([id,r])=>({id,ss:segs(r.points.filter((q,j,a)=>!j||Math.hypot(q.x-a[j-1].x,q.y-a[j-1].y)>1e-6)),end:targets.get(id)}));
      for(const r of all){const run=r.ss.slice(3);
        for(const q of obstacles)if((!r.end||Math.hypot(q.x-r.end.x,q.y-r.end.y)>1e-6)&&run.some(([a,b])=>segDist(q,a,b)<CLEAR))bad+=1000;
        for(const o of all)if(o!==r){for(const s of r.ss)for(const t of o.ss)if(crosses(s,t))bad+=25;for(const s of run)for(const t of o.ss.slice(3))bad+=200*overlapLength(s,t);}
        bad+=r.ss.reduce((n,[a,b])=>n+Math.hypot(b.x-a.x,b.y-a.y),0)*.01;}
      for(const [id,r] of routes)bad+=5000*hitsOf(id,r.points);
      return bad;};
    // Each wire loops round the side of the Arduino nearer its hole: a 5V lead
    // for the top rail goes over the board, not all the way round underneath.
    const below_=([id,p])=>{const t=targets.get(id);return (t?t.y:p.y)>mid;};
    const own=far.filter(x=>below_(x)===below),along=([id,p])=>k(targets.get(id)||p);
    let best=build([...own].sort((a,b)=>along(a)-along(b))),bestScore=score(best);
    if(own.length>1&&own.length<=6){const perms=xs=>xs.length<2?[xs]:xs.flatMap((x,i)=>perms([...xs.slice(0,i),...xs.slice(i+1)]).map(rest=>[x,...rest]));
      for(const order of perms(own)){const routes=build(order),sc=score(routes);if(sc<bestScore-1e-9){best=routes;bestScore=sc;}}}
    for(const [id,route] of best)out.set(id,route);
  }
  return out;
}
// Every rectangle on the board shares one corner radius; header pins are round.
const UNO_R=.3;
// Closed outline with every corner rounded (radius capped at half the shorter edge).
function roundedOutline(pts,r){
  const n=pts.length,at=(a,b,d)=>{const l=Math.hypot(b.x-a.x,b.y-a.y);return {x:a.x+(b.x-a.x)*d/l,y:a.y+(b.y-a.y)*d/l};};
  const cut=pts.map((v,i)=>{const prev=pts[(i+n-1)%n],next=pts[(i+1)%n],d=Math.min(r,Math.hypot(prev.x-v.x,prev.y-v.y)/2,Math.hypot(next.x-v.x,next.y-v.y)/2);return {v,a:at(v,prev,d),b:at(v,next,d)};});
  return 'M'+cut.map(({v,a,b})=>`${a.x} ${a.y} Q${v.x} ${v.y} ${b.x} ${b.y}`).join(' L')+' Z';
}
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
const SHOWN={'3V3':'3.3V'};
function drawPart(place,part){
  const r=rectOn(place,part),c=toBoard(place,{x:part.x+part.w/2,y:part.y+part.h/2});
  if(part.kind==='button')return `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="${UNO_R}" fill="#f1f5f9"/><circle cx="${c.x}" cy="${c.y}" r="${1.9*SCALE}" fill="#94a3b8"/>`;
  if(part.kind==='esp32'){const can=rectOn(place,{x:part.x+6.4,y:part.y+.6,w:part.w-6.8,h:part.h-1.2});
    return `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="${UNO_R}" fill="#a7b4c6"/><rect x="${can.x}" y="${can.y}" width="${can.w}" height="${can.h}" rx="${UNO_R}" fill="#eef2f6"/>`;}
  if(part.kind==='matrix'){let s='';const cols=12,rows=8;for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){const d=toBoard(place,{x:part.x+part.w*(i+.5)/cols,y:part.y+part.h*(j+.5)/rows});s+=`<rect x="${d.x-.35}" y="${d.y-.35}" width=".7" height=".7" rx="${UNO_R}" fill="#9ca8b6"/>`;}return s;}
  return `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="${UNO_R}" fill="#94a3b8"/>`;
}
// used: Map(pinKey -> {label, color, title, opacity})
// A wired header pin drawn back as an unused one (same pad, size and ink as
// renderUno gives a pin without a wire).
export function plainPin(pin){
  pin.querySelector('.cp22-pin-hit')?.remove();const pad=pin.querySelector('.cp22-uno-pad'),text=pin.querySelector('text');
  pin.removeAttribute('data-group');pin.setAttribute('opacity','1');
  pad?.setAttribute('r','.5');pad?.setAttribute('fill',pad.hasAttribute('data-pwm')?'#fbbf24':'#e2e8f0');pad?.removeAttribute('stroke');
  text?.setAttribute('font-size','1.2');text?.setAttribute('font-weight','600');text?.setAttribute('fill','#475569');
}
export function renderUno(board,side,used=new Map(),modelId){
  const place=unoPlacement(board,side),P=p=>toBoard(place,p),model=modelOf(modelId),cx=place.x+UNO_UPRIGHT.width/2;
  const usb=rectOn(place,model.usb),jack=rectOn(place,JACK);
  let out=`<g class="cp22-uno" aria-label="아두이노 ${esc(model.name)} (${side==='right'?'오른쪽':'왼쪽'})">`;
  // A light board with rounded corners and no outline, so the breadboard and
  // wires stay the focus. Everything on it is neutral grey; the USB-C and DC
  // jack are the darkest so they stand apart from the teal.
  out+=`<path class="cp22-uno-body" d="${roundedOutline(OUTLINE.map(([x,y])=>P({x,y})),1.4)}" fill="#c8d4e2"/>`;
  for(const [x,y] of HOLES){const h=P({x,y});out+=`<circle cx="${h.x}" cy="${h.y}" r="${1.6*SCALE}" fill="#fff" stroke="#94a3b8" stroke-width=".4"/>`;}
  out+=`<rect class="cp22-uno-usb" x="${usb.x}" y="${usb.y}" width="${usb.w}" height="${usb.h}" rx="${UNO_R}" fill="#6b7787"/><rect x="${jack.x}" y="${jack.y}" width="${jack.w}" height="${jack.h}" rx="${UNO_R}" fill="#475569"/>`;
  for(const part of model.parts)out+=drawPart(place,part);
  // Header housings.
  for(const header of ['top','bottom']){const pins=UNO_PINS.filter(p=>p.header===header);const groups=header==='top'?[pins.slice(0,8),pins.slice(8)]:[pins.slice(0,8),pins.slice(8)];
    for(const g of groups){const a=P(g[0]),b=P(g.at(-1)),half=1.3*SCALE+.1,y1=Math.min(a.y,b.y)-half,y2=Math.max(a.y,b.y)+half;out+=`<rect x="${a.x-half}" y="${y1}" width="${2*half}" height="${y2-y1}" rx="${UNO_R}" fill="#64748b"/>`;}}
  // Pin names sit inside the board next to their pin and read horizontally.
  for(const pin of UNO_PINS){
    const p=P(pin),inward=Math.sign(cx-p.x),u=used.get(pin.key),text=SHOWN[pin.label]||pin.label,tx=p.x+inward*1.6,anchor=inward>0?'start':'end';
    // PWM pins get a spelled-out amber "PWM" tag on the inner side of the name
    // (a bare "~" means nothing to beginners) and an amber pad while unused.
    const pwm=UNO_PWM.includes(pin.label),tag='<tspan class="cp22-pwm-mark" font-size=".85" font-weight="800" fill="#d97706" fill-opacity="1"',pad=`data-uno-pin="${esc(pin.label)}"${pwm?' data-pwm="true"':''}`;
    const name=!pwm?esc(text):inward>0?`${esc(text)}${tag} dx=".45">PWM</tspan>`:`${tag}>PWM</tspan><tspan dx=".45">${esc(text)}</tspan>`;
    if(u){
      const w=text.length*.95+2.8+(pwm?2.6:0),hx=inward>0?p.x-1:p.x+1-w;
      out+=`<g class="cp2-external-pin" data-pin="UNO:${esc(u.label)}" opacity="${u.opacity??1}"><title>${esc(u.title)}</title><rect class="cp22-pin-hit" x="${hx}" y="${p.y-.92}" width="${w}" height="1.84" rx=".92" fill="${u.color}" fill-opacity=".3"/><circle class="cp22-uno-pad" ${pad} cx="${p.x}" cy="${p.y}" r=".8" fill="${u.color}" stroke="#fff" stroke-width=".25"/><text x="${tx}" y="${p.y}" text-anchor="${anchor}" dominant-baseline="central" font-size="1.4" font-weight="800" fill="#0f172a">${name}</text></g>`;
    }else{
      out+=`<circle ${pad} cx="${p.x}" cy="${p.y}" r=".5" fill="${pwm?'#fbbf24':'#e2e8f0'}"/><text x="${tx}" y="${p.y}" text-anchor="${anchor}" dominant-baseline="central" font-size="1.2" font-weight="600" fill="#475569">${name}</text>`;
    }
  }
  return out+'</g>';
}
