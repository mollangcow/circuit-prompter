// Stage changes (설계, 조립, 프로그래밍) move the panes themselves instead
// of sliding the whole screen:
//   설계 → 조립      the board shrinks into its lower-left place, the camera comes
//                    down from the top, the step list comes in from the right.
//                    Only the Arduino and the breadboard travel: the parts and
//                    wires fade out first, and the new stage's own ones (every
//                    one on 설계, the step's on 조립) come in once it lands.
//   조립 → 프로그래밍 the board drops out at the bottom, the step list leaves to
//                    the right, the camera grows (content and all) to fill the
//                    pane and turns into the 프로그래밍 viewfinder halfway.
//   설계 ↔ 프로그래밍 camera and board are stacked, so one pushes the other out
//                    (camera from the top, board to the bottom, and back; with
//                    조립 v2, whose camera sits in the bottom row, the camera
//                    comes up from the bottom and the board leaves at the top).
// The camera is blurred while it moves so its picture never jumps.
// A stage may name more panes than these three and the side each one comes
// in from or leaves to (elements(stage).edges): 조립 v2 puts the board and the
// step list in one top panel (shell, faded in and out), the check list and
// the camera in the bottom row (both from the bottom).
//
// A pane that leaves is not cloned: it is held where it was (absolutely placed,
// display kept) until the motion ends, so it keeps its own styles and live
// content. Clicking the stage the motion came from plays every animation
// backwards and then switches back; any other stage finishes the motion first.
import {plainPin} from '../domain/arduino-board.mjs';

const MS=440,EASE='cubic-bezier(.22,.8,.24,1)',BLUR='blur(14px)';
const EDGE={board:'bottom',camera:'top',steps:'right'},GAP=16,FADE=110,REVEAL=260;
// What both stages draw alike: the breadboard and the Arduino.
const BASE='.cp2-board-surface,.cp22-rail,.cp22-strip,.cp22-uno';

const rectOf=el=>{if(!el?.isConnected)return null;const r=el.getBoundingClientRect();return r.width&&r.height?r:null;};
// The drawn picture inside a board pane: the svg keeps its viewBox ratio and is
// letterboxed, so the picture is smaller than the svg box.
function drawingOf(el){
  const svg=el?.querySelector('svg.cp2-board-drawing');if(!svg)return rectOf(el);
  const r=svg.getBoundingClientRect(),vb=svg.viewBox?.baseVal;if(!vb?.width||!r.width)return rectOf(el);
  const k=Math.min(r.width/vb.width,r.height/vb.height),w=vb.width*k,h=vb.height*k;
  return new DOMRect(r.left+(r.width-w)/2,r.top+(r.height-h)/2,w,h);
}
// inset() that cuts the larger surface down to the smaller one's rect.
// A rounded rectangle as path data, with the corners drawn like the panels'
// squircle (corner-shape: superellipse(1.3)): one cubic per corner whose
// handles are 0.68 of the radius (a circle would be 0.552), so the curve's
// midpoint meets the superellipse's (exponent 2^1.3). Every rectangle uses
// the same commands, so two of them interpolate smoothly.
const SQ=.68;
function squircle(x,y,w,h,r){
  const k=Math.max(0,Math.min(r,w/2,h/2)),c=k*(1-SQ),n=v=>Math.round(v*10)/10;
  return `M${n(x+k)} ${n(y)}H${n(x+w-k)}C${n(x+w-c)} ${n(y)} ${n(x+w)} ${n(y+c)} ${n(x+w)} ${n(y+k)}V${n(y+h-k)}C${n(x+w)} ${n(y+h-c)} ${n(x+w-c)} ${n(y+h)} ${n(x+w-k)} ${n(y+h)}H${n(x+k)}C${n(x+c)} ${n(y+h)} ${n(x)} ${n(y+h-c)} ${n(x)} ${n(y+h-k)}V${n(y+k)}C${n(x)} ${n(y+c)} ${n(x+c)} ${n(y)} ${n(x+k)} ${n(y)}Z`;
}

// The nearest holder that paints a surface behind a pane (the light 설계 card).
function surfaceOf(el,pane){
  if(getComputedStyle(el).backgroundColor!=='rgba(0, 0, 0, 0)')return null;
  for(let n=el.parentElement;n&&n!==pane;n=n.parentElement){
    const cs=getComputedStyle(n);if(cs.backgroundColor!=='rgba(0, 0, 0, 0)')return {node:n,bg:cs.backgroundColor,radius:cs.borderRadius};
  }
  return null;
}
// A copy of the board drawing with only the breadboard and the Arduino (header
// pins unwired), laid exactly over the old drawing. It is what travels between
// the two boards, so the picture never breaks up on the way.
function bareCopy(el){
  const svg=el?.querySelector('svg.cp2-board-drawing'),box=rectOf(svg);if(!box)return null;
  const copy=svg.cloneNode(true);
  for(const node of [...copy.children])if(!node.matches(BASE))node.remove();
  for(const node of copy.querySelectorAll('.is-target'))node.classList.remove('is-target');
  for(const pin of copy.querySelectorAll('.cp2-external-pin'))plainPin(pin);
  for(const t of copy.querySelectorAll('title'))t.remove();
  copy.removeAttribute('id');copy.setAttribute('aria-hidden','true');copy.removeAttribute('role');copy.removeAttribute('aria-label');
  return {svg:copy,box};
}
// Once the board has landed: what the new stage draws on it, and what sits
// around the drawing (labels, the edit buttons), fades in.
function reveal(el){
  if(!el?.isConnected)return;
  const svg=el.querySelector('svg.cp2-board-drawing'),items=[];
  if(svg){items.push(...[...svg.children].filter(n=>!n.matches(BASE+',.cp2-main-hole,.cp2-power-hole')));items.push(...svg.querySelectorAll('.cp22-uno .cp2-external-pin[data-group]'));
    for(let n=svg;n&&n!==el;n=n.parentElement)for(const sib of n.parentElement?.children||[])if(sib!==n&&!sib.hidden)items.push(sib);}
  for(const it of items)it.animate([{opacity:0},{}],{duration:REVEAL,easing:'ease-out'});
  el.animate([{backgroundColor:'rgba(0,0,0,0)',boxShadow:'inset 0 0 0 1px rgba(0,0,0,0)'},{}],{duration:REVEAL,easing:'ease-out'});
}
const radiusOf=el=>parseFloat(getComputedStyle(el).borderTopLeftRadius)||0;
const chainOf=(el,pane)=>{const out=[];for(let n=el;n&&n!==pane;n=n.parentElement)out.push(n);return out;};
const shown=el=>getComputedStyle(el).display!=='none';

// The pane is clipped to what may show while panes move: the bars to keep
// (the tab bar) and the stage area as one rounded rectangle, so nothing is
// drawn past the outer panel's rounded corners.
function clipPath(P,keep,area,radius){
  const rel=r=>({x:r.left-P.left,y:r.top-P.top,w:r.width,h:r.height}),n=v=>Math.round(v*10)/10;
  let d='';
  for(const r of keep.map(rel))d+=`M${n(r.x)} ${n(r.y)}h${n(r.w)}v${n(r.h)}h${n(-r.w)}Z`;
  if(area){const {x,y,w,h}=rel(area);d+=squircle(x,y,w,h,radius);}
  return `path('${d}')`;
}
const union=rs=>{rs=rs.filter(Boolean);if(!rs.length)return null;const l=Math.min(...rs.map(r=>r.left)),t=Math.min(...rs.map(r=>r.top)),R=Math.max(...rs.map(r=>r.right)),B=Math.max(...rs.map(r=>r.bottom));return new DOMRect(l,t,R-l,B-t);};

export function createStageMotion({pane,elements,currentStage,switchTo,onHeading,onSettle,onRelease,frame}){
  let run=null;
  const still=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;

  // A held node also gets back the classes it had, so what was hidden inside it
  // (the 설계 board while assembling) stays hidden until the motion ends.
  // A held holder (not the pane itself) drops its own fill and edge: it sits
  // above the new stage, and its surface would hide the camera coming in.
  function hold(node,box,display,className,held,holder){
    held.push([node,node.getAttribute('style'),node.className]);node.className=className;node.classList.add('cp2-stage-hold');
    const set=(k,v)=>node.style.setProperty(k,v,'important');
    set('display',display);set('position','absolute');set('box-sizing','border-box');set('margin','0');
    if(holder){set('background','transparent');set('border-color','transparent');set('box-shadow','none');}
    set('width',box.width+'px');set('height',box.height+'px');set('z-index','3');set('pointer-events','none');
    const parent=node.offsetParent||pane,pr=parent.getBoundingClientRect();
    set('left',(box.left-pr.left-parent.clientLeft)+'px');set('top',(box.top-pr.top-parent.clientTop)+'px');
  }
  // The blur belongs to what the camera shows, not to the panel: the panel
  // keeps sharp (rounded) edges while its content is blurred inside it.
  function play(el,kf,opts){
    if(!kf.some(k=>'filter' in k))return [el.animate(kf,opts)];
    const own=kf.map(({filter,...k})=>k),blur=kf.map(k=>({offset:k.offset,...('filter' in k?{filter:k.filter}:{})}));
    return [el.animate(own,opts),...[...el.children].map(c=>c.animate(blur,opts))];
  }
  function keep(node,held){held.push([node,node.getAttribute('style'),node.className]);}
  function carry(el,{node,bg,radius},held){
    for(const n of [node,el])held.push([n,n.getAttribute('style'),n.className]);
    for(const k of ['background','border-color','box-shadow'])node.style.setProperty(k,k==='background'?'transparent':k==='box-shadow'?'none':'transparent','important');
    el.style.setProperty('background',bg,'important');el.style.setProperty('border-radius',radius,'important');
  }
  function release(held){for(const [node,style,className] of held.reverse()){node.className=className;if(style==null)node.removeAttribute('style');else node.setAttribute('style',style);}held.length=0;}

  // Keyframes for one role, given where it was (old) and where it is now (now).
  function frames(role,old,now,P,edges=EDGE){
    const blur=role==='camera';
    if(old&&now){
      if(role==='board'){
        // Map the old drawing onto the new one with one scale, so the picture never stretches.
        const k=old.draw.width/now.draw.width;
        const tx=old.draw.left-now.box.left-k*(now.draw.left-now.box.left),ty=old.draw.top-now.box.top-k*(now.draw.top-now.box.top);
        const k2=now.draw.width/old.draw.width;
        const ux=now.draw.left-old.box.left-k2*(old.draw.left-old.box.left),uy=now.draw.top-old.box.top-k2*(old.draw.top-old.box.top);
        return {now:[{transform:`translate(${tx}px,${ty}px) scale(${k})`,opacity:0},{opacity:1,offset:.55},{transform:'none',opacity:1}],
          old:[{transform:'none',opacity:1},{opacity:0,offset:.45},{transform:`translate(${ux}px,${uy}px) scale(${k2})`,opacity:0}]};
      }
      // The camera changes size (조립 ↔ 프로그래밍). Both camera panels travel
      // between the two rects as pictures: each is scaled (with what it shows)
      // from its own rect to the other's, so the content grows or shrinks with
      // the panel. Halfway they cross-fade, which is where the content changes.
      // Their corner radius is counter-scaled so the corners keep the panel
      // radius on screen, and the content is blurred while it moves.
      const a=old.box,b=now.box;
      const map=(from,to)=>`translate(${to.left-from.left}px,${to.top-from.top}px) scale(${to.width/from.width},${to.height/from.height})`;
      // CSS radius on a box scaled from "from" to "to" that shows r on screen.
      const rad=(r,from,to)=>`${r*from.width/to.width}px / ${r*from.height/to.height}px`;
      const oldF=[{transform:'none',borderRadius:`${old.radius}px`,filter:'blur(0)'},{filter:BLUR,offset:.3},{filter:BLUR,offset:.7},{transform:map(a,b),borderRadius:rad(now.radius,a,b),filter:BLUR}];
      const nowF=[{transform:map(b,a),borderRadius:rad(old.radius,b,a),filter:BLUR},{filter:BLUR,offset:.3},{filter:BLUR,offset:.7},{transform:'none',borderRadius:`${now.radius}px`,filter:'blur(0)'}];
      // The swap runs on its own linear clock, in the middle of the motion.
      // The old panel is on top and fades; the new one stays opaque under it,
      // so the dark panel never turns see-through while they cross.
      return {now:nowF,old:oldF,scaled:true,
        oldFade:[{opacity:1},{opacity:1,offset:.3},{opacity:0,offset:.6},{opacity:0}]};
    }
    const r=(old||now).box,edge=edges[role]||'bottom';
    // A panel holding other panes fades in place; its panes move on their own.
    if(edge==='fade'){const shown={opacity:1},gone={opacity:0};return now?{now:[gone,shown]}:{old:[shown,gone]};}
    // A pair pushing each other (camera and board, 설계 ↔ 프로그래밍) moves by
    // the same distance, so the gap between them stays the same all the way.
    const off=edge==='right'?`translateX(${P.right-r.left}px)`:`translateY(${(edge==='top'?-1:1)*(P.push||(edge==='top'?r.bottom-P.top:P.bottom-r.top))}px)`;
    const away={transform:off,...(blur?{filter:BLUR}:{})},here={transform:'none',...(blur?{filter:'blur(0)'}:{})};
    return now?{now:[away,...(blur?[{filter:BLUR,offset:.6}]:[]),here]}:{old:[here,...(blur?[{filter:BLUR,offset:.4}]:[]),away]};
  }

  // The board between 설계 and 조립. The bare copy moves from the old drawing
  // to the new one with one scale. The old board moves with it while its parts
  // and wires fade out on top of the copy (the breadboard under them is the
  // same picture). The new board stays hidden until the copy has landed.
  function morph(old,now,R,held,anims,plan){
    const {svg,box}=old.bare,k=now.draw.width/old.draw.width;
    const map=b=>`translate(${now.draw.left-b.left-k*(old.draw.left-b.left)}px,${now.draw.top-b.top-k*(old.draw.top-b.top)}px) scale(${k})`;
    const set=(node,k2,v)=>node.style.setProperty(k2,v,'important');
    for(const [k2,v] of [['position','absolute'],['left',(box.left-R.left-pane.clientLeft)+'px'],['top',(box.top-R.top-pane.clientTop)+'px'],['width',box.width+'px'],['height',box.height+'px'],['max-width','none'],['max-height','none'],['margin','0'],['z-index','2'],['pointer-events','none'],['transform-origin','0 0']])set(svg,k2,v);
    svg.classList.add('cp2-stage-bare');pane.append(svg);plan.bare=svg;plan.landed=now.el;
    keep(old.el,held);set(old.el,'transform-origin','0 0');
    const opts={duration:MS,easing:EASE,fill:'both'};
    anims.push(svg.animate([{transform:'none'},{transform:map(box)}],opts));
    anims.push(old.el.animate([{transform:'none'},{transform:map(old.box)}],opts));
    // Linear and short, so the parts are gone before the board has gone far.
    anims.push(old.el.animate([{opacity:1},{opacity:0,offset:FADE/MS},{opacity:0}],{duration:MS,easing:'linear',fill:'both'}));
    anims.push(now.el.animate([{opacity:0},{opacity:0}],{duration:MS,fill:'both'}));
  }

  function complete(r){
    if(r.done)return;r.done=true;clearTimeout(r.timer);if(run===r)run=null;
    // All in one task, so no frame shows the panes between states.
    // A held node gets back the classes it had when the motion began, so a
    // state class that changed meanwhile is set again by its owner (onRelease).
    release(r.held);onRelease?.();for(const a of r.anims)a.cancel();r.bare?.remove();pane.style.removeProperty('clip-path');pane.classList.remove('cp2-stage-moving');
    if(r.back){switchTo(r.from);return;}
    if(r.landed){reveal(r.landed);onSettle?.(r.to,r.landed);}
  }

  function go(from,to,update){
    if(run){
      if(to===run.heading())return;
      if(to===(run.back?run.to:run.from)){run.back=!run.back;for(const a of run.anims)a.reverse();onHeading?.(run.heading());return;}
      for(const a of run.anims)a.finish();complete(run);from=currentStage();
    }
    if(from===to)return;
    if(still()||!pane){update();return;}
    // Before: where every pane of the current stage is, and how its holders display.
    const {edges:edgesBefore,...before}=elements(from),olds={};
    for(const [role,el] of Object.entries(before)){
      const box=rectOf(el);if(!box)continue;
      olds[role]={el,box,radius:radiusOf(el),bare:role==='board'?bareCopy(el):null,surface:role==='board'?surfaceOf(el,pane):null,draw:role==='board'?drawingOf(el):box,chain:chainOf(el,pane).map(n=>[n,n.getBoundingClientRect(),getComputedStyle(n).display,n.className])};
    }
    const areaBefore=frame?union(frame().area.map(rectOf)):null;
    // Stage panels that stay on screen but change fill (the 설계 surface turns
    // transparent while assembling): their fill is animated with the motion.
    const fills=frame?frame().area.filter(el=>rectOf(el)).map(el=>[el,getComputedStyle(el).backgroundColor]):[];
    update();
    if(currentStage()!==to)return;
    // After: the new stage is laid out; hold what left, then animate.
    const R=pane.getBoundingClientRect(),P={top:R.top,right:R.right,bottom:R.bottom,left:R.left,push:0},held=[],anims=[],{edges:edgesAfter,...after}=elements(to),plan={bare:null,landed:null};
    const edges={...EDGE,...edgesBefore,...edgesAfter};
    // Holding panels first (they keep their own fill), then the panes in them.
    const roles=[...new Set([...Object.keys(before),...Object.keys(after)].filter(r=>edges[r]==='fade')),...new Set([...Object.keys(EDGE),...Object.keys(before),...Object.keys(after)].filter(r=>edges[r]!=='fade'))];
    pane.classList.add('cp2-stage-moving');
    if(frame){const f=frame(),area=union([areaBefore,...f.area.map(rectOf)]);pane.style.setProperty('clip-path',clipPath(R,f.keep.map(rectOf).filter(Boolean),area,f.radius||0));}
    // Camera in from the top while the board leaves at the bottom (or back):
    // both travel the camera's height plus the gap between them, and at least
    // far enough for the board to clear the bottom of the pane. From the
    // bottom (조립 v2): the camera starts one gap under the board, and the
    // board, moving as far, clears the stage area (it starts where the camera ends).
    const camNow=rectOf(after.camera),brdNow=rectOf(after.board);
    const pair=(c,b)=>edges.camera==='bottom'?b.bottom-c.top+GAP:Math.max(c.bottom-b.top+GAP,R.bottom-b.top);
    if(olds.camera&&!camNow&&brdNow&&!olds.board)P.push=pair(olds.camera.box,brdNow);
    else if(camNow&&!olds.camera&&olds.board&&!brdNow)P.push=pair(camNow,olds.board.box);
    for(const role of roles){
      const old=olds[role];let now=null;
      const el=after[role],box=rectOf(el);if(box)now={el,box,radius:radiusOf(el),surface:role==='board'&&P.push?surfaceOf(el,pane):null,draw:role==='board'?drawingOf(el):box};
      if(old&&!(now&&now.el===old.el)){
        for(const [node,box2,display,className] of [...old.chain].reverse())if(!held.some(([n])=>n===node)&&!shown(node))hold(node,box2,display,className,held,node!==old.el);
      }
      if(!old&&!now)continue;
      if(old&&now&&old.el===now.el)continue;
      // In a push the board takes its card along, so the surface moves with
      // the drawing instead of staying put or vanishing at the start.
      const one=old&&now?null:(old||now);
      if(P.push&&role==='board'&&one?.surface)carry(one.el,one.surface,held);
      if(role==='board'&&old&&now&&old.bare){morph(old,now,R,held,anims,plan);continue;}
      const f=frames(role,old,now,P,edges),opts={duration:MS,easing:EASE,fill:'both'};
      if(f.scaled)for(const el of [old.el,now.el]){keep(el,held);el.style.setProperty('transform-origin','0 0','important');el.classList.add('cp2-stage-anim');}
      // The camera passes over every other pane (조립 v2's check list under it).
      // A camera inside a held holder (the 조립 view leaving) cannot rise above
      // the holder, so the new camera goes on top instead and fades in over
      // it; otherwise the old one stays on top and fades out.
      let swap=false;
      if(role==='camera'){
        swap=!!(old&&now&&old.chain.slice(1).some(([n])=>held.some(([h])=>h===n)));
        const lift=(el,z)=>{if(!el)return;keep(el,held);el.style.setProperty('z-index',String(z),'important');if(getComputedStyle(el).position==='static'&&!['flex','grid','inline-flex','inline-grid'].includes(getComputedStyle(el.parentElement).display))el.style.setProperty('position','relative','important');};
        if(swap){lift(old.el,1);lift(now.el,4);}else{if(old&&!held.some(([h])=>h===old.el))lift(old.el,4);lift(now?.el,1);}
      }
      if(f.now)anims.push(...play(now.el,f.now,opts));
      if(f.old)anims.push(...play(old.el,f.old,opts));
      if(f.oldFade&&swap)anims.push(now.el.animate([...f.oldFade].map(k=>({...k,opacity:1-k.opacity})),{duration:MS,easing:'linear',fill:'both'}));
      else if(f.oldFade)anims.push(old.el.animate(f.oldFade,{duration:MS,easing:'linear',fill:'both'}));
      if(f.nowFade)anims.push(now.el.animate(f.nowFade,{duration:MS,easing:'linear',fill:'both'}));
    }
    for(const [el,before] of fills){if(!rectOf(el)||held.some(([n])=>n===el))continue;const after=getComputedStyle(el).backgroundColor;
      if(after!==before)anims.push(el.animate([{backgroundColor:before},{backgroundColor:after}],{duration:MS,easing:'ease-out',fill:'both'}));}
    if(!anims.length){release(held);plan.bare?.remove();pane.style.removeProperty('clip-path');pane.classList.remove('cp2-stage-moving');return;}
    const r=run={from,to,back:false,anims,held,done:false,bare:plan.bare,landed:plan.landed,heading:()=>r.back?from:to};
    // Done when every animation has finished or was cancelled by someone else
    // (app code may cancel animations on the content it also animates); a
    // cancelled one never finishes, and the panes would stay held forever.
    const check=()=>{if(anims.every(x=>x.playState==='finished'||x.playState==='idle'))complete(r);};
    for(const a of anims){a.onfinish=check;a.oncancel=()=>{if(!r.done)check();};}
    // Last resort: a motion that is still running long after it should have ended.
    r.timer=setTimeout(function late(){if(r.done)return;if(anims.some(x=>['running','paused'].includes(x.playState)))return void(r.timer=setTimeout(late,MS));for(const x of anims)if(x.playState!=='idle')x.finish();complete(r);},MS*3);
  }
  return {go,get running(){return run;}};
}
