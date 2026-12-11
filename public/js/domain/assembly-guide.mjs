import {partArt,roundRectPath,opaque} from './part-art.mjs';
import {boardProfileId,withBoardProfile} from './board-profile.mjs';
import {getDiagramColors,labelColor} from './diagram-colors.mjs';
import {wireKind,wireColor as connectionColor} from './wire-style.mjs';
import {partDisplayBox} from './footprints.mjs';
import {BOARD,hole,esc} from './circuit.mjs';
import {partBodyColor} from './part-colors.mjs';
import {boardBase} from './board-profile.mjs';
import {routeWires} from './wire-routing.mjs';
import {renderUno,unoBounds,withUnoGap} from './arduino-board.mjs';
import {catalogById,diagram} from './catalog.mjs';
const address=a=>a.startsWith('UNO:')||/^B\d+:/.test(a)?a:'B1:'+a;
const partType=c=>({rgb:'rgb-led',button:'pushbutton'})[c.type]||c.type;
export const partName=c=>catalogById[partType(c)]?.name||c.name;
// Every leg is a white-ringed dot; polarity is its fill colour (+ red,
// − black, RGB channels in their own colour, grey when the leg has no
// polarity), so it never relies on the group colour. A common pin follows its net.
const RED='#dc2626',BLACK='#111827',CHANNEL={R:'#e5484d',G:'#30a46c',B:'#3e63dd'};
// Plus mark: a small white plus inside each red (+) leg dot, so the + leg reads
// without telling red from the other colours.
const plusMark=p=>`<path class="cp22-plus" d="M${(p.x-.4).toFixed(3)} ${p.y}h.8M${p.x} ${(p.y-.4).toFixed(3)}v.8" stroke="#fff" stroke-width=".2" stroke-linecap="round" fill="none" pointer-events="none"/>`;
export function legColor(plan,c,t){
  const type=partType(c),label=t.label;
  if(type.startsWith('led-')||type==='diode')return label==='A'?RED:label==='K'?BLACK:null;
  if(['rgb-led','rgb-led-module'].includes(type)){if(CHANNEL[label])return CHANNEL[label];
    if(label==='COM'){const net=(plan.nets||[]).find(n=>n.endpoints.includes(c.id+':COM'));return net?.endpoints.some(e=>/^UNO:(5V|3V3|VIN)$/.test(e))||plan.hardware?.polarity==='anode'?RED:BLACK;}}
  if(['+','VCC','5V','VDD','3V3'].includes(label))return RED;
  if(['-','VSS'].includes(label)||/^GND\d*$/.test(label))return BLACK;
  return null;
}
function legTitle(c,t){const type=partType(c);if(type.startsWith('led-'))return t.label==='A'?'긴 다리(+)':'짧은 다리(−)';if(type==='diode')return t.label==='K'?'띠 있는 다리(캐소드, K)':'애노드(A)';return t.label;}
export function placeName(raw){
  const a=address(raw);
  if(a.startsWith('UNO:')){const pin=a.slice(4);return /^D\d+$/.test(pin)?`아두이노에서 ${pin.slice(1)}번(${pin}) 소켓`:`아두이노에서 ${pin==='3V3'?'3.3V':pin}라고 적힌 소켓`;}
  const [board,h]=a.split(':');const rail=/^R([0-3])H(\d+)$/.exec(h);if(rail)return `브레드보드 ${+rail[1]<2?'상단':'하단'} ${[1,2].includes(+rail[1])?'안쪽':'바깥쪽'} 전원 레일의 왼쪽에서 ${rail[2]}번째 구멍`;return `브레드보드 ${h[0]}줄 ${h.slice(1)}번 구멍`;
}
function terminalName(c,t,j){
  const type=partType(c);
  if(type.startsWith('led-'))return t.label==='A'?'긴 다리(+)':'짧은 다리(−, 몸통이 평평한 쪽)';
  // Legs are named by what is printed or by their hole, never by where they sit (left, middle…).
  if(type==='pushbutton')return `${address(t.hole).split(':')[1]} 다리`;
  if(type==='resistor')return `${address(t.hole).split(':')[1]} 다리`;
  if(type==='diode')return t.label==='K'?'띠 있는 다리':'띠 없는 다리';
  if(['rgb-led','rgb-led-module'].includes(type))return ({R:'빨강 빛 제어 다리(R)',G:'초록 빛 제어 다리(G)',B:'파랑 빛 제어 다리(B)',COM:'공통 다리(부품 규격에서 확인한 다리)'})[t.label];
  return ({VCC:'전원 다리',GND:'GND 다리',SIGNAL:'신호 다리',WIPER:'신호 다리',OUT:'신호 다리', '+':'플러스(+) 다리','-':'마이너스(−) 다리'})[t.label]||`${t.label} 표시의 다리`;
}
export function beginnerSteps(plan){
  const components=plan.components.map((c,i)=>{
    const type=partType(c),external=c.mount==='external';
    let description=external?'부품 본체는 브레드보드 옆에 두고, 각 다리에 점퍼선을 꽂아 표시한 구멍까지 연결해 주세요.':'색칠된 자리 위에 부품을 놓고 흰색 구멍에 다리를 하나씩 꽂습니다.';
    if(type==='pushbutton')description='기본 방향은 가로 3개, 세로 6개 구멍 간격으로 E줄과 F줄 사이 홈을 가로질러 꽂습니다. 긴 쪽을 따라 같은 열의 두 다리가 안에서 이어져 있습니다.';
    if(type.startsWith('led-'))description='긴 다리와 짧은 다리를 먼저 구분해 주세요. 방향이 바뀌면 불이 켜지지 않습니다.';
    if(type==='resistor')description=`${c.value}Ω 저항을 준비해 주세요. 양쪽 다리를 부드럽게 구부려 표시한 두 구멍에 꽂습니다. 어느 방향으로 꽂아도 됩니다.`;
    return {id:c.id,kind:'part',number:i+1,title:`${i+1}번 ${partName(c)} ${external?'연결':'장착'}`,description,diagram:diagram(type),details:c.terminals.map((t,j)=>({address:address(t.hole),label:String(j+1),text:`${j+1}. ${terminalName(c,t,j)}를 ${placeName(t.hole)}에 ${external?'점퍼선으로 연결해 주세요':'꽂아 주세요'}.`}))};
  });
  return [...components,...plan.wires.map((w,i)=>({id:w.id,kind:'wire',number:i+1,title:`연결선 ${i+1} 장착`,description:'수-수 점퍼선 한 개를 준비해 주세요. 아래 두 곳을 같은 선으로 연결합니다.',details:[{address:address(w.from),label:'1',text:`1. 선의 한쪽 끝을 ${placeName(w.from)}에 꽂아 주세요.`},{address:address(w.to),label:'2',text:`2. 반대쪽 끝을 ${placeName(w.to)}에 꽂아 주세요.`}]}))];
}
export function guideBoards(plan){return plan.boards||[{index:1}];}
// showUno: draw the Arduino even before any wire reaches it (assembly steps).
// The part number sits in the middle of the body unless a leg is there (a
// potentiometer's middle leg, where the number would hide the signal pin); then
// halfway between the two legs nearest the middle, clear of both.
function numberAt(ps,cx,cy){
  const clear=([x,y])=>ps.every(p=>Math.hypot(p.x-x,p.y-y)>BOARD.holeRadius+1.25);
  const mids=ps.slice(1).map((p,i)=>[(p.x+ps[i].x)/2,(p.y+ps[i].y)/2]).sort((a,b)=>Math.hypot(a[0]-cx,a[1]-cy)-Math.hypot(b[0]-cx,b[1]-cy));
  const [x,y]=[[cx,cy],...mids].find(clear)||[cx,cy];
  return `x="${+x.toFixed(3)}" y="${+y.toFixed(3)}"`;
}
export function renderBoard(plan,boardIndex,{step=null,editing=false,selected=null,paper=false,connections=false,interactive=false,showUno=false}={}){return withBoardProfile(boardProfileId(plan),()=>withUnoGap(plan,BOARD,plan.arduinoSide==='right'?'right':'left',a=>{const {x,y}=hole(String(a).replace(/^B\d+:/,''));return {x,y};},()=>renderBoardScoped(plan,boardIndex,{step,editing,selected,paper,connections,interactive,showUno})));}
function renderBoardScoped(plan,boardIndex,{step=null,editing=false,selected=null,paper=false,connections=false,interactive=false,showUno=false}={}){
  const colors=getDiagramColors(),isGround=w=>wireKind(plan,w)==='ground',colorFor=w=>connectionColor(plan,w);
  const prefix='B'+boardIndex+':',active=new Map((step?.details||[]).map(d=>[d.address,d.label]));let grid='',parts='',marks='',wire='';
  // The five holes of a column half are one conductor; draw them as a strip.
  // Every third strip (columns 1, 4, 7, …) is a shade darker so columns are easy to count.
  for(const [top,bottom] of [['A','E'],['F','J']])for(let col=1;col<=BOARD.columns;col++){const a=hole(top+col),b=hole(bottom+col),r=BOARD.holeRadius*.55+.28;grid+=`<rect class="cp22-strip" data-bus="${esc(a.bus)}" data-col="${col}" data-half="${top==='A'?'top':'bottom'}" x="${a.x-r}" y="${a.y-r}" width="${2*r}" height="${b.y-a.y+2*r}" rx="${r}" fill="${(col-1)%3?'#ecf0f5':'#dce2eb'}"/>`;}
  for(const row of Object.keys(BOARD.rows))for(let col=1;col<=BOARD.columns;col++){const h=row+col,p=hole(h);grid+=`<circle class="cp2-main-hole" cx="${p.x}" cy="${p.y}" r="${BOARD.holeRadius*.55}" fill="${colors.holes}" ${editing?`data-hole="${prefix+h}"`:''}/>`;}
  for(const [i,c] of plan.components.entries()){
    const ts=c.terminals.filter(t=>address(t.hole).startsWith(prefix));if(!ts.length)continue;const ps=ts.map(t=>hole(address(t.hole).split(':')[1]));const x=Math.min(...ps.map(p=>p.x)),y=Math.min(...ps.map(p=>p.y)),w=Math.max(...ps.map(p=>p.x))-x,h=Math.max(...ps.map(p=>p.y))-y;
    const body=partDisplayBox(c);
    const focus=(Array.isArray(selected)?selected.includes(c.id):selected===c.id)||step?.id===c.id,dim=step&&!focus,editable=['input','output'].includes(catalogById[partType(c)]?.role);
    const passive=!editable,color=partBodyColor(c,plan.components);
    parts+=`<g class="${passive?'cp2-passive-part':'cp2-io-part'}" data-cid="${esc(c.id)}" ${(interactive||editing)&&(!editing||editable)?`data-part="${esc(c.id)}" role="button" tabindex="0" aria-label="${i+1}번 ${esc(partName(c))} 위치 선택"`:''} opacity="${dim?'.3':'1'}"><title>${i+1}번 ${esc(partName(c))}</title>${(()=>{const {ext,art}=partArt(c,{type:partType(c),body,points:ps,terminals:ts,color}),paint=`fill="${passive?opaque(color,.16):color}" data-color="${color}" stroke="${focus?'#1d2433':'none'}" stroke-width=".7"`;
      // A part that bulges out is drawn as one body shape (capsule plus bulge);
      // the capsule rect stays, hidden, for the code that reads its box.
      // Outlines are painted under the fill at twice the width, so only their
      // outer half shows; fills are therefore opaque (a supporting part's pale
      // tint as the colour it makes on the white board).
      const solid=passive?opaque(color,.16):color;
      return `<rect x="${body.x1}" y="${body.y1}" width="${body.x2-body.x1}" height="${body.y2-body.y1}" rx="1.4" ${paint}${ext?' visibility="hidden"':''}/>${ext?`<path class="cp22-body-ext" d="${roundRectPath(body.x1,body.y1,body.x2,body.y2,1.4)}${ext}" fill="${solid}" data-color="${color}" stroke="${focus?'#1d2433':'none'}" stroke-width=".7" paint-order="stroke"/>`:''}${art}`;})()}${ps.map((p,j)=>{const leg=legColor(plan,c,ts[j]);return `<circle class="cp22-terminal${leg?' cp22-polar':''}" cx="${p.x}" cy="${p.y}" r="${BOARD.holeRadius+.12}" fill="${leg||'#64748b'}" stroke="#fff" stroke-width=".4"><title>${esc(legTitle(c,ts[j]))}</title></circle>${leg===RED?plusMark(p):''}`;}).join('')}<text class="cp2-part-number" font-family="ui-rounded, SF Pro Rounded, SF Rounded, system-ui, sans-serif" ${numberAt(ps,x+w/2,y+h/2)} dominant-baseline="central" font-size="${passive?'1.9':'2.2'}" font-weight="${passive?'600':'700'}" fill="${passive?'#394557':'white'}" text-anchor="middle" pointer-events="none">${i+1}</text></g>`;
  }
  const usedPins=new Map(),drawn=paper||editing||connections||step?.kind==='wire'?routeWires(plan):[];
  // Crossing wires simply overlap, later on top (cutting gaps into the lower
  // wire would leave stray fragments and show the board through); hovering a
  // group brings its wires to the front instead.
  // On every 5-hole strip that two or more legs or wire ends share, a
  // thin dashed line joins neighbouring connections, showing the electrical
  // node. It sits under the parts so the leg markers stay on top.
  let links='';
  if(drawn.length){
    const buses=new Map(),add=(raw,id,wireId)=>{const a=address(raw);if(!a.startsWith(prefix)||/:R\d+H/.test(a))return;const p=hole(a.split(':')[1]);buses.set(p.bus,[...(buses.get(p.bus)||[]),{...p,id,wireId}]);};
    for(const c of plan.components)for(const t of c.terminals)add(t.hole,c.id,null);
    for(const w of plan.wires)for(const raw of [w.from,w.to])add(raw,w.id,w.id);
    for(const points of buses.values()){
      points.sort((a,b)=>a.y-b.y);
      for(let k=1;k<points.length;k++){const a=points[k-1],b=points[k];if(a.id===b.id)continue;const w=plan.wires.find(x=>x.id===(a.wireId||b.wireId));
        links+=`<line class="cp22-node-link" data-node-members="${esc(a.id)} ${esc(b.id)}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${w?colorFor(w):'#64748b'}" stroke-width=".55" stroke-dasharray=".12 1.25" stroke-linecap="round" opacity="${step&&![a.id,b.id].includes(step.id)?'.22':'1'}" pointer-events="none"/>`;}
    }
  }
  for(const route of drawn){
    const focus=step?.id===route.id,ground=isGround(plan.wires.find(w=>w.id===route.id)),wireColor=colorFor(plan.wires.find(w=>w.id===route.id));
    if(route.points){const path=route.d;
      wire+=`<path data-wire="${esc(route.id)}" d="${path}" fill="none" stroke="${wireColor}" stroke-opacity="${step&&!focus?'.22':'1'}" stroke-width="${focus?'1':'.75'}" stroke-linejoin="round" stroke-linecap="round" pointer-events="none" aria-label="${ground?'GND ':''}점퍼선 ${esc(route.id.slice(1))} 연결 위치"><title>${ground?'GND 연결선':'신호 연결선'}</title></path>`;}
    // The Arduino end is a real header pin on the Uno drawing.
    if(route.unoPin){const w=plan.wires.find(x=>x.id===route.id),label=[w.from,w.to].find(a=>a.startsWith('UNO:')).slice(4);usedPins.set(route.unoPin.key,{label,color:wireColor,title:`아두이노 ${label === '3V3' ? '3.3V' : label}에 연결`,opacity:step&&!focus?'.22':'1'});}
  }
  if(paper||editing||connections)for(const [i,w] of plan.wires.entries())for(const raw of [w.from,w.to]){const a=address(raw);if(!a.startsWith(prefix))continue;const p=hole(a.split(':')[1]);marks+=`<circle class="cp22-wire-end" opacity="${step&&step.id!==w.id?'.22':'1'}" cx="${p.x}" cy="${p.y}" r=".95" fill="${colorFor(w)}" stroke="white" stroke-width=".3" pointer-events="none"/>`;}
  for(const [a,label] of active)if(a.startsWith(prefix)){const p=hole(a.split(':')[1]);marks+=`<circle cx="${p.x}" cy="${p.y}" r="1.25" fill="${step?.kind==='wire'?colorFor(plan.wires.find(w=>w.id===step.id)):'#1d2433'}" stroke="white" stroke-width=".2"/><text x="${p.x}" y="${p.y+.5}" font-size="1.4" font-weight="bold" text-anchor="middle" fill="white">${label}</text>`;}

  const external=showUno||(paper||editing||connections||step?.kind==='wire')&&plan.wires.some(w=>[w.from,w.to].some(a=>a.startsWith('UNO:')));
  // Widen the drawing to hold the Uno beside the breadboard; one unit stays 1 mm.
  const side=plan.arduinoSide==='right'?'right':'left',model=plan.hardware?.board,uno=external?unoBounds(BOARD,side,model):null;
  const ps=external?routeWires(plan).flatMap(r=>r.points||[]):[];
  const left=Math.min(0,uno?.x1??0,...ps.map(p=>p.x))-1,right=Math.max(BOARD.width,uno?.x2??0,...ps.map(p=>p.x))+1;
  const top=Math.min(0,uno?.y1??0,...ps.map(p=>p.y))-(external?1:0),bottom=Math.max(BOARD.height,uno?.y2??0,...ps.map(p=>p.y))+(external?1:0),width=right-(external?left:0),height=bottom-top,x0=external?left:0;
  return `<svg class="cp2-board-drawing" xmlns="http://www.w3.org/2000/svg" width="${external?width:BOARD.width}mm" height="${height}mm" viewBox="${x0} ${top} ${external?width:BOARD.width} ${height}" role="img" aria-label="브레드보드와 아두이노, 부품과 점퍼선 배치">${external?renderUno(BOARD,side,usedPins,model):''}${boardBase()}${grid}${links}${parts}${wire}${marks}</svg>`;
}
export function renderBoardPins(step){
  const used=(step?.details||[]).filter(d=>d.address.startsWith('UNO:'));
  if(!used.length)return '';
  return `<div class="cp2-arduino-sockets"><strong>아두이노에서 이 표시를 찾습니다</strong><div>${used.map(d=>`<span><b>${esc(d.address.slice(4)==='3V3'?'3.3V':d.address.slice(4))}</b><small>연결선 끝 ${d.label}</small></span>`).join('')}</div><p>보드 가장자리 소켓 옆에 적힌 이름과 맞춰 꽂아 주세요.</p></div>`;
}
export function renderPaperGuide(plan){
  return guideBoards(plan).map(b=>`<section class="cp2-print-board">${renderBoard(plan,b.index,{paper:true})}</section>`).join('')+`<div class="cp2-part-legend">${plan.components.map((c,i)=>`<div class="cp2-part-key">${diagram(partType(c))}<span>${i+1}. ${esc(partName(c))}${c.value?' '+esc(c.value)+'Ω':''}</span></div>`).join('')}</div>`;
}
