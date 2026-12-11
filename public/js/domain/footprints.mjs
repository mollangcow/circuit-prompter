import {BOARD,hole,boardProfile} from './board-profile.mjs';
export const TACT_FOOTPRINT={id:'tact-holes-3x6',columns:3,rows:6};
// The kit's tact switch has common contacts along the long (six-hole) axis.
// Its normal orientation straddles the centre channel, one contact per column.
export function tactTerminals(col,row='D',pinOrder=['A1','B1','A2','B2']){
  if(!Number.isInteger(col)||col<1||col+2>BOARD.columns)throw Error('택트 스위치가 브레드보드 안에 들어오도록 놓아 주세요.');
  const bottom={C:'F',D:'G',E:'H'}[row];
  if(!bottom)throw Error('택트 스위치는 E줄과 F줄 사이 홈을 가로질러 C, D, E 줄에서 시작해 주세요.');
  const holes={A1:row+col,B1:row+(col+2),A2:bottom+col,B2:bottom+(col+2)};
  return pinOrder.map(label=>({label,hole:holes[label]}));
}

// Body envelope is separate from the insertion-pin footprint.
// How far the disc of a disc part reaches behind its legs (centre offset and drawn radius, part-art.mjs).
const DISC_REACH={ldr:{off:3.1,r:3.1},capacitor:{off:3.1,r:3.1},piezo:{off:3.4,r:3.3}};   // r: the drawn disc and its outline, plus a little room so neighbours do not touch it
// Which way a disc part's disc sits from its leg row, as part-art.mjs draws it:
// behind the row (up for a row of legs, left for a column), below a row of legs in row J.
export function discOut(part){
  const holes=(part.terminals||[]).map(t=>String(t.hole||'').replace(/^B\d+:/,'')),rows=holes.map(h=>h[0]),cols=holes.map(h=>h.slice(1));
  // Bottom row: a 조도센서 in row J has its disc below its legs, off the strips,
  // so the disc does not hide the strips its resistor and wires use above it.
  if(new Set(rows).size===1&&new Set(cols).size>1)return rows[0]==='J'?{x:0,y:1}:{x:0,y:-1};
  return {x:-1,y:0};
}
export function componentBody(part){
 const board=part.breadboardProfile?boardProfile(part.breadboardProfile):BOARD;
 const ps=part.terminals.map(t=>hole(t.hole.replace(/^B\d+:/,''),board)),xs=ps.map(p=>p.x),ys=ps.map(p=>p.y);
 const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
 const tact=['pushbutton','button'].includes(part.type||part.catalogId),cx=(minX+maxX)/2,cy=(minY+maxY)/2;
 const width=tact?5*board.mainSpan/(board.columns-1):maxX-minX+2,height=tact?5*(board.rows.B-board.rows.A):maxY-minY+2;
 const box={x1:cx-width/2,x2:cx+width/2,y1:cy-height/2,y2:cy+height/2};
 // Disc parts with legs one hole apart (조도센서, 콘덴서, a tight piezo) are drawn
 // with the disc beside the leg row (discOut), so the disc is part of the body and nothing
 // (such as a resistor) is packed under it.
 const reach=DISC_REACH[part.type||part.catalogId];
 if(reach&&ps.length===2&&Math.hypot(maxX-minX,maxY-minY)<4){
  const o=discOut(part),dx=cx+o.x*reach.off,dy=cy+o.y*reach.off;
  box.x1=Math.min(box.x1,dx-reach.r);box.x2=Math.max(box.x2,dx+reach.r);box.y1=Math.min(box.y1,dy-reach.r);box.y2=Math.max(box.y2,dy+reach.r);}
 // An RGB LED module's LED lies toward the front (part-art.mjs draws it from the
 // side), so the LED is part of the body and nothing is packed under it.
 if((part.type||part.catalogId)==='rgb-led-module'&&ps.length>1){
  const row=Math.abs(maxX-minX)>=Math.abs(maxY-minY),reach=height/2+6.4,half=2.9;
  if(row){box.y2=Math.max(box.y2,cy+reach);box.x1=Math.min(box.x1,cx-half);box.x2=Math.max(box.x2,cx+half);}
  else{box.x2=Math.max(box.x2,cx+reach);box.y1=Math.min(box.y1,cy-half);box.y2=Math.max(box.y2,cy+half);}}
 return box;
}

// Screen drawing: a snug box around the pins. Packing still uses
// componentBox/componentObstacle; the wide print margins are not drawn.
export function partDisplayBox(part,pad=1.5){
 const board=part.breadboardProfile?boardProfile(part.breadboardProfile):BOARD;
 const ps=part.terminals.map(t=>hole(t.hole.replace(/^B\d+:/,''),board));
 return {x1:Math.min(...ps.map(p=>p.x))-pad,x2:Math.max(...ps.map(p=>p.x))+pad,y1:Math.min(...ps.map(p=>p.y))-pad,y2:Math.max(...ps.map(p=>p.y))+pad};
}
// Display bounds use pin centres, not the larger physical body.
export function componentBox(part){
 const board=part.breadboardProfile?boardProfile(part.breadboardProfile):BOARD;
 const ps=part.terminals.map(t=>hole(t.hole.replace(/^B\d+:/,''),board)),halfX=board.holeRadius+2.5/2+.5,halfY=board.holeRadius+(board.rows.B-board.rows.A)/2+.5;
 return {x1:Math.min(...ps.map(p=>p.x))-halfX,x2:Math.max(...ps.map(p=>p.x))+halfX,y1:Math.min(...ps.map(p=>p.y))-halfY,y2:Math.max(...ps.map(p=>p.y))+halfY};
}
export function componentObstacle(part){
 const body=componentBody(part),box=componentBox(part);
 return {x1:Math.min(body.x1,box.x1),x2:Math.max(body.x2,box.x2),y1:Math.min(body.y1,box.y1),y2:Math.max(body.y2,box.y2)};
}
