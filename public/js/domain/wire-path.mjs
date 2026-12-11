// A circular fillet uses the same geometric radius at every turn, including
// diagonal turns. Quadratic elbows with equal trim lengths do not have equal R.
// Shortest path using one straight leg along the longer axis plus one 45° leg.
export function octilinear(start,end,straightFirst=true){
  const dx=end.x-start.x,dy=end.y-start.y,ax=Math.abs(dx),ay=Math.abs(dy);
  if(ax<1e-6||ay<1e-6||Math.abs(ax-ay)<1e-6)return [start,end];
  const leg=ax>ay?{x:Math.sign(dx)*(ax-ay),y:0}:{x:0,y:Math.sign(dy)*(ay-ax)};
  const corner=straightFirst?{x:start.x+leg.x,y:start.y+leg.y}:{x:end.x-leg.x,y:end.y-leg.y};
  return [start,corner,end];
}
// `radius` may also be a function (corner, index) -> radius: each corner then
// keeps its own radius (used for concentric bends of nested wires).
// A 45° turn with the radius of a right-angle turn bends over less than half
// its length and reads as a kink. Shallow turns get a larger radius, so the
// curve starts as far from the corner as a right-angle turn's (1/tan(θ/2):
// ×2.41 at 45°), capped by the room on either side.
const DIAGONAL_MAX=2.6;
export function roundedPath(points,isClear,radius=1.6){
 const corners=[];
 for(const p of points){
  if(corners.length&&Math.hypot(p.x-corners.at(-1).x,p.y-corners.at(-1).y)<1e-8)continue;
  while(corners.length>1){const a=corners.at(-2),b=corners.at(-1),cross=(b.x-a.x)*(p.y-b.y)-(b.y-a.y)*(p.x-b.x),dot=(b.x-a.x)*(p.x-b.x)+(b.y-a.y)*(p.y-b.y);if(Math.abs(cross)>1e-8||dot<0)break;corners.pop();}
  corners.push(p);
 }
 const turns=corners.slice(1,-1).map((b,i)=>{
  const a=corners[i],c=corners[i+2],ab=Math.hypot(b.x-a.x,b.y-a.y),bc=Math.hypot(c.x-b.x,c.y-b.y),u={x:(b.x-a.x)/ab,y:(b.y-a.y)/ab},v={x:(c.x-b.x)/bc,y:(c.y-b.y)/bc},angle=Math.acos(Math.max(-1,Math.min(1,u.x*v.x+u.y*v.y))),sign=Math.sign(u.x*v.y-u.y*v.x),factor=Math.tan(angle/2),scale=factor>.999?1:Math.min(DIAGONAL_MAX,1/factor);
  return {b,u,v,angle,sign,factor,scale,limit:Math.min(ab,bc)/2/factor};
 });
 const fillet=(t,r)=>{
  const trim=r*t.factor,enter={x:t.b.x-t.u.x*trim,y:t.b.y-t.u.y*trim},leave={x:t.b.x+t.v.x*trim,y:t.b.y+t.v.y*trim},center={x:enter.x-t.sign*t.u.y*r,y:enter.y+t.sign*t.u.x*r},start=Math.atan2(enter.y-center.y,enter.x-center.x),steps=Math.max(8,Math.ceil(t.angle*r/.15));
  const ps=Array.from({length:steps+1},(_,j)=>{const a=start+t.sign*t.angle*j/steps;return {x:center.x+r*Math.cos(a),y:center.y+r*Math.sin(a)};});ps[0]=enter;ps[steps]=leave;
  return {enter,leave,ps,sign:t.sign,r};
 };
 // If space is tight, reduce the shared radius for this entire wire, rather
 // than displaying one broad bend and another sharp bend on the same wire.
 let r=typeof radius==='function'?0:Math.min(radius,...turns.map(t=>t.limit/t.scale)),curves=[];
 if(typeof radius==='function'){curves=turns.map((t,i)=>{// Nested wires keep concentric bends: every one gets the same extra radius.
  const own=Math.min(radius(t.b,i)+1.6*(t.scale-1),t.limit);return own>=.05?fillet(t,own):null;});r=Math.max(0,...curves.map(c=>c?.r||0));}
 else while(turns.length&&r>=.05){curves=turns.map(t=>fillet(t,r*t.scale));if(curves.every(c=>c.ps.slice(1).every((p,i)=>isClear(c.ps[i],p))))break;r*=.75;curves=[];}
 let d=`M${corners[0].x} ${corners[0].y}`;const sampled=[corners[0]];
 for(let i=1;i<corners.length-1;i++){
  const c=curves[i-1];if(c){d+=` L${c.enter.x} ${c.enter.y} A${c.r} ${c.r} 0 0 ${c.sign>0?1:0} ${c.leave.x} ${c.leave.y}`;sampled.push(...c.ps);}else{d+=` L${corners[i].x} ${corners[i].y}`;sampled.push(corners[i]);}
 }
 const end=corners.at(-1);d+=` L${end.x} ${end.y}`;sampled.push(end);return {d,renderPoints:sampled,cornerRadius:curves.length?r:0};
}
