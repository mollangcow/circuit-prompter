// Physical details of a part on the breadboard drawing, seen from above
// (top view): a tact switch's rectangular body, round button and four cap bumps on a square, a resistor's
// body with its real colour bands, an LED's dome with the flat rim on the
// cathode side, a potentiometer's shaft, a TMP36's D-shaped body, an LDR's
// serpentine track.
// Two rules: nothing is drawn over a leg marker (every detail keeps clear of
// the leg holes), and what sticks out past the capsule is the capsule itself
// growing (`ext`, one body shape in the part's own colour, no outline), with
// the detail drawn inside it.
const hex=c=>{const m=/^#([\da-f]{6})$/i.exec(String(c).trim());return m?[0,2,4].map(i=>parseInt(m[1].slice(i,i+2),16)):null;};
const mix=(c,to,t)=>{const a=hex(c),b=hex(to);if(!a||!b)return c;return '#'+a.map((v,i)=>Math.round(v+(b[i]-v)*t).toString(16).padStart(2,'0')).join('');};
const shade=(c,t)=>mix(c,'#000000',t),tint=(c,t)=>mix(c,'#ffffff',t);
// A translucent fill over the white board, as one opaque colour.
export const opaque=(c,alpha)=>mix(c,'#ffffff',1-alpha);
const n=v=>Math.round(v*1000)/1000;
// Resistor colour code, in clear, distinct colours (black … white, gold).
const CODE=['#1b1d22','#8a4b14','#e53935','#fb8c00','#fdd835','#43a047','#1e88e5','#8e24aa','#9aa1ab','#ffffff'],GOLD='#d4a017';
function bands(value){
  const v=Number(value);if(!(v>0))return null;
  let e=Math.floor(Math.log10(v))-1,d=Math.round(v/10**e);if(d>=100){d=Math.round(d/10);e++;}
  const digits=String(d).padStart(2,'0');
  return [CODE[+digits[0]],CODE[+digits[1]],e>=0&&e<=9?CODE[e]:GOLD,GOLD];
}
// Outlines, all drawn clockwise so a body made of several of them fills as one.
export const roundRectPath=(x1,y1,x2,y2,r)=>{const k=Math.max(0,Math.min(r,(x2-x1)/2,(y2-y1)/2));return `M${n(x1+k)} ${n(y1)}H${n(x2-k)}A${n(k)} ${n(k)} 0 0 1 ${n(x2)} ${n(y1+k)}V${n(y2-k)}A${n(k)} ${n(k)} 0 0 1 ${n(x2-k)} ${n(y2)}H${n(x1+k)}A${n(k)} ${n(k)} 0 0 1 ${n(x1)} ${n(y2-k)}V${n(y1+k)}A${n(k)} ${n(k)} 0 0 1 ${n(x1+k)} ${n(y1)}Z`;};
// A box rounded only on the side `f` points to (the far end of a shaft),
// square on the side it grows from.
const endRoundPath=([x1,y1,x2,y2],f,r)=>{const k=Math.max(0,Math.min(r,(x2-x1)/2,(y2-y1)/2)),a=(x,y)=>`A${n(k)} ${n(k)} 0 0 1 ${n(x)} ${n(y)}`;
  if(f.y>.5)return `M${n(x1)} ${n(y1)}H${n(x2)}V${n(y2-k)}${a(x2-k,y2)}H${n(x1+k)}${a(x1,y2-k)}Z`;
  if(f.y<-.5)return `M${n(x1)} ${n(y2)}V${n(y1+k)}${a(x1+k,y1)}H${n(x2-k)}${a(x2,y1+k)}V${n(y2)}Z`;
  if(f.x>.5)return `M${n(x1)} ${n(y1)}H${n(x2-k)}${a(x2,y1+k)}V${n(y2-k)}${a(x2-k,y2)}H${n(x1)}Z`;
  return `M${n(x2)} ${n(y2)}H${n(x1+k)}${a(x1,y2-k)}V${n(y1+k)}${a(x1+k,y1)}H${n(x2)}Z`;};
const circlePath=(x,y,r)=>`M${n(x+r)} ${n(y)}A${n(r)} ${n(r)} 0 1 1 ${n(x-r)} ${n(y)}A${n(r)} ${n(r)} 0 1 1 ${n(x+r)} ${n(y)}Z`;
// Half a disc on the `dir` side of the line through its centre.
const halfDiscPath=(x,y,r,dir)=>{const a=Math.atan2(dir.y,dir.x),p=t=>`${n(x+r*Math.cos(t))} ${n(y+r*Math.sin(t))}`;return `M${p(a-Math.PI/2)}A${n(r)} ${n(r)} 0 0 1 ${p(a+Math.PI/2)}Z`;};
// A disc with one side cut flat: `dir` points at the flat side.
const flatDiscPath=(x,y,r,dir,cut)=>{const a=Math.atan2(dir.y,dir.x),al=Math.acos(cut),p=t=>`${n(x+r*Math.cos(t))} ${n(y+r*Math.sin(t))}`;return `M${p(a+al)}A${n(r)} ${n(r)} 0 1 1 ${p(a-al)}Z`;};
// The cap of a disc beyond a chord: `dir` points into the cap.
const capPath=(x,y,r,dir,cut)=>{const a=Math.atan2(dir.y,dir.x),al=Math.acos(cut),p=t=>`${n(x+r*Math.cos(t))} ${n(y+r*Math.sin(t))}`;return `M${p(a-al)}A${n(r)} ${n(r)} 0 0 1 ${p(a+al)}Z`;};
const path=(d,fill,extra='')=>`<path d="${d}" fill="${fill}"${extra}/>`;
const dot=(x,y,r,fill,extra='')=>`<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${fill}"${extra}/>`;
const rect=([x1,y1,x2,y2],fill,rx=0)=>`<rect x="${n(x1)}" y="${n(y1)}" width="${n(x2-x1)}" height="${n(y2-y1)}"${rx?` rx="${rx}"`:''} fill="${fill}"/>`;

// Returns {ext, art}: `ext` is extra outline for the body (joined with the
// capsule into one shape by the caller), `art` the details drawn on top.
export function partArt(c,{type,body,points,terminals,color}){
  const leg=label=>points[terminals.findIndex(t=>t.label===label)];
  const cx=points.reduce((s,p)=>s+p.x,0)/points.length,cy=points.reduce((s,p)=>s+p.y,0)/points.length;
  const first=points[0],last=points.at(-1),len=Math.hypot(last.x-first.x,last.y-first.y)||1,u={x:(last.x-first.x)/len,y:(last.y-first.y)/len},across={x:-u.y,y:u.x};
  const horizontal=Math.abs(u.x)>=Math.abs(u.y),thick=horizontal?body.y2-body.y1:body.x2-body.x1;
  // The front is the viewer's side, the bottom of the drawing (the right of a
  // column). A module's LED bulges to the front; parts with no front (a bare
  // RGB LED, an LDR, a capacitor) bulge to the back.
  const front=horizontal?{x:0,y:1}:{x:1,y:0},back={x:-front.x,y:-front.y};let out=back;
  // A box along the leg row from t1 to t2 (distance from the first leg), `h`
  // across it, its middle `off` out from the row.
  const along=(t1,t2,h,off=0)=>{const a={x:first.x+u.x*t1+out.x*off,y:first.y+u.y*t1+out.y*off},b={x:first.x+u.x*t2+out.x*off,y:first.y+u.y*t2+out.y*off};
    return horizontal?[Math.min(a.x,b.x),a.y-h/2,Math.max(a.x,b.x),a.y+h/2]:[a.x-h/2,Math.min(a.y,b.y),a.x+h/2,Math.max(a.y,b.y)];};
  // A box from the legs' centre outwards along `f`, from distance d1 to d2, `w` wide.
  const ahead=(f,d1,d2,w)=>{const p=[cx+f.x*d1,cy+f.y*d1],q=[cx+f.x*d2,cy+f.y*d2];return Math.abs(f.x)>.5?[Math.min(p[0],q[0]),cy-w/2,Math.max(p[0],q[0]),cy+w/2]:[cx-w/2,Math.min(p[1],q[1]),cx+w/2,Math.max(p[1],q[1])];};
  const ink=shade(color,.35),ext=[],art=[];
  // Legs one hole apart leave no room between them: a round body then sits
  // beside the leg row, behind it.
  const tight=len<4;
  if(type?.startsWith('led-')||type==='phototransistor'){
    // 5 mm dome; its rim is flat on the cathode (K, or E) side.
    const k=leg('K')||leg('E')||last,toK={x:k.x-cx,y:k.y-cy},d=Math.hypot(toK.x,toK.y)||1,flat={x:toK.x/d,y:toK.y/d};
    const r=tight?1.85:Math.min(1.9,d-1.35),x=tight?cx+back.x*3.1:cx,y=tight?cy+back.y*3.1:cy;
    ext.push(circlePath(x,y,r+(tight?.6:.55)));
    art.push(path(flatDiscPath(x,y,r,flat,.62),type==='phototransistor'?'#2f343c':tint(color,.38)),dot(x-r*.34,y-r*.34,r*.26,'#ffffff',' fill-opacity=".85"'));
  }
  else if(type==='rgb-led-module'){
    // The module stands upright on its pins with its 5 mm LED on the front face,
    // so from above the LED is seen from its side, lying toward the viewer
    // (drawn as an LED, not a plain capsule): the flat rim against the board, the
    // clear barrel with its rounded tip, and the three dies near the rim. As
    // with a potentiometer's knob, the outline in the part's colour follows the
    // rim and the barrel; the body itself stays the capsule.
    const f=front,side={x:-f.y,y:f.x},e=thick/2,m=.6,RIM=[e+.15,e+.95,5.4],BARREL=[e+.95,e+6.4,4.6];
    ext.push(roundRectPath(...ahead(f,0,RIM[1]+m,RIM[2]+2*m),.9),endRoundPath(ahead(f,RIM[1]-.25,BARREL[1]+m,BARREL[2]+2*m),f,BARREL[2]/2+m));
    art.push(rect(ahead(f,RIM[0],RIM[1],RIM[2]),'#d9dee6',.25),path(endRoundPath(ahead(f,BARREL[0],BARREL[1],BARREL[2]),f,BARREL[2]/2),'#f1f4f8'));
    // Light from one side: a soft shade along the other edge, a glint along this one.
    const edge=(o,w,t1,t2)=>{const a=ahead(f,t1,t2,w),k={x:side.x*o,y:side.y*o};return [a[0]+k.x,a[1]+k.y,a[2]+k.x,a[3]+k.y];};
    art.push(rect(edge(1.55,.7,BARREL[0]+.2,BARREL[1]-2.1),'#dfe4eb',.3),rect(edge(-1.35,.45,BARREL[0]+.5,BARREL[1]-2.3),'#ffffff',.22));
    // The dies sit on the lead frame just past the rim, side by side across the barrel.
    const d=BARREL[0]+1.25,mx=cx+f.x*d,my=cy+f.y*d;
    art.push(rect(ahead(f,BARREL[0]+.75,BARREL[0]+1.75,2.7),'#c3c9d2',.2));
    for(const [i,c2] of ['#e53935','#43a047','#1e88e5'].entries())art.push(dot(mx+side.x*.85*(i-1),my+side.y*.85*(i-1),.3,c2));
  }
  else if(type==='rgb-led'){
    // The legs sit one hole apart, so the dome sits behind the leg row.
    const off=3.2,x=cx+back.x*off,y=cy+back.y*off,r=1.75;
    ext.push(circlePath(x,y,r+.6));art.push(dot(x,y,r,'#f4f6fa'));
    for(const [i,f] of ['#e53935','#43a047','#1e88e5'].entries()){const a=-Math.PI/2+i*2*Math.PI/3;art.push(dot(x+.62*Math.cos(a),y+.62*Math.sin(a),.36,f));}
  }
  else if(type==='resistor'){
    // Beige body between the legs; four bands at equal spacing.
    const t1=1.45,t2=len-1.45,b=bands(c.value),h=thick-.75;
    if(t2-t1>1){art.push(path(roundRectPath(...along(t1,t2,h),.55),'#ecdcbc'));
      if(b){const L=t2-t1,w=Math.min(.62,L/9);b.forEach((f,i)=>{const t=t1+L*(i+1)/5;art.push(rect(along(t-w/2,t+w/2,h),f));});}}
  }
  else if(type==='diode'){
    // Black glass between the legs, silver band at the cathode (K) end.
    const k=leg('K')||last,kEnd=Math.hypot(k.x-first.x,k.y-first.y)>len/2,h=thick-1.1,t1=1.45,t2=len-1.45;
    if(t2-t1>1)art.push(rect(along(t1,t2,h),'#2b313c',.3),kEnd?rect(along(t2-.95,t2-.35,h),'#d5dbe3'):rect(along(t1+.35,t1+.95,h),'#d5dbe3'));
  }
  else if(type==='pushbutton'||type==='button'){
    // The body keeps its box around the four legs, and the switch's square cap
    // grows out of it: one hole wider than the legs on the left and right (as
    // on the real switch), short of the other two legs so none is
    // covered. The legs' narrow span is two holes, so the cap's side is twice it.
    const xs=points.map(p=>p.x),ys=points.map(p=>p.y),spanX=Math.max(...xs)-Math.min(...xs),spanY=Math.max(...ys)-Math.min(...ys),narrow=Math.min(spanX,spanY),half=narrow;
    ext.push(roundRectPath(cx-half,cy-half,cx+half,cy+half,1.4));
    // One rectangle (not an H shape): as wide as the cap and as long as
    // the legs' box, rounded at the corners.
    {const long=spanY>=spanX;ext.push(long?roundRectPath(cx-half,body.y1,cx+half,body.y2,1.4):roundRectPath(body.x1,cy-half,body.x2,cy+half,1.4));}
    // Round button in the middle of the square cap, four bumps around it, on
    // a square of their own filling most of the cap.
    const r=half*2*.24,ring=(r+1.05)*.72,sq=half-.7;
    art.push(rect([cx-sq,cy-sq,cx+sq,cy+sq],tint(color,.28),1));
    art.push(dot(cx,cy,r,ink));
    for(const [sx,sy] of [[-1,-1],[1,-1],[1,1],[-1,1]])art.push(dot(cx+sx*ring,cy+sy*ring,.36,ink));
  }
  else if(type==='potentiometer'){
    // Seen from above, out of the body on the side the knob faces (the ▲ side):
    // a fixing nut, the threaded bushing, then the knob cap, whose rim steps out
    // a little before its fluted barrel with a rounded end (drawn after a
    // real 10 kΩ pot). The outline in the part's colour follows the
    // steps (narrow neck, wide knob); the body itself stays the capsule.
    const v=leg('VCC'),g=leg('GND'),f0=v&&g?{x:(g.y-v.y),y:-(g.x-v.x)}:out,fl=Math.hypot(f0.x,f0.y)||1,f={x:f0.x/fl,y:f0.y/fl};
    const e=thick/2,m=.7,NUT=[e,e+.55,3.6],THREAD=[e+.55,e+1.6,2.3],RIM=[e+1.6,e+2.25,5.6],KNOB=[e+2.25,e+7.4,4.8];
    ext.push(roundRectPath(...ahead(f,0,RIM[0]+.3,NUT[2]+2*m),.01),roundRectPath(...ahead(f,RIM[0]-m,RIM[1]+m,RIM[2]+2*m),.9),endRoundPath(ahead(f,RIM[1]-.25,KNOB[1]+m,KNOB[2]+2*m),f,1.6));
    art.push(rect(ahead(f,NUT[0],NUT[1],NUT[2]),'#b4bbc5',.2),rect(ahead(f,THREAD[0],THREAD[1],THREAD[2]),'#cfd5dd'));
    for(let t=THREAD[0]+.18;t<THREAD[1]-.1;t+=.3)art.push(rect(ahead(f,t,t+.12,THREAD[2]),'#9aa1ab'));
    art.push(rect(ahead(f,RIM[0],RIM[1],RIM[2]),'#aab1ba',.25),path(endRoundPath(ahead(f,KNOB[0],KNOB[1],KNOB[2]),f,.9),'#c9cdd3'));
    // Flutes: grooves along the knob.
    {const [x1,y1,x2,y2]=ahead(f,KNOB[0]+.35,KNOB[1]-.55,KNOB[2]);
      for(const o of [-1.8,-1.2,-.6,0,.6,1.2,1.8])art.push(Math.abs(f.x)>.5?rect([x1,cy+o-.09,x2,cy+o+.09],'#a1a8b1',.09):rect([cx+o-.09,y1,cx+o+.09,y2],'#a1a8b1',.09));}
  }
  else if(type==='tmp36'){
    // TO-92 from above: a D whose flat side is the front (where the ▲ points)
    // and whose round back bulges behind the legs.
    const v=leg('VCC'),g=leg('GND'),f0=v&&g?{x:-(g.y-v.y),y:(g.x-v.x)}:out,fl=Math.hypot(f0.x,f0.y)||1,back={x:-f0.x/fl,y:-f0.y/fl};
    ext.push(halfDiscPath(cx,cy,Math.max(3.4,len/2+1.5),back));
    art.push(path(halfDiscPath(cx+back.x*1.45,cy+back.y*1.45,2.1,back),'#2b313c'));
  }
  else if(type==='ldr'||type==='capacitor'){
    // Disc parts with legs one hole apart: the disc sits beside the leg row.
    // (The side comes from discOut in footprints.mjs: below the legs in row J.)
    out=terminals.length&&terminals.every(t=>/^(?:B\d+:)?J\d+$/.test(String(t.hole||'')))&&horizontal?front:back;const off=3.1,x=cx+out.x*off,y=cy+out.y*off,r=1.85;ext.push(circlePath(x,y,r+.6));
    if(type==='ldr'){
      const rows=[-1,-.33,.33,1].map(o=>o*r*.62);let d='';
      rows.forEach((o,i)=>{const half=Math.sqrt(r*r-o*o)*.72,s=i%2?1:-1;d+=`${i?'L':'M'}${n(x+s*half)} ${n(y+o)}L${n(x-s*half)} ${n(y+o)}`;});
      art.push(dot(x,y,r,'#f1e4c8'),`<path d="${d}" fill="none" stroke="#b5562b" stroke-width=".3" stroke-linejoin="round"/>`);
    }else{
      // Can seen from above, the − stripe on the negative leg's side.
      const m=leg('-')||leg('−')||last,to={x:m.x-cx,y:m.y-cy},dd=Math.hypot(to.x,to.y)||1;
      art.push(dot(x,y,r,'#2f4a7a'),path(capPath(x,y,r,{x:to.x/dd,y:to.y/dd},.35),'#e7ebf2'));
    }
  }
  else if(type==='piezo'){
    // A round can: between wide-apart legs the body grows round around them;
    // with legs one hole apart the can sits behind the leg row.
    if(tight){const x=cx+back.x*3.4,y=cy+back.y*3.4,r=2.1;ext.push(circlePath(x,y,r+.6));art.push(dot(x,y,r,'#2b313c'),dot(x,y,r*.22,'#11151b'));}
    else{const r=Math.min(2.4,len/2-1.35);ext.push(circlePath(cx,cy,Math.max(r+1,thick/2+1)));art.push(dot(cx,cy,r,'#2b313c'),dot(cx,cy,r*.22,'#11151b'));}
  }
  return {ext:ext.join(''),art:art.length?`<g class="cp22-part-art" pointer-events="none">${art.join('')}</g>`:''};
}
