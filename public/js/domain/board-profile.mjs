import {squirclePath} from './squircle.mjs';
import {getDiagramColors} from './diagram-colors.mjs';
// All coordinates are millimetres between hole centres. Keep the original
// measured 400-hole profile intact for saved plans and printed overlays.
export const BOARD_PROFILES={
 'measured-400-v1':{id:'measured-400-v1',name:'400홀',width:81.5,height:53.25,
  mainX:4.625,mainSpan:72.25,columns:30,holeRadius:.7,holeColor:'#eef1f5',
  rows:{A:13,B:15.5,C:18,D:20.5,E:23,F:30.25,G:32.75,H:35.25,I:37.75,J:40.25},
  power:{x:5.5,span:70.5,count:25,segmentSize:25,groupPitch:15.125,holePitch:2.5,rows:[3.25,5.75,47.5,50]},
  channel:{x:3.1,y:25.525,width:75.3,height:2.2}},
 'measured-830-v1':{id:'measured-830-v1',name:'830홀',width:163.25,height:54,
  mainX:4.125,mainSpan:155,columns:63,holeRadius:.7,holeColor:'#eef1f5',
  // A = outer rail 3.2 + rail row pitch 2.5 + measured separation 6.7.
  // Eight row intervals + the E/F gap account for the measured 27.25 span.
  rows:Object.fromEntries([...'ABCDEFGHIJ'].map((row,i)=>[row,12.4+(i<5?i*2.46875:4*2.46875+7.5+(i-5)*2.46875)])),
  power:{x:8.625,span:146,count:50,segmentSize:25,groupPitch:15.125,holePitch:2.5,segmentPitch:75.5,rows:[3.2,5.7,48.3,50.8]},
  channel:{x:3.1,y:24.925,width:157.05,height:2.2}}
};
export const DEFAULT_BOARD_PROFILE='measured-830-v1',LEGACY_BOARD_PROFILE='measured-400-v1';
export function boardProfile(id){const board=BOARD_PROFILES[id];if(!board)throw Error('지원하지 않는 브레드보드 규격입니다.');return board;}
export function boardProfileId(value){return value?.breadboardProfile||value?.boards?.[0]?.profileId||(BOARD_PROFILES[value?.board]?value.board:LEGACY_BOARD_PROFILE);}
export let BOARD=BOARD_PROFILES[LEGACY_BOARD_PROFILE];
// Synchronous scope keeps worker, screen and print calculations isolated per plan.
export function withBoardProfile(id,fn){const previous=BOARD;BOARD=boardProfile(id);try{return fn();}finally{BOARD=previous;}}
// Speed: layout asks for the same holes tens of thousands of times; each board's answers are
// kept (frozen, so no caller can change a shared one).
const holeCache=new WeakMap();
export function hole(address,board=BOARD){
  let seen=holeCache.get(board);if(!seen)holeCache.set(board,seen=new Map());
  const known=seen.get(address);if(known)return known;
  const found=Object.freeze(holeOf(address,board));seen.set(address,found);return found;
}
function holeOf(address,board){
  const rail=/^R([0-3])H(\d{1,2})$/.exec(address);
  if(rail&&+rail[2]>=1&&+rail[2]<=board.power.count){const i=+rail[2]-1,segment=Math.floor(i/board.power.segmentSize),local=i%board.power.segmentSize;return {x:board.power.x+segment*(board.power.segmentPitch||0)+Math.floor(local/5)*board.power.groupPitch+local%5*board.power.holePitch,y:board.power.rows[+rail[1]],bus:`rail:${rail[1]}`+(board.power.count>board.power.segmentSize?`:${segment}`:'')};}
  const m=/^([A-J])(\d{1,2})$/.exec(address);
  if(!m||+m[2]<1||+m[2]>board.columns)throw Error(`구멍 위치 오류: ${address}`);
  return {x:board.mainX+(+m[2]-1)*board.mainSpan/(board.columns-1),y:board.rows[m[1]],bus:`${m[1]<='E'?'top':'bottom'}:${+m[2]}`};
}
export function powerHoles(board=BOARD){return board.power.rows.flatMap((y,row)=>Array.from({length:board.power.count},(_,i)=>({row,index:i,...hole(`R${row}H${i+1}`,board)})));}
// Each rail segment is one conductor; tint it like a printed rail.
// As on the measured board (tests/web/fixtures/measured-breadboard.svg) both
// pairs read − + from the top, matching the planner (GND rows 0/2, supplies 1/3).
function railBars(){const holes=powerHoles(),r=BOARD.holeRadius*.55+.28;let out='';
  for(let row=0;row<BOARD.power.rows.length;row++){const segments=new Map();for(const p of holes.filter(h=>h.row===row)){const key=hole(`R${row}H${p.index+1}`).bus;segments.set(key,[...(segments.get(key)||[]),p]);}
    const plus=row%2===1;
    for(const ps of segments.values())out+=`<path class="cp22-rail cp22-rail-${plus?'plus':'minus'}" data-bus="${hole(`R${row}H${ps[0].index+1}`).bus}" d="${railPath(ps.map(p=>p.x).sort((a,b)=>a-b),ps[0].y,r)}" fill="${plus?'#f8e1e1':'#dfe8f9'}"/>`;}
  return out;}
// One rail conductor: full height over each group of five holes, half height
// over the hole-free gaps between groups. The height changes along a short S
// (a cubic curve, flat at both ends) just past a group's last hole and just
// before the next group's first hole; the gap between stays thin and straight.
function railPath(xs,y,r){
  const groups=[];for(const x of xs){const g=groups.at(-1);if(g&&x-g.at(-1)<BOARD.power.holePitch*1.5)g.push(x);else groups.push([x]);}
  const n=v=>Math.round(v*1000)/1000,h=r/2,c=(a,b,y1,y2)=>`C${n((a+b)/2)} ${n(y1)} ${n((a+b)/2)} ${n(y2)} ${n(b)} ${n(y2)}`;
  const first=groups[0][0],last=groups.at(-1).at(-1);
  // Each gap: an S of length S down after the group, thin and straight, then
  // an S back up before the next group.
  const S=1.1,gaps=groups.slice(1).map((g,i)=>{const a=groups[i].at(-1)+r*.6,b=g[0]-r*.6,len=Math.min(S,(b-a)/3);return {a,b,m1:a+len,m2:b-len};});
  let d=`M${n(first)} ${n(y-r)}`;
  for(const g of gaps)d+=`H${n(g.a)}${c(g.a,g.m1,y-r,y-h)}H${n(g.m2)}${c(g.m2,g.b,y-h,y-r)}`;
  d+=`H${n(last)}A${n(r)} ${n(r)} 0 0 1 ${n(last)} ${n(y+r)}`;
  for(const g of [...gaps].reverse())d+=`H${n(g.b)}${c(g.b,g.m2,y+r,y+h)}H${n(g.m1)}${c(g.m1,g.a,y+h,y+r)}`;
  return d+`H${n(first)}A${n(r)} ${n(r)} 0 0 1 ${n(first)} ${n(y-r)}Z`;
}
// No centre channel is drawn: the strips already show the two halves.
export function boardBase(){const colors=getDiagramColors();return `<path class="cp2-board-surface" d="${squirclePath(.25,.25,BOARD.width-.5,BOARD.height-.5,1.4)}" fill="${colors.surface}" stroke="${colors.outline}" stroke-width=".5"/>${railBars()}${powerHoles().map(p=>`<circle class="cp2-power-hole" cx="${p.x}" cy="${p.y}" r="${BOARD.holeRadius*.55}" fill="${colors.holes}"/>`).join('')}`;}
