import {frontOf} from './part-front.mjs';
import {routeObstacles,routeHits,runsAlong} from './route-check.mjs';
import {boardProfileId,withBoardProfile} from './board-profile.mjs';
import {roundedPath,octilinear} from './wire-path.mjs';
import {BOARD,hole} from './circuit.mjs';
import {assignUnoPins,unoPlacement,unoExits,unoBounds,withUnoGap} from './arduino-board.mjs';
const address=a=>/^UNO:|^B\d+:/.test(a)?a:'B1:'+a;
const point=a=>{const {x,y}=hole(address(a).split(':')[1]);return {x,y};};
const cache=new WeakMap();
// Lead spacing: wires side by side in a lane keep more than one wire's
// width (1 mm) of space between them.
const TRACK=2.1;
export function isRailBridge(wire,profile=BOARD){
  const a=/^(B\d+):R([0-3])H(\d+)$/.exec(wire.from),b=/^(B\d+):R([0-3])H(\d+)$/.exec(wire.to);
  return !!(a&&b&&a[1]===b[1]&&a[2]===b[2]&&Math.floor((+a[3]-1)/profile.power.segmentSize)!==Math.floor((+b[3]-1)/profile.power.segmentSize));
}
// Jumper wires may cross over parts (the editor fades parts or wires on
// request), so every wire takes the shortest path using only horizontal,
// vertical and 45° segments. Routing therefore never fails, and layout
// generation does not stall searching around obstacles. Arduino wires end
// on the header pins of the Uno drawn beside the breadboard (arduino-board.mjs).
export function routeWires(plan,options={}){return withBoardProfile(boardProfileId(plan),()=>withUnoGap(plan,BOARD,plan.arduinoSide==='right'?'right':'left',point,()=>routeWiresScoped(plan)));}
export {octilinear};
function routeWiresScoped(plan){
  const side=plan.arduinoSide==='right'?'right':'left',cached=cache.get(plan);
  if(cached?.side===side)return cached.routes;
  // Arduino wires leave the board without crossing it (unoExits), then take
  // the straight + 45° path to the hole.
  const pins=assignUnoPins(plan,BOARD,side,point),place=unoPlacement(BOARD,side),targets=new Map(plan.wires.filter(w=>pins.has(w.id)).map(w=>[w.id,point([w.from,w.to].map(address).find(x=>!x.startsWith('UNO:')))])),obstacles=[...plan.wires.flatMap(w=>[w.from,w.to].map(address).filter(a=>!a.startsWith('UNO:')).map(point)),...plan.components.flatMap(c=>c.terminals.filter(t=>/^B\d+:/.test(address(t.hole))).map(t=>point(t.hole)))],
    // A wire ending behind a knob or an RGB LED module does not come up across
    // the part's front: it runs along the nearest hole-free lane behind the
    // hole (the centre groove, or the gap by the rails) and drops into it
    // (part-front.mjs). Value: that lane's y.
    lanes=[(BOARD.power.rows[1]+BOARD.rows.A)/2,(BOARD.rows.E+BOARD.rows.F)/2,(BOARD.rows.J+BOARD.power.rows[2])/2],
    sideways=new Map([...targets].flatMap(([id,q])=>{const c=plan.components.find(c=>{const f=frontOf(c,x=>point(address(x)));if(!f||Math.abs(f.y)<.5)return false;const ps=c.terminals.map(t=>point(address(t.hole)));
      return q.x>=Math.min(...ps.map(p=>p.x))-1.5&&q.x<=Math.max(...ps.map(p=>p.x))+1.5&&(q.y-ps[0].y)*f.y<0&&Math.abs(q.y-ps[0].y)<12;});if(!c)return [];
      const f=frontOf(c,x=>point(address(x))),behind=lanes.filter(y=>(y-q.y)*f.y<0).sort((a,b)=>Math.abs(a-q.y)-Math.abs(b-q.y))[0];return behind===undefined?[]:[[id,behind]];})),
    // Wires sharing one lane each get a track of their own in it (TRACK mm
    // apart, inside the hole-free gap): the wire dropping furthest from the
    // Arduino runs furthest from the holes, so drops never cross the others.
    _tracks=(()=>{const gaps=[[BOARD.power.rows[1],BOARD.rows.A],[BOARD.rows.E,BOARD.rows.F],[BOARD.rows.J,BOARD.power.rows[2]]],unoX=side==='right'?BOARD.width:0,groups=new Map();
      for(const [id,y] of sideways)groups.set(y,[...(groups.get(y)||[]),id]);
      for(const [y,ids] of groups){if(ids.length<2)continue;const gap=gaps.find(([a,b])=>y>a&&y<b),step=gap?Math.min(TRACK,(gap[1]-gap[0]-2)/(ids.length-1)):TRACK;
        ids.sort((a,b)=>Math.abs(targets.get(a).x-unoX)-Math.abs(targets.get(b).x-unoX));
        ids.forEach((id,k)=>{const away=Math.sign(y-targets.get(id).y)||1;sideways.set(id,y+away*(k-(ids.length-1)/2)*step);});}})(),
    checks=routeObstacles(plan),hitsOf=(id,p)=>routeHits(checks,plan.wires.findIndex(w=>w.id===id),p),
    exits=unoExits(pins,place,unoBounds(BOARD,side,plan.hardware?.board),targets,obstacles,sideways,{y1:0,y2:BOARD.height},hitsOf,lanes.flatMap(y=>[y,y-TRACK,y+TRACK]));
  const obstacles2=routeObstacles(plan);
  // Every wire's possible paths: an Arduino wire's exit is fixed; any other wire takes two bends
  // (straight first, or 45° first). Points run from w.from to w.to.
  const choices=plan.wires.map(w=>{
    const pin=pins.get(w.id),ends=[w.from,w.to].map(address);
    if(pin){const exit=exits.get(w.id);return {radius:exit.radius,pin,options:[ends[0].startsWith('UNO:')?exit.points:[...exit.points].reverse()]};}
    const a=point(ends[0]),b=point(ends[1]);
    // Only when both run along another wire: right-angle paths, and paths
    // through a hole-free lane (by the rails or the groove) at one of three heights.
    const lanes=[(BOARD.power.rows[1]+BOARD.rows.A)/2,(BOARD.rows.E+BOARD.rows.F)/2,(BOARD.rows.J+BOARD.power.rows[2])/2].flatMap(y=>[y,y-TRACK,y+TRACK]);
    return {radius:1.6,options:[octilinear(a,b,true),octilinear(a,b,false)],fallback:()=>[[a,{x:a.x,y:b.y},b],[a,{x:b.x,y:a.y},b],...lanes.map(y=>[a,{x:a.x,y},{x:b.x,y},b])]};
  });
  // First the path that runs over or under fewer things (route-check.mjs);
  // then, a few rounds, each wire takes again the path that also runs along
  // no other wire's chosen path. Running along another wire counts like
  // running over an end: never, unless every path does.
  const chosen=choices.map((c,i)=>c.options.map(p=>[routeHits(obstacles2,i,p),p]).sort((x,y)=>x[0]-y[0])[0][1]);
  for(let round=0;round<4;round++){let changed=false;
    choices.forEach((c,i)=>{if(c.options.length<2&&!c.fallback)return;
      const along=p=>chosen.reduce((n,q,j)=>n+(j===i?0:runsAlong(p,q)),0),cost=p=>along(p)*1000+routeHits(obstacles2,i,p);
      const pick=pool=>pool.map(p=>[cost(p),p]).sort((x,y)=>x[0]-y[0])[0];
      let [value,best]=pick(c.options);if(value>0&&c.fallback)[value,best]=pick([...c.options,...c.fallback()]);   // (also when the path runs over a part or an end, not only along a wire)
      if(best!==chosen[i]){chosen[i]=best;changed=true;}});
    if(!changed)break;}
  const routes=plan.wires.map((w,i)=>({id:w.id,points:chosen[i],ports:[],unoPin:choices[i].pin||null,...roundedPath(chosen[i],()=>true,choices[i].radius)}));
  cache.set(plan,{side,routes});return routes;
}
