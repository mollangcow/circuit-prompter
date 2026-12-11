import {boardProfile,hole} from './board-profile.mjs';
// Move between valid pin footprints; skip the central gap for multi-row parts.
export function shiftPlacement(part,position,dc,dr){
  if(position.terminals){
    const board=boardProfile(part.breadboardProfile),rows='ABCDEFGHIJ';
    if(part.mount==='dip'&&dr)throw Error('E줄과 F줄 사이 홈에 걸친 채로 두어야 합니다.');
    for(let step=1;step<=10;step++){
      const delta=dr*step,ys=[];let valid=true;
      const terminals=position.terminals.map(t=>{const h=t.hole.split(':')[1],row=rows[rows.indexOf(h[0])+delta];if(!row){valid=false;return t;}ys.push(board.rows[row]-board.rows[h[0]]);return {...t,hole:'B1:'+row+(+h.slice(1)+dc)};});
      if(valid&&Math.max(...ys)-Math.min(...ys)<.01)return {...position,terminals};
      if(!dr)break;
    }
    throw Error('더 옮길 수 없습니다.');
  }
  const rows=part.mount==='tact'||['pushbutton','button'].includes(part.type||part.catalogId)?'CDE':part.mount==='dip'?'E':'ABCDEFGHIJ';
  const index=rows.indexOf(position.row),next=index+dr;
  if(dr&&(next<0||next>=rows.length))throw Error('더 옮길 수 없습니다.');
  return {...position,col:position.col+dc,row:dr&&next>=0&&next<rows.length?rows[next]:position.row};
}

export function rotatePlacement(part,position,turn,board,offset={x:0,y:0}){
  const points=part.terminals.map(t=>{const h=t.hole.split(':')[1];return {label:t.label,x:(+h.slice(1)-1)*board.mainSpan/(board.columns-1),y:board.rows[h[0]]};});
  const cx=(Math.min(...points.map(p=>p.x))+Math.max(...points.map(p=>p.x)))/2,cy=(Math.min(...points.map(p=>p.y))+Math.max(...points.map(p=>p.y)))/2,pitch=board.mainSpan/(board.columns-1);
  const rotated=points.map(p=>({label:p.label,x:turn===2?2*cx-p.x:cx+(turn>0?-1:1)*(p.y-cy),y:turn===2?2*cy-p.y:cy+(turn>0?1:-1)*(p.x-cx)}));
  // Snap the rotated footprint as one unit, preserving every pin's spacing.
  const minX=Math.min(...rotated.map(p=>p.x)),minY=Math.min(...rotated.map(p=>p.y));
  const dx=Math.round(minX/pitch)*pitch-minX+offset.x,closest=Object.entries(board.rows).sort((a,b)=>Math.abs(a[1]-minY)-Math.abs(b[1]-minY))[0],dy=closest[1]-minY+offset.y;
  const terminals=rotated.map(p=>{const col=Math.round((p.x+dx)/pitch)+1,row=Object.entries(board.rows).find(([,y])=>Math.abs(y-p.y-dy)<.2);if(!row||col<1||col>board.columns||Math.abs((col-1)*pitch-p.x-dx)>.2)throw Error('회전한 다리가 브레드보드 구멍에 맞지 않습니다.');return {label:p.label,hole:'B1:'+row[0]+col};});
  return {...position,terminals};
}

// Search actual row coordinates, including the centre channel, nearest first.
export function nearbyRotations(part,position,turn,board){
 const pitch=board.mainSpan/(board.columns-1),rows=Object.values(board.rows),options=[],seen=new Set();
 const offsets=new Set([0]);for(const a of rows)for(const b of rows)if(Math.abs(a-b)<=pitch*6)offsets.add(a-b);
 for(let col=-6;col<=6;col++)for(const y of offsets){const x=col*pitch;if(Math.hypot(x,y)>pitch*6)continue;
  try{const placement=rotatePlacement(part,position,turn,board,{x,y}),key=JSON.stringify(placement.terminals);if(seen.has(key))continue;seen.add(key);options.push({placement,distance:Math.hypot(x,y)});}catch{}
 }
 return options.sort((a,b)=>a.distance-b.distance).map(x=>x.placement);
}
export function placeNearbyRotation(parts,positions,turn,board,validate){
 const options=parts.map(p=>nearbyRotations(p,positions[p.id],turn,board));
 const shortsContacts=p=>{
  const buses=group=>p.terminals.filter(t=>t.label.startsWith(group)).map(t=>t.hole.split(':')[0]+':'+hole(t.hole.split(':')[1],board).bus);
  const a=buses('A'),b=buses('B');return a.some(bus=>b.includes(bus));
 };
 for(let i=0;i<parts.length;i++)if(['pushbutton','button'].includes(parts[i].type||parts[i].catalogId)&&options[i].length&&options[i].every(shortsContacts))throw Error('90도 회전하면 데이터와 GND 접점이 브레드보드의 같은 연결 줄에 꽂혀 버튼 입력을 구분할 수 없습니다. 위치를 옮겨도 이 방향으로는 연결할 수 없습니다.');

 const queue=[{indices:parts.map(()=>0),cost:0}],seen=new Set();
 while(queue.length){queue.sort((a,b)=>a.cost-b.cost);const {indices}=queue.shift(),key=indices.join(',');if(seen.has(key))continue;seen.add(key);
  if(indices.some((n,i)=>!options[i][n]))continue;
  const next=structuredClone(positions);parts.forEach((p,i)=>{next[p.id]=options[i][indices[i]];});
  try{return {positions:next,plan:validate(next)};}catch{}
  indices.forEach((n,i)=>{const next=[...indices];next[i]++;queue.push({indices:next,cost:next.reduce((a,b)=>a+b,0)});});
  if(seen.size>=256)break;
 }
 throw Error('주변 6칸 안에 다리 간격과 연결을 유지한 채 회전할 자리가 없습니다.');
}
