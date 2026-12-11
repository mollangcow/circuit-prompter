import {boardProfileId,withBoardProfile} from './board-profile.mjs';
import {hole} from './circuit.mjs';
import {BOARD,powerHoles} from './board-profile.mjs';
import {componentBody,componentBox} from './footprints.mjs';
import {routeWires} from './wire-routing.mjs';
import {inFrontZone} from './part-front.mjs';
import {routeObstacles,routeHits,runsAlong} from './route-check.mjs';
// Saved with each plan; change it when the connection placement rules change.
export const CONNECTION_LAYOUT_VERSION='supply-feeds-apart-v12';
const dataGroups=plan=>plan.components.map(c=>plan.wires.map((w,index)=>({w,index})).filter(({w})=>[w.from,w.to].some(a=>/^UNO:[DA]\d+$/.test(a)&&Object.values(c.pins||{}).includes(a.slice(4))))).filter(g=>g.length>1);
const groupingCost=plan=>dataGroups(plan).reduce((sum,g)=>sum+(new Set(g.map(({w})=>{const a=w.from.startsWith('UNO:')?w.to:w.from;return a.split(':')[1][0];})).size-1)*100000,0);
// Wires may cross each other, but a wire must never run over another wire's
// end or a part's leg, under a part's body, or along another wire (route-check.mjs).
export function passOvers(plan){
 const obstacles=routeObstacles(plan),routes=routeWires(plan);
 return plan.wires.reduce((n,w,i)=>{const r=routes[i];return n+routeHits(obstacles,i,r?.renderPoints||r?.points||[]);},0)+wireOverlaps(plan);
}
// Pairs of wire stretches that run along each other (route-check.mjs).
export function wireOverlaps(plan){
 const routes=routeWires(plan);let n=0;
 for(let i=0;i<routes.length;i++)for(let j=i+1;j<routes.length;j++)n+=runsAlong(routes[i].points,routes[j].points);
 return n;
}
// Wire ends above the parts: a wire end in a strip below a part's leg there lies
// between the part and the phone, which films the board from below, so it hides the part.
// Such ends are counted and avoided wherever the routes allow (below a pass-over in weight).
export function endsBelowParts(plan){
 const legs=plan.components.flatMap(c=>c.terminals.map(t=>hole(t.hole.split(':')[1])));
 return plan.wires.flatMap(w=>[w.from,w.to]).filter(a=>/^B\d+:[A-J]\d+$/.test(a)).map(a=>hole(a.split(':')[1])).filter(q=>legs.some(l=>l.bus===q.bus&&q.y>l.y)).length;
}
const score=plan=>passOvers(plan)*1e6+endsBelowParts(plan)*1e4+routeWires(plan).reduce((sum,r)=>{
 if(!r.points)return sum+1e9;
 let length=0;for(let i=1;i<r.points.length;i++){const a=r.points[i-1],b=r.points[i];length+=Math.hypot(a.x-b.x,a.y-b.y);}
 return sum+length;
},groupingCost(plan));
// Prefer a free end socket on the existing ground bus, without sacrificing
// valid routes or moving other connections to make room.
function placeMainGroundAtRailEnd(plan){
 let current=plan;
 for(let index=0;index<current.wires.length;index++){
  const wire=current.wires[index],side=wire.from==='UNO:GND'?'to':wire.to==='UNO:GND'?'from':null;
  if(!side||!/^B\d+:R[0-3]H\d+$/.test(wire[side]))continue;
  const [board,name]=wire[side].split(':'),bus=hole(name).bus;
  const endDistance=a=>{const n=Number(a.split('H').at(-1));return Math.min((n-1)%BOARD.power.segmentSize,BOARD.power.segmentSize-1-(n-1)%BOARD.power.segmentSize);};
  if(endDistance(wire[side])===0)continue;
  const occupied=new Set([...current.components.flatMap(c=>c.terminals.map(t=>t.hole)),...current.wires.flatMap((w,i)=>i===index?[]:[w.from,w.to])]);
  const candidates=powerHoles().map(q=>board+':R'+q.row+'H'+(q.index+1)).filter(a=>hole(a.split(':')[1]).bus===bus&&!occupied.has(a)&&endDistance(a)<endDistance(wire[side])).sort((a,b)=>endDistance(a)-endDistance(b));
  for(const target of candidates){
   const next={...current,wires:current.wires.map((w,i)=>i===index?{...w,[side]:target}:w)};
   if(routeWires(next).every(r=>r.points)){current=next;break;}
  }
 }
 return current;
}
// Supply leads apart (so GND does not run over the 5V lead by the rails' end). Moving the
// ground lead to the rail's end could leave the 5V (or 3.3V) lead from the Arduino crossing its end;
// then the supply lead's rail hole moves along its rail to the nearest one where nothing is run over.
// The two supply leads from the Arduino (5V and GND to the rails) must not cross each other either:
// a lead crossing the other right by the rails reads as one lead going to the other's rail.
const feedIndex=(plan,re)=>plan.wires.findIndex(w=>re.test(w.from)||re.test(w.to));
const segCross=(a,b,c,d)=>{const o=(p,q,r)=>Math.sign((q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x));return o(a,b,c)*o(a,b,d)<0&&o(c,d,a)*o(c,d,b)<0;};
function feedsCross(plan){
 const v=feedIndex(plan,/^UNO:(5V|3V3)$/),g=feedIndex(plan,/^UNO:GND\d*$/);if(v<0||g<0)return false;
 const r=routeWires(plan),p=r[v]?.points||[],q=r[g]?.points||[];
 for(let i=1;i<p.length;i++)for(let j=1;j<q.length;j++)if(segCross(p[i-1],p[i],q[j-1],q[j]))return true;
 return false;
}
function clearSupplyFeed(plan){
 let current=plan;
 for(let index=0;index<current.wires.length;index++){
  const wire=current.wires[index],side=/^UNO:(5V|3V3)$/.test(wire.from)?'to':/^UNO:(5V|3V3)$/.test(wire.to)?'from':null;
  if(!side||!/^B\d+:R[0-3]H\d+$/.test(wire[side]))continue;
  const before=passOvers(current),crossed=feedsCross(current);if(!before&&!crossed)break;
  const [board,name]=wire[side].split(':'),bus=hole(name).bus,at=hole(name);
  const occupied=new Set([...current.components.flatMap(c=>c.terminals.map(t=>t.hole)),...current.wires.flatMap((w,i)=>i===index?[]:[w.from,w.to])]);
  const candidates=powerHoles().map(q=>board+':R'+q.row+'H'+(q.index+1)).filter(a=>hole(a.split(':')[1]).bus===bus&&!occupied.has(a)&&a!==wire[side]).sort((a,b)=>Math.abs(hole(a.split(':')[1]).x-at.x)-Math.abs(hole(b.split(':')[1]).x-at.x));
  for(const target of candidates.slice(0,12)){
   const next={...current,wires:current.wires.map((w,i)=>i===index?{...w,[side]:target}:w)};
   const n=passOvers(next);
   if(routeWires(next).every(r=>r.points)&&(n<before||(n===before&&crossed&&!feedsCross(next)))&&!(crossed&&feedsCross(next)&&n>=before)){current=next;if(!feedsCross(next)&&!n)break;}
  }
 }
 return current;
}
// Only substitute electrically equivalent sockets; component pins and Arduino assignments stay fixed.
export function optimizeConnections(plan){return withBoardProfile(boardProfileId(plan),()=>optimizeConnectionsScoped(plan));}
function optimizeConnectionsScoped(plan){
 let current=plan,best=score(plan);
 const complete=()=>!groupingCost(current)&&routeWires(current).every(r=>r.points)&&!passOvers(current)&&!endsBelowParts(current);
 const result=()=>({...clearSupplyFeed(placeMainGroundAtRailEnd(current)),connectionLayoutVersion:CONNECTION_LAYOUT_VERSION});
 // Once all color-aware routes fit, do not relocate sockets to shave off length.
 if(complete())return result();
 const bodies=plan.components.flatMap(c=>[[componentBody(c),.85],[componentBox(c),1.95]]);
 const pins=new Set(plan.components.flatMap(c=>c.terminals.map(t=>t.hole)));
 // Wire ends never move in front of a knob or an RGB LED (part-front.mjs).
 const blocked=a=>inFrontZone(plan.components,a,x=>hole(String(x).split(':')[1]),(BOARD.rows.E+BOARD.rows.F)/2);
 // Move related signal sockets together: single-socket hill climbing can trap
 // one channel below the device even when the whole group can exit above it.
 for(const group of dataGroups(current))for(const row of ['A','B','C','D','E','F','G','H','I','J']){
  const moved=new Set(group.map(x=>x.index)),occupied=new Set([...pins,...current.wires.flatMap((w,i)=>moved.has(i)?[]:[w.from,w.to])]);
  let valid=true;
  const wires=current.wires.map((w,index)=>{
   if(!moved.has(index))return w;const side=w.from.startsWith('UNO:')?'to':'from',a=w[side],[board,name]=a.split(':');
   if(!/^[A-J]/.test(name)||(row<='E')!==(name[0]<='E')){valid=false;return w;}
   const target=board+':'+row+name.slice(1),q=hole(target.split(':')[1]);
   if(occupied.has(target)||blocked(target)||bodies.some(([r,g])=>q.x>=r.x1-g&&q.x<=r.x2+g&&q.y>=r.y1-g&&q.y<=r.y2+g)){valid=false;return w;}
   occupied.add(target);return {...w,[side]:target};
  });
  if(valid){const next={...current,wires},cost=score(next);if(cost<best){current=next;best=cost;if(complete())return result();}}
 }
 for(let pass=0;pass<2;pass++){
 let improved=false;
 for(let index=0;index<current.wires.length;index++)for(const side of ['from','to']){
 const original=current.wires[index][side];if(original.startsWith('UNO:'))continue;
 const [board,name]=original.split(':'),p=hole(name),rail=name.startsWith('R');
 let candidates=rail?powerHoles().filter(q=>hole('R'+q.row+'H'+(q.index+1)).bus===p.bus).map(q=>board+':R'+q.row+'H'+(q.index+1)): [...(name[0]<='E'?'ABCDE':'FGHIJ')].map(row=>board+':'+row+name.slice(1));
 const occupied=new Set([...pins,...current.wires.flatMap((w,i)=>i===index?[w[side==='from'?'to':'from']]:[w.from,w.to])]);
 candidates=candidates.filter(a=>!occupied.has(a)&&(blocked(original)||!blocked(a))&&!bodies.some(([r,g])=>{const q=hole(a.split(':')[1]);return q.x>=r.x1-g&&q.x<=r.x2+g&&q.y>=r.y1-g&&q.y<=r.y2+g;}));
 candidates.sort((a,b)=>Math.abs(hole(a.split(':')[1]).x-p.x)-Math.abs(hole(b.split(':')[1]).x-p.x));
 for(const candidate of candidates.slice(0,rail?8:5)){if(candidate===original)continue;const next={...current,wires:current.wires.map((w,i)=>i===index?{...w,[side]:candidate}:w)},cost=score(next);if(cost<best){current=next;best=cost;improved=true;if(complete())return result();}}
 }
 if(!improved)break;
 }
 return result();
}
