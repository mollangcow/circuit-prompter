// What a jumper wire's path must not do on the drawing: run over another
// wire's end or a part's leg marker, run under a part's body (a wire hidden
// under a switch looks like it ends there), or run along another wire (one
// hides the other, so two wires read as one). Crossing other wires is fine.
import {hole} from './circuit.mjs';
import {partDisplayBox} from './footprints.mjs';
const segDist=(q,a,b)=>{const dx=b.x-a.x,dy=b.y-a.y,l=dx*dx+dy*dy,t=l?Math.max(0,Math.min(1,((q.x-a.x)*dx+(q.y-a.y)*dy)/l)):0;return Math.hypot(a.x+t*dx-q.x,a.y+t*dy-q.y);};
// Whether segment a-b passes through rectangle r (Liang-Barsky clip).
function crossesRect(a,b,r){let t0=0,t1=1;const dx=b.x-a.x,dy=b.y-a.y;
  for(const [p,q] of [[-dx,a.x-r.x1],[dx,r.x2-a.x],[-dy,a.y-r.y1],[dy,r.y2-a.y]]){if(Math.abs(p)<1e-12){if(q<0)return false;continue;}const t=q/p;if(p<0){if(t>t1)return false;if(t>t0)t0=t;}else{if(t<t0)return false;if(t<t1)t1=t;}}
  return t1-t0>1e-6;}
const board=a=>/^B\d+:/.test(String(a)),at=a=>hole(String(a).split(':')[1]);
// The obstacles once per plan: leg markers, wire ends, part bodies.
// (Speed: routeHits runs tens of thousands of times per layout; each point keeps the wire it
// belongs to, so a check does not rebuild the list, and points or bodies away from the path's
// box are skipped without changing the counts.)
export function routeObstacles(plan){
  const legs=plan.components.flatMap(c=>c.terminals.filter(t=>board(t.hole)).map(t=>at(t.hole))),
    ends=plan.wires.map(w=>[w.from,w.to].filter(board).map(at)),
    bodies=plan.components.filter(c=>c.terminals.every(t=>board(t.hole))).map(c=>{const b=partDisplayBox(c);return {x1:b.x1+.25,y1:b.y1+.25,x2:b.x2-.25,y2:b.y2-.25};});
  const points=[...ends.flatMap((e,j)=>e.map(q=>({x:q.x,y:q.y,wire:j}))),...legs.map(q=>({x:q.x,y:q.y,wire:-1}))];
  return {legs,ends,bodies,points};
}
const NEAR=.9,NEAR2=NEAR*NEAR;
const segDist2=(q,a,b)=>{const dx=b.x-a.x,dy=b.y-a.y,l=dx*dx+dy*dy,t=l?Math.max(0,Math.min(1,((q.x-a.x)*dx+(q.y-a.y)*dy)/l)):0,ex=a.x+t*dx-q.x,ey=a.y+t*dy-q.y;return ex*ex+ey*ey;};
// How many things the path of wire `index` (points) runs over or under.
export function routeHits(obstacles,index,points){
  if(!points||points.length<2)return 0;
  const own=obstacles.ends[index]||[],all=obstacles.points||routeObstaclePoints(obstacles);
  let x1=Infinity,y1=Infinity,x2=-Infinity,y2=-Infinity;
  for(const p of points){if(p.x<x1)x1=p.x;if(p.x>x2)x2=p.x;if(p.y<y1)y1=p.y;if(p.y>y2)y2=p.y;}
  const n1=points.length-1;let n=0;
  for(const q of all){
    if(q.wire===index||q.x<x1-NEAR||q.x>x2+NEAR||q.y<y1-NEAR||q.y>y2+NEAR)continue;
    let mine=false;for(const p of own)if(Math.hypot(p.x-q.x,p.y-q.y)<1e-6){mine=true;break;}if(mine)continue;
    for(let k=0;k<n1;k++)if(segDist2(q,points[k],points[k+1])<NEAR2&&segDist(q,points[k],points[k+1])<NEAR){n++;break;}
  }
  for(const r of obstacles.bodies){
    if(r.x2<x1||r.x1>x2||r.y2<y1||r.y1>y2)continue;
    for(let k=0;k<n1;k++)if(crossesRect(points[k],points[k+1],r)){n++;break;}
  }
  return n;
}
// Obstacles made before `points` was kept (none in the app; kept for safety).
function routeObstaclePoints(o){return o.points=[...o.ends.flatMap((e,j)=>e.map(q=>({x:q.x,y:q.y,wire:j}))),...o.legs.map(q=>({x:q.x,y:q.y,wire:-1}))];}

// Whether two paths run along each other: parallel stretches closer than
// ALONG (wires are .75 to .95 wide) sharing more than a short length.
const ALONG=1.05,SHARED=.4;
function segmentsAlong(a1,a2,b1,b2){
  const ux=a2.x-a1.x,uy=a2.y-a1.y,la=Math.hypot(ux,uy),vx=b2.x-b1.x,vy=b2.y-b1.y,lb=Math.hypot(vx,vy);if(la<1e-6||lb<1e-6)return false;
  if(Math.abs(ux*vy-uy*vx)/(la*lb)>.05)return false;
  const off=P=>Math.abs((P.x-a1.x)*uy-(P.y-a1.y)*ux)/la;if(off(b1)>ALONG||off(b2)>ALONG)return false;
  const t=P=>((P.x-a1.x)*ux+(P.y-a1.y)*uy)/la,s1=t(b1),s2=t(b2);
  return Math.min(la,Math.max(s1,s2))-Math.max(0,Math.min(s1,s2))>SHARED;
}
// How many pairs of wires cross each other (their routed points).
const turn=(p,q,r)=>Math.sign((q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x));
const cut=([a,b],[c,d])=>turn(a,b,c)*turn(a,b,d)<0&&turn(c,d,a)*turn(c,d,b)<0;
export function wireCrossings(routes){const segs=p=>(p||[]).slice(1).map((b,i)=>[p[i],b]);let n=0;
  for(let i=0;i<routes.length;i++)for(let j=i+1;j<routes.length;j++){const a=segs(routes[i].points),b=segs(routes[j].points);if(a.some(s=>b.some(t=>cut(s,t))))n++;}return n;}
export function runsAlong(p,q){let n=0;if(!p||!q)return 0;for(let i=1;i<p.length;i++)for(let j=1;j<q.length;j++)if(segmentsAlong(p[i-1],p[i],q[j-1],q[j]))n++;return n;}
