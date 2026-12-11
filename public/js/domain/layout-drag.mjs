import {boardProfile,boardProfileId,hole,powerHoles} from './board-profile.mjs';
import {shiftPlacement} from './placement-move.mjs';
import {componentObstacle,partDisplayBox} from './footprints.mjs';
import {routeWires} from './wire-routing.mjs';

// Drag-and-drop editing. Parts snap to the hole offset closest to the
// drag distance; wire ends move only to a free hole on the same conductor, so
// the circuit's connections never change.
const local=address=>String(address).replace(/^B\d+:/,'');
const isBoard=address=>!String(address).startsWith('UNO:');
export const boardOf=plan=>boardProfile(boardProfileId(plan));

export function nearestHole(plan,x,y){
  const board=boardOf(plan),pitch=board.mainSpan/(board.columns-1);let best=null;
  const consider=(address,p)=>{const d=Math.hypot(p.x-x,p.y-y);if(d<=pitch*.7&&(!best||d<best.d))best={address,d};};
  for(const row of Object.keys(board.rows))for(let col=1;col<=board.columns;col++)consider(row+col,hole(row+col,board));
  for(const p of powerHoles(board))consider(`R${p.row}H${p.index+1}`,p);
  return best?'B1:'+best.address:null;
}

// Offsets (dc columns, dr allowed-row steps) ordered by how well they match the drag.
export function dropOffsets(plan,part,position,dx,dy,limit=6){
  const board=boardOf(plan),pitch=board.mainSpan/(board.columns-1),rowOf=p=>p.terminals?local(p.terminals[0].hole)[0]:p.row;
  const rows=[];
  for(let dr=-10;dr<=10;dr++){try{const next=shiftPlacement(part,position,0,dr);rows.push({dr,y:board.rows[rowOf(next)]-board.rows[rowOf(position)]});}catch{}}
  const base=Math.round(dx/pitch),out=[];
  for(const dc of [base,base-1,base+1])for(const {dr,y} of rows)if(dc||dr)out.push({dc,dr,score:Math.abs(dc*pitch-dx)+Math.abs(y-dy)});
  return out.sort((a,b)=>a.score-b.score).slice(0,limit);
}

// Why a wire end cannot go to hole `to` (null when it can, routing aside).
function endProblem(plan,wire,end,to){
  const board=boardOf(plan),from=local(wire[end]);
  if(hole(from,board).bus!==hole(to,board).bus)return '같은 연결 줄 안에서만 옮길 수 있습니다.';
  const used=new Set([...plan.components.flatMap(c=>c.terminals.map(t=>local(t.hole))),...plan.wires.flatMap(w=>[w.from,w.to].filter(a=>isBoard(a)&&!(w===wire&&a===wire[end])).map(local))]);
  if(used.has(to))return '이미 사용 중인 구멍입니다.';
  const p=hole(to,board);
  if(plan.components.some(c=>{const o=componentObstacle(c);return p.x>o.x1+.01&&p.x<o.x2-.01&&p.y>o.y1+.01&&p.y<o.y2-.01;}))return '부품 아래 구멍에는 꽂을 수 없습니다.';
  return null;
}
export function moveWireEnd(plan,wireId,end,target){
  const wire=plan.wires.find(w=>w.id===wireId);
  if(!wire||!isBoard(wire[end]))throw Error('아두이노 쪽 끝은 옮길 수 없습니다.');
  if(!isBoard(target))throw Error('브레드보드 구멍에 놓아 주세요.');
  const to=local(target);if(local(wire[end])===to)return plan;
  const problem=endProblem(plan,wire,end,to);if(problem)throw Error(problem);
  const next={...plan,wires:plan.wires.map(w=>w===wire?{...w,[end]:'B1:'+to}:w)};
  if(routeWires(next).some(r=>!r.points))throw Error('점퍼선이 지나갈 길이 막힙니다.');
  return next;
}
// Holes a dragged wire end may go to: free holes on its own strip or rail segment.
export function wireEndTargets(plan,wireId,end){
  const board=boardOf(plan),wire=plan.wires.find(w=>w.id===wireId);if(!wire||!isBoard(wire[end]))return [];
  const from=local(wire[end]),bus=hole(from,board).bus,out=[];
  const all=[...Object.keys(board.rows).flatMap(r=>Array.from({length:board.columns},(_,i)=>r+(i+1))),...powerHoles(board).map(p=>`R${p.row}H${p.index+1}`)];
  for(const h of all){if(h===from)continue;const p=hole(h,board);if(p.bus!==bus||endProblem(plan,wire,end,h))continue;out.push({address:'B1:'+h,x:p.x,y:p.y});}
  return out;
}

// Edits are kept by net and original hole so they survive part moves that
// leave that end in place, and are dropped silently otherwise.
export function recordWireEdit(edits,net,from,to){
  const list=(edits||[]).map(e=>({...e})),chained=list.find(e=>e.net===net&&e.to===from);
  if(chained)chained.to=to;else list.push({net,from,to});
  return list.filter(e=>e.from!==e.to);
}
export function applyWireEdits(plan,edits){
  let current=plan;const applied=[];
  for(const edit of edits||[]){
    const wire=current.wires.find(w=>w.net===edit.net&&(w.from===edit.from||w.to===edit.from));if(!wire)continue;
    try{current=moveWireEnd(current,wire.id,wire.from===edit.from?'from':'to',edit.to);applied.push(edit);}catch{}
  }
  return {plan:current,edits:applied};
}

// ---- Drop suggestions. A cheap check against the other input/output devices
// only (supporting parts and wires are re-placed after the drop), so it can
// run for every offset when a drag starts. The worker still validates the drop.
const ROWS='ABCDEFGHIJ';
export function candidateTerminals(part,position,dc,dr){
  const next=shiftPlacement(part,position,dc,dr);
  if(next.terminals)return {position:next,terminals:next.terminals};
  const shift=ROWS.indexOf(next.row)-ROWS.indexOf(position.row),cols=next.col-position.col;
  return {position:next,terminals:part.terminals.map(t=>{const h=local(t.hole),row=ROWS[ROWS.indexOf(h[0])+shift];return {...t,hole:'B1:'+row+(+h.slice(1)+cols)};})};
}
const overlaps=(a,b)=>a.x1<b.x2&&a.x2>b.x1&&a.y1<b.y2&&a.y2>b.y1;
export function feasibleSpots(plan,part,position,{isDevice}){
  const board=boardOf(plan),netOf=new Map((plan.nets||[]).flatMap(n=>n.endpoints.map(ep=>[ep,n.id])));
  const others=plan.components.filter(c=>c.id!==part.id&&isDevice(c));
  const taken=new Map();for(const c of others)for(const t of c.terminals)taken.set(hole(local(t.hole),board).bus,netOf.get(c.id+':'+t.label)||c.id+':'+t.label);
  const bodies=others.map(c=>componentObstacle(c)),spots=[],seen=new Set();
  // Its own spot is always a target: dropping there leaves the layout as is.
  {const body=componentObstacle(part);spots.push({dc:0,dr:0,home:true,terminals:part.terminals,body,view:partDisplayBox(part),x:(body.x1+body.x2)/2,y:(body.y1+body.y2)/2});seen.add(part.terminals.map(t=>t.hole).join());}
  for(let dr=-10;dr<=10;dr++)for(let dc=-board.columns;dc<=board.columns;dc++){
    if(!dc&&!dr)continue;let found;try{found=candidateTerminals(part,position,dc,dr);}catch{continue;}
    const key=found.terminals.map(t=>t.hole).join();if(seen.has(key))continue;seen.add(key);
    let ok=true;const points=[];
    for(const t of found.terminals){const h=local(t.hole);let p;try{p=hole(h,board);}catch{ok=false;break;}points.push(p);
      const owner=taken.get(p.bus),net=netOf.get(part.id+':'+t.label)||part.id+':'+t.label;if(owner&&owner!==net){ok=false;break;}}
    if(!ok)continue;
    const body=componentObstacle({...part,terminals:found.terminals});if(bodies.some(b=>overlaps(body,b)))continue;
    spots.push({dc,dr,terminals:found.terminals,body,view:partDisplayBox({...part,terminals:found.terminals}),x:(body.x1+body.x2)/2,y:(body.y1+body.y2)/2});
  }
  return spots;
}
// Swapping places: a part dropped on another input/output part trades places with it.
// Each goes where the other's middle was (the nearest offsets that fit the board), and the layout
// tries these pairs in order (the drop's worker keeps the first that packs and routes).
function offsetsToward(plan,part,position,target,limit){
  const board=boardOf(plan),pitch=board.mainSpan/(board.columns-1),body=componentObstacle(part),from={x:(body.x1+body.x2)/2,y:(body.y1+body.y2)/2};
  const base=Math.round((target.x-from.x)/pitch),out=[];
  for(const dc of [base,base-1,base+1])for(let dr=-10;dr<=10;dr++){
    let found;try{found=candidateTerminals(part,position,dc,dr);for(const t of found.terminals)hole(local(t.hole),board);}catch{continue;}
    const b=componentObstacle({...part,terminals:found.terminals}),d=Math.hypot((b.x1+b.x2)/2-target.x,(b.y1+b.y2)/2-target.y);
    out.push({dc,dr,d,position:found.position,view:partDisplayBox({...part,terminals:found.terminals})});
  }
  const seen=new Set();return out.sort((a,b)=>a.d-b.d).filter(o=>{const k=JSON.stringify(o.position);if(seen.has(k))return false;seen.add(k);return true;}).slice(0,limit);
}
const middle=c=>{const b=componentObstacle(c);return {x:(b.x1+b.x2)/2,y:(b.y1+b.y2)/2};};
export function swapSpot(plan,a,b,positions,limit=4){
  const ta=offsetsToward(plan,a,positions[a.id],middle(b),3),tb=offsetsToward(plan,b,positions[b.id],middle(a),3);
  if(!ta.length||!tb.length)return null;
  const pairs=ta.flatMap(x=>tb.map(y=>({x,y,d:x.d+y.d}))).sort((p,q)=>p.d-q.d).slice(0,limit);
  const candidates=pairs.map(({x,y})=>({...positions,[a.id]:x.position,[b.id]:y.position}));
  const body=componentObstacle(b);
  return {swap:true,with:b.id,candidates,view:ta[0].view,otherView:tb[0].view,body,x:(body.x1+body.x2)/2,y:(body.y1+body.y2)/2};
}
export function nearestSpot(spots,x,y){let best=null;for(const s of spots){const d=Math.hypot(s.x-x,s.y-y);if(!best||d<best.d)best={s,d};}return best?.s||null;}
