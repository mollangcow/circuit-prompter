import {inFrontZone,FRONT_PARTS,frontOf} from './part-front.mjs';
import {boardProfileId,boardProfile,withBoardProfile} from './board-profile.mjs';
import {optimizeConnections,passOvers,endsBelowParts} from './connection-placement.mjs';
import {wireCrossings} from './route-check.mjs';
import {partBaseColor} from './part-colors.mjs';
import {tactTerminals,TACT_FOOTPRINT,componentObstacle,componentBox,componentBody} from './footprints.mjs';
import {routeWires} from './wire-routing.mjs';
import {beginnerSteps,renderPaperGuide} from './assembly-guide.mjs';
import {catalogById,diagram} from './catalog.mjs';
import {hole,BOARD,esc,uid} from './circuit.mjs';
import {POWER_ENDPOINT,SIGNAL_ENDPOINT} from './board-endpoints.mjs';
export const BOARD_IDS=['uno-r3','uno-r4-wifi'];
const DISC_PARTS=new Set(['ldr','capacitor','piezo']);
const palette=['#C83CFF','#e5a240','#00CF53','#0083FF','#d96d88','#7b9b4b'];
const unoPin=/^UNO:(D(?:[2-9]|1[0-3])|A[0-5]|5V|3V3|GND)$/;
export function validateCircuit(d){
  if(!d||!BOARD_IDS.includes(d.board))throw Error('사용할 보드 종류를 확인해 주세요.');
  const boardPin=ep=>unoPin.test(ep);
  if(!d.title?.trim()||!d.behavior?.trim())throw Error('만들 동작을 먼저 정해 주세요.');
  if(!Array.isArray(d.parts)||!d.parts.length||d.parts.length>60||!Array.isArray(d.nets)||!d.nets.length)throw Error('부품과 연결 정보가 없습니다. 회로를 다시 준비해 주세요.');
  const ids=new Set(),allowed=new Set(),endpointNet=new Map(),netIds=new Set();
  for(const p of d.parts){const c=catalogById[p.catalogId];if(!c)throw Error('스타터 키트에 없는 부품입니다: '+p.catalogId);
    if(!/^[A-Za-z][\w-]{0,30}$/.test(p.id)||ids.has(p.id)||p.id==='UNO'||c.role==='board')throw Error('부품 이름이 겹치거나 잘못됐습니다. 회로를 다시 준비해 주세요.');ids.add(p.id);
    if(!Array.isArray(p.pinOrder)||p.pinOrder.length!==c.pins.length||new Set(p.pinOrder).size!==c.pins.length||p.pinOrder.some(x=>!c.pins.includes(x)))throw Error(c.name+' 다리 순서를 확인해 주세요.');
    if(p.catalogId==='resistor'&&(!Number.isFinite(+p.value)||+p.value<100||+p.value>10000000))throw Error('저항값을 확인해 주세요.');
    if(['rgb-led','rgb-led-module'].includes(p.catalogId)&&!['anode','cathode'].includes(p.variant))throw Error('RGB 공통 극성을 확인해 주세요.');
    for(const pin of c.pins)if(pin!=='NC')allowed.add(p.id+':'+pin);
  }
  for(const net of d.nets){if(!/^[\w-]{1,40}$/.test(net.id)||netIds.has(net.id))throw Error('연결 이름이 겹치거나 잘못됐습니다. 회로를 다시 준비해 주세요.');netIds.add(net.id);
    if(!Array.isArray(net.endpoints)||net.endpoints.length<2)throw Error('연결마다 다리가 두 개 이상 있어야 합니다.');
    for(const ep of net.endpoints){if(!allowed.has(ep)&&!boardPin(ep))throw Error('미확인 연결 다리: '+ep);if(endpointNet.has(ep))throw Error('한 다리가 여러 연결에 들어가 있습니다: '+ep);endpointNet.set(ep,net.id);}
    const rails=net.endpoints.filter(x=>POWER_ENDPOINT.test(x));if(rails.length>1)throw Error('전원과 GND가 바로 이어져 있습니다(합선). 연결을 확인해 주세요.');
    if(net.endpoints.filter(x=>SIGNAL_ENDPOINT.test(x)).length>1)throw Error('아두이노 신호 핀끼리 바로 이으면 안 됩니다. 연결을 확인해 주세요.');
  }
  const netOf=ep=>endpointNet.get(ep),endpoints=id=>d.nets.find(n=>n.id===id)?.endpoints||[];
  // Account for internally common terminals, e.g. four-leg switches.
  for(const p of d.parts)for(const pair of catalogById[p.catalogId].internal||[]){const ns=pair.map(t=>netOf(p.id+':'+t)).filter(Boolean);if(new Set(ns).size>1)throw Error(p.id+' 부품 안에서 이어진 다리가 서로 다른 연결에 들어가 있습니다.');}
  for(const p of d.parts){
    const cat=catalogById[p.catalogId];if(!cat.pins.some(t=>netOf(p.id+':'+t)))throw Error(p.id+' 부품이 연결되지 않았습니다.');
    const optional=p.catalogId==='lcd1602'?['D0','D1','D2','D3']:p.catalogId==='4n35'?['NC','B']:p.catalogId==='l293d'?cat.pins:[];
    for(const pin of cat.pins){if(optional.includes(pin))continue;const group=cat.internal?.find(g=>g.includes(pin));if(!netOf(p.id+':'+pin)&&!group?.some(t=>netOf(p.id+':'+t)))throw Error(p.id+':'+pin+' 연결을 확인해 주세요.');}
    if(p.catalogId==='rgb-led-module'&&p.currentLimiting!=='onboard')throw Error('RGB 모듈의 색상별 저항 내장 여부를 확인해 주세요.');
    // The I2C LCD's data lines are the board's I2C pins (A4 SDA, A5 SCL on both UNO boards).
    const i2c={SDA:'UNO:A4',SCL:'UNO:A5'};
    if(p.catalogId==='lcd1602-i2c'&&(!endpoints(netOf(p.id+':SDA')).includes(i2c.SDA)||!endpoints(netOf(p.id+':SCL')).includes(i2c.SCL)))throw Error(`I2C LCD의 SDA는 ${i2c.SDA.slice(4)}, SCL은 ${i2c.SCL.slice(4)}에 연결해 주세요.`);
    if(p.catalogId.startsWith('led-')||p.catalogId==='rgb-led')for(const ch of p.catalogId==='rgb-led'?['R','G','B']:['A']){
      const terminals=p.catalogId==='rgb-led'?[ch]:['A','K'];
      const protectedLED=terminals.some(t=>{const es=endpoints(netOf(p.id+':'+t));return es.length===2&&es.some(ep=>d.parts.some(r=>r.catalogId==='resistor'&&+r.value>=220&&ep.startsWith(r.id+':')&&netOf(r.id+':1')!==netOf(r.id+':2')));});
      if(!protectedLED)throw Error(p.id+' LED마다 220Ω 이상의 저항을 함께 연결해야 합니다.');
    }
    if(p.catalogId==='dc-motor'){
      for(const t of cat.pins)if(endpoints(netOf(p.id+':'+t)).some(x=>SIGNAL_ENDPOINT.test(x)))throw Error('모터는 신호 핀에 바로 연결할 수 없습니다. 모터 드라이버를 거쳐 연결해 주세요.');
      if(!cat.pins.some(t=>endpoints(netOf(p.id+':'+t)).some(ep=>d.parts.some(r=>['l293d','irf520'].includes(r.catalogId)&&ep.startsWith(r.id+':')))))throw Error('모터 드라이버 연결을 확인해 주세요.');
    }
  }
  return d;
}
// Saved with each plan. Change it when the automatic placement rules change:
// a plan made under other rules is laid out again while it can still change.
export const PLACEMENT_VERSION='user-rules-v26';
// Parts with a front (a potentiometer's knob) go in facing the viewer, the
// bottom of the drawing: seen from there, left to right is the leg order the
// assembly guide reads from the front (GND, WIPER, VCC with the knob towards you).
const FRONT_ORDER={potentiometer:['GND','WIPER','VCC']};
export const legOrder=p=>{const o=FRONT_ORDER[p.catalogId];return o&&o.length===p.pinOrder.length&&o.every(x=>p.pinOrder.includes(x))?o:p.pinOrder;};
export const isMovablePart=p=>['input','output'].includes(catalogById[p.catalogId||p.type]?.role);
// Bounds include the signal-label space beside the main GND and the full
// three-column resistor extending out from either side of a discrete LED.
export function ledSetColumnBounds(d,part){
  const board=boardProfile(boardProfileId(d)),pitch=board.mainSpan/(board.columns-1);
  const linked=label=>d.nets.some(n=>n.endpoints.length===2&&n.endpoints.includes(part.id+':'+label)&&n.endpoints.some(ep=>d.parts.some(p=>p.catalogId==='resistor'&&ep.startsWith(p.id+':'))));
  const left=linked(legOrder(part)[0])?3:0,right=linked(legOrder(part).at(-1))?3:0;
  return {min:Math.ceil((board.power.x+13-board.mainX)/pitch)+1+left,max:board.columns-3-right};
}
export function packGeneralPlan(d,revision=1,placements={},layoutVariant=0){return withBoardProfile(boardProfileId(d),()=>pack(d,revision,placements,layoutVariant));}
// Where a part's legs go for a placement (shared with the part drawing library).
const addr=(b,h)=>`B${b+1}:${h}`;
// Holes from one leg to the next along a row, for parts whose legs are not
// on the 2.54 mm grid: the kit's 10kΩ potentiometer has its three legs 5 mm
// apart, one empty hole between each.
const LEG_PITCH={potentiometer:2};
export function partFootprint(p,pos){if(pos.terminals){const terminals=structuredClone(pos.terminals);if(terminals.length!==p.pinOrder.length||new Set(terminals.map(t=>t.label)).size!==p.pinOrder.length||terminals.some(t=>!p.pinOrder.includes(t.label)||!/^B1:[A-J]\d+$/.test(t.hole)||+t.hole.slice(4)<1||+t.hole.slice(4)>BOARD.columns))throw Error('회전한 부품이 브레드보드 범위를 벗어납니다. 다른 위치를 골라 주세요.');return {customFootprint:true,mount:p.catalogId.startsWith('led-')||p.catalogId==='piezo'?'axial':catalogById[p.catalogId].mount||'inline',terminals};}const cat=catalogById[p.catalogId],mount=['resistor','diode','piezo'].includes(p.catalogId)||p.catalogId.startsWith('led-')?'axial':cat.mount||'inline',pitch=LEG_PITCH[p.catalogId]||1,width=mount==='tact'?TACT_FOOTPRINT.columns:mount==='dip'?p.pinOrder.length/2:mount==='axial'?(p.catalogId==='diode'?(pos.span||3):3)+1:(p.pinOrder.length-1)*pitch+1;
  if(pos.board!==1||!Number.isInteger(pos.col)||pos.col<1||pos.col+width-1>BOARD.columns||!Object.hasOwn(BOARD.rows,pos.row))throw Error('브레드보드 한 개 안에 들어오는 위치를 골라 주세요.');
  if(mount==='dip'&&pos.row!=='E')throw Error('이 부품은 E줄과 F줄 사이 홈을 가로질러 놓아야 합니다. 좌우로 옮겨 주세요.');
  const terminals=mount==='tact'?tactTerminals(pos.col,pos.row,p.pinOrder).map(t=>({...t,hole:addr(0,t.hole)})):legOrder(p).map((label,j)=>({label,hole:addr(0,mount==='dip'?(j<width?'E'+(pos.col+j):'F'+(pos.col+p.pinOrder.length-1-j)):pos.row+(pos.col+(mount==='axial'?(pos.reverse?1-j:j)*(p.catalogId==='diode'?(pos.span||3):3):j*pitch)))}));
  return {mount,terminals};
}
const KIND_RANK={output:0,input:1},KIND_ORDER=['pushbutton','ldr','potentiometer'];
function canonicalOrder(d){const parts=structuredClone(d.parts);
  const kind=p=>p.catalogId.startsWith('led-')?'led':p.catalogId,kindAt=p=>{const i=KIND_ORDER.indexOf(kind(p));return i<0?KIND_ORDER.length:i;},rank=p=>KIND_RANK[catalogById[p.catalogId]?.role]??2;
  return parts.map((p,i)=>({p,i})).sort((a,b)=>rank(a.p)-rank(b.p)||kindAt(a.p)-kindAt(b.p)||kind(a.p).localeCompare(kind(b.p))||a.p.id.localeCompare(b.p.id,'en',{numeric:true})||a.i-b.i).map(x=>x.p);}
function pack(d,revision,placements,layoutVariant){
  // Part order: the order the AI lists the parts in would otherwise decide ties, so the same
  // circuit could be laid out well, badly or not at all. The parts are taken by kind (outputs,
  // inputs, the rest; the inputs left to right as 택트 스위치, 조도센서, 가변저항, which puts the
  // big ones at the ends; other kinds by name; within a kind by number: LED1, LED2, ...), so the
  // AI's order does not matter.
  validateCircuit(d);const parts=canonicalOrder(d),boards=[{index:1,profileId:BOARD.id,width:BOARD.width,height:BOARD.height}];
  const occupied=new Set(),busEndpoints=new Map(),components=[],busNets=new Map();
  const endpointNet=new Map(d.nets.flatMap(n=>n.endpoints.map(ep=>[ep,n.id])));
  const terminalNet=(p,label)=>endpointNet.get(p.id+':'+label)||catalogById[p.catalogId].internal?.find(g=>g.includes(label))?.map(t=>endpointNet.get(p.id+':'+t)).find(Boolean);
  for(const id of Object.keys(placements))if(!parts.some(p=>p.id===id))throw Error('이 회로에 없는 부품의 위치입니다.');
  const addr=(b,h)=>`B${b+1}:${h}`;
  function occupy(a){if(occupied.has(a))throw Error('이미 다른 다리나 점퍼선이 꽂힌 구멍입니다. 빈 구멍을 골라 주세요.');occupied.add(a);}
  const footprint=partFootprint;

  const placed=[];
  // Parts of the same kind sit next to each other, outputs mostly in the upper half and
  // inputs in the lower half. The non-LED devices are spread across the board in this
  // order: kinds kept together, in the order each kind first appears.
  const isOutput=p=>catalogById[p.catalogId]?.role==='output';
  const ioParts=parts.filter(isMovablePart),leds=ioParts.filter(p=>p.catalogId.startsWith('led-')||['rgb-led','rgb-led-module'].includes(p.catalogId));
  const kinds=[...new Set(ioParts.map(p=>p.catalogId))],others=ioParts.filter(x=>!leds.includes(x)).sort((a,b)=>kinds.indexOf(a.catalogId)-kinds.indexOf(b.catalogId));
  // LED columns: the LEDs spread over the columns that leave room for their own series
  // resistors (ledSetColumnBounds), on whichever side each resistor is. Fixed columns would
  // leave no room for the last resistor at the board's end when the resistors sit on the
  // cathode side, and it would then go one strip off its LED with a jumper between them.
  const ledBase=(p,index)=>{if(!p.catalogId.startsWith('led-'))return leds.length===1?Math.round(BOARD.columns*.63):Math.round(BOARD.columns/3)+index*(BOARD.columns-14)/Math.max(1,leds.length-1);
    const b=ledSetColumnBounds(d,p);if(userRules&&leds.length>1)return b.min-1+index*Math.min(LED_PITCH,(b.max-b.min+1)/(leds.length-1));return leds.length===1?Math.round((b.min+b.max)/2):b.min+index*(b.max-b.min)/(leds.length-1);};
  // Big parts at the ends: the 택트 스위치 and the 가변저항 go to the board's two ends,
  // leaving the middle to the small parts and their wires (first layout only).
  const BIG=new Set(['pushbutton','potentiometer']);
  // Rules taken from a hand-made layout, which had no wire over a part or a wire end and
  // shorter wires than the generated one. First layout only:
  //  1. LEDs in row E by the centre groove, their resistors above them (row C) toward the rails, so the
  //     rails' and pins' wires end short above and the LEDs the camera watches stay clear;
  //  2. LEDs from the left (one column nearer the switch than the resistors' room alone allows), 8 columns
  //     apart (LED, its resistor and a gap), leaving the top right free above the 가변저항 at the right end;
  //     the 조도센서 two columns left of the middle, under the LEDs;
  //  3. the 가변저항 in the bottom row J like the 조도센서: its knob off the board, its wires above it.
  const userRules=!layoutVariant,LED_PITCH=8;
  const edgeCol=(p,group,f)=>{if(!BIG.has(p.catalogId))return null;const i=group.indexOf(p);if(i===0)return 1;if(i===group.length-1){const cols=f.terminals.map(t=>+hole(t.hole.split(':')[1]).bus.split(':')[1]),w=Math.max(...cols)-Math.min(...cols);return BOARD.columns-w;}return null;};
  // The 조도센서 goes in the bottom row J, so its wires go in above it: at row F its disc,
  // drawn above its legs, covered the holes above them, and its wires went in below it,
  // between it and the phone filming from below. At row J its divider resistor and wires go
  // in above it; the disc then covers rows H-I of its two strips. (Row H gives more wires
  // over parts.) generateGeneralPlan still tries row F (d.ldrRow) and keeps it when better.
  // Free holes of a strip for a jumper end, clear of the parts around it. When the
  // roomy rule leaves none, a hole merely off every part's body will do: a 조도센서's
  // disc takes two holes of its strip, and its divider resistor should still share that
  // strip. A hole with no part between it and either end of its column is also good when
  // merely off every body, so the wire goes in beyond the resistor instead of between
  // the resistor and the sensor.
  // fromY: where the wire comes from (a rail's height); without it, the strip's outer end.
  // Only parts in the hole's own half of the board count (the strip's parts).
  const outward=(a,bounds,fromY)=>{const q=hole(a.split(':')[1]),top=q.bus.startsWith('top:'),up=fromY===undefined?top:fromY<q.y,mid=(BOARD.rows.E+BOARD.rows.F)/2;
    return !bounds.some(r=>{const b=r.physical;return q.x>=b.x1&&q.x<=b.x2&&(top?b.y1<mid:b.y2>mid)&&(up?b.y2<q.y:b.y1>q.y);});};
  const socketsInStrip=(key,bounds,used)=>{const [,bank,col]=key.split(':'),holes=[...(bank==='top'?'ABCDE':'FGHIJ')].map(row=>'B1:'+row+col).filter(a=>!used.has(a));
    const clear=rules=>holes.filter(a=>{const point=hole(a.slice(3));return !bounds.some(r=>rules(r).some(([b,g])=>point.x>=b.x1-g&&point.x<=b.x2+g&&point.y>=b.y1-g&&point.y<=b.y2+g));});
    const roomy=clear(r=>r.tight?[[r.physical,.3]]:[[r.physical,.85],[r.box,1.95]]),tight=clear(r=>[[r.physical,.3]]);
    return roomy.length?tight.filter(a=>roomy.includes(a)||outward(a,bounds,-Infinity)||outward(a,bounds,Infinity)):tight;};
  function fits(p,f){const rect=componentObstacle({...p,terminals:f.terminals}),local=new Map();for(const t of f.terminals){if(occupied.has(t.hole))return false;const key='B1:'+hole(t.hole.split(':')[1]).bus,net=terminalNet(p,t.label)||'unconnected:'+p.id+':'+t.label;if((busNets.has(key)&&busNets.get(key)!==net)||(local.has(key)&&local.get(key)!==net))return false;local.set(key,net);}
    // Keep physical/display bounds separate, without an additional spacing rule.
    const overlaps=(a,b)=>a.x1<b.x2&&a.x2>b.x1&&a.y1<b.y2&&a.y2>b.y1;
    // Next to a disc part (조도센서, 콘덴서, 피에조) only the bodies must stay apart:
    // the wide packing box would keep the divider resistor a row off the
    // disc, at the strip's outer end, so the Arduino wires would land between the
    // resistor and the sensor. With the resistor right behind the disc, the outer
    // holes are left for the wires, which then cross no part.
    // (The disc reach already has a little room in it; a 0.1 margin keeps a body one row off it.)
    const body=componentBody({...p,terminals:f.terminals}),near=(a,b,g)=>a.x1<b.x2+g&&a.x2>b.x1-g&&a.y1<b.y2+g&&a.y2>b.y1-g;
    if(placed.some(r=>r.disc||DISC_PARTS.has(p.catalogId)?near(body,r.physical,.1):overlaps(rect,r)))return false;
    // Preserve actual insertion access while packing. A geometrically empty
    // strip is unusable if nearby bodies cover every remaining jumper hole.
    const bounds=[...placed,{physical:componentBody({...p,terminals:f.terminals}),box:componentBox({...p,terminals:f.terminals})}],used=new Set([...occupied,...f.terminals.map(t=>t.hole)]),nets=new Map();
    for(const [key,net] of new Map([...busNets,...local])){if(!nets.has(net))nets.set(net,[]);nets.get(net).push(key);}
    for(const net of d.nets){const strips=nets.get(net.id)||[],uno=net.endpoints.some(ep=>ep.startsWith('UNO:'));if(strips.length+(uno?1:0)<2)continue;
      const counts=strips.map(key=>socketsInStrip(key,bounds,used).length);
      if(counts.some(n=>!n))return false;
      // A net needs two sockets per edge; the Arduino contributes one socket.
      // Supply rails provide their own branch points, so devices need only one.
      if(!net.endpoints.some(ep=>POWER_ENDPOINT.test(ep))&&counts.reduce((a,b)=>a+b,0)<2*(strips.length-1)+(uno?1:0))return false;
    }
    return true;
  }
  // Reserve user-positioned input/output devices first; support parts are always re-packed.
  const explicitLayout=['row','two-rows'].includes(d.layoutPreference)&&leds.length>1;
  const ledTarget=p=>{const index=leds.indexOf(p),count=d.layoutPreference==='two-rows'?Math.ceil(leds.length/2):leds.length,lower=d.layoutPreference==='two-rows'&&index>=count,slot=lower?index-count:index,n=lower?leds.length-count:count;const bounds=p.catalogId.startsWith('led-')?ledSetColumnBounds(d,p):{min:3,max:BOARD.columns-5};let col=n===1?(bounds.min+bounds.max)/2:bounds.min+slot*(bounds.max-bounds.min)/(n-1);
    if(BOARD.power.count>BOARD.power.segmentSize){const left=hole('R1H'+BOARD.power.segmentSize).x-3,right=hole('R1H'+(BOARD.power.segmentSize+1)).x+3,pitch=BOARD.mainSpan/(BOARD.columns-1),x=BOARD.mainX+(Math.round(col)-1)*pitch;
      if(x>left&&x<right){const a=Math.floor((left-BOARD.mainX)/pitch)+1,b=Math.ceil((right-BOARD.mainX)/pitch)+1;col=Math.abs(col-a)<Math.abs(col-b)?a:b;col=Math.max(bounds.min,Math.min(bounds.max,col));}
    }
    return {row:lower?'F':'E',col};};
  // Supporting parts of non-LED devices (sensor dividers, button bias) are
  // packed after that device so they can be anchored next to it.
  const servesOther=p=>!isMovablePart(p)&&d.nets.some(n=>n.endpoints.some(ep=>ep.startsWith(p.id+':'))&&n.id!=='GND'&&!n.endpoints.some(ep=>POWER_ENDPOINT.test(ep))&&n.endpoints.some(ep=>ioParts.some(io=>!leds.includes(io)&&ep.startsWith(io.id+':'))));
  const ordered=[...(layoutVariant>=6?[...parts].reverse():parts)].sort((a,b)=>Number(isMovablePart(b)&&!!placements[b.id])-Number(isMovablePart(a)&&!!placements[a.id])||Number(leds.includes(b))-Number(leds.includes(a))||Number(servesOther(a))-Number(servesOther(b))||Number(b.catalogId==='resistor')-Number(a.catalogId==='resistor')||Number(isMovablePart(b))-Number(isMovablePart(a)));
  for(const p of ordered){
    const i=parts.findIndex(x=>x.id===p.id),cat=catalogById[p.catalogId];let f;
    if(isMovablePart(p)&&placements[p.id]){f=footprint(p,placements[p.id]);if(!fits(p,f))throw Error('다른 부품이나 연결과 겹칩니다. 빈 위치를 골라 주세요.');}
    else{
      const candidates=[];for(const row of ['E','F','D','G','C','H','B','I','A','J'])for(let col=1;col<=BOARD.columns;col++)for(const reverse of ['resistor','diode'].includes(p.catalogId)?[false,true]:[false])for(const span of p.catalogId==='diode'?[3,4,5,6]:[3]){try{if(explicitLayout&&leds.includes(p)&&row!==ledTarget(p).row)continue;const candidate=footprint(p,{board:1,row,col,reverse,span});if(fits(p,candidate))candidates.push(candidate);}catch{}}
      // A supporting part stays with the input/output device it serves: any
      // non-supply net it shares with an already placed device anchors it
      // (LED series resistors, sensor dividers, button bias resistors).
      // Shared supplies must not attract it toward an unrelated device.
      const supplyNet=net=>!net||net.id==='GND'||net.endpoints.some(ep=>POWER_ENDPOINT.test(ep));
      const seriesAnchors=!isMovablePart(p)?p.pinOrder.flatMap(label=>{
        const net=d.nets.find(n=>n.id===terminalNet(p,label));
        if(supplyNet(net))return [];
        return net.endpoints.filter(ep=>!ep.startsWith(p.id+':')&&ioParts.some(io=>ep.startsWith(io.id+':'))&&busEndpoints.has(ep)).map(ep=>({label,point:hole(busEndpoints.get(ep).split(':')[1])}));
      }):[];
      // Prefer the paired LED strip and proximity before shared-bus savings.

      // Sharing a bus is legal only for the same logical net; fits() guards all other cases.
      const score=f=>{const newGroups=new Set();let distance=0;
        for(const t of f.terminals){const net=terminalNet(p,t.label);if(!net)continue;const h=hole(t.hole.split(':')[1]),bus='B1:'+h.bus;
          if(busNets.get(bus)===net)continue;
          const anchors=[...busEndpoints].filter(([ep])=>{const owner=parts.find(p=>ep.startsWith(p.id+':'));return !!owner&&terminalNet(owner,ep.slice(owner.id.length+1))===net;}).map(([,a])=>hole(a.split(':')[1]));
          if(anchors.length){newGroups.add(net+'@'+bus);distance+=Math.min(...anchors.map(a=>Math.abs(a.x-h.x)+Math.abs(a.y-h.y)));}
        }
        let visual=0;
        if(isMovablePart(p)){const ps=f.terminals.map(t=>hole(t.hole.split(':')[1])),isLED=leds.includes(p),group=isLED?leds:others.filter(x=>isOutput(x)===isOutput(p)),index=group.indexOf(p),baseCol=isLED?ledBase(p,index):(group.length===1?Math.round(BOARD.columns*.25):3+index*(BOARD.columns-7)/Math.max(1,group.length-1)+(userRules&&p.catalogId==='ldr'?-2:0)),baseY=isLED||isOutput(p)?(userRules&&isLED?BOARD.rows.E:BOARD.rows.C):(f.mount==='dip'?BOARD.rows.E:['ldr','capacitor'].includes(p.catalogId)?(d.ldrRow==='F'?BOARD.rows.F:BOARD.rows.J):userRules&&p.catalogId==='potentiometer'?BOARD.rows.J:BOARD.rows.H),targetCol=layoutVariant%2?(BOARD.columns+1)-(f.terminals.length===4&&f.mount==='tact'?5:f.mount==='axial'?3:f.terminals.length-1)-baseCol:baseCol,targetY=layoutVariant>=4&&isLED?(index%2?BOARD.rows.H:BOARD.rows.C):layoutVariant%4>=2?(baseY===BOARD.rows.C?BOARD.rows.H:BOARD.rows.C):baseY;const edge=!isLED&&!layoutVariant?edgeCol(p,group,f):null,target=explicitLayout&&isLED?ledTarget(p):null;visual=Math.abs(ps[0].x-hole('A'+Math.max(1,Math.min(BOARD.columns,Math.round(target?.col??edge??targetCol)))).x)+Math.abs(ps[0].y-(target?BOARD.rows[target.row]:targetY))*3;}
        return visual*100000+newGroups.size*10000+distance;
      };
      const pairScore=f=>{
        let separate=0,distance=0;
        for(const {label,point} of seriesAnchors){
          const candidate=hole(f.terminals.find(t=>t.label===label).hole.split(':')[1]);
          separate+=Number(candidate.bus!==point.bus);
          distance+=Math.abs(candidate.x-point.x)+Math.abs(candidate.y-point.y);
        }
        return [separate,distance];
      };
      // This is a preference, not a fit constraint: crowded boards may still
      // overlap in X, and explicit placements never enter this ranking.
      const oppositeOverlap=f=>{
        if(!isMovablePart(p))return 0;
        const bounds=part=>{const r=componentBox(part),mid=(BOARD.rows.E+BOARD.rows.F)/2;
          const ys=part.terminals.map(t=>hole(t.hole.split(':')[1]).y);
          const bank=Math.max(...ys)<mid?'top':Math.min(...ys)>mid?'bottom':null;
          if(part.catalogId?.startsWith('led-')){
            for(const t of part.terminals){const net=d.nets.find(n=>n.id===terminalNet(part,t.label));
              if(net?.endpoints.length===2&&net.endpoints.some(ep=>parts.some(q=>q.catalogId==='resistor'&&ep.startsWith(q.id+':')))){
                const x=hole(t.hole.split(':')[1]).x,dx=3*BOARD.mainSpan/(BOARD.columns-1);
                if(t.label===legOrder(part)[0])r.x1=Math.min(r.x1,x-dx-2);else r.x2=Math.max(r.x2,x+dx+2);
              }
            }
          }
          return {...r,bank};
        };
        const a=bounds({...p,terminals:f.terminals});if(!a.bank)return 0;
        return components.filter(isMovablePart).reduce((sum,other)=>{const b=bounds(other);return sum+(b.bank&&a.bank!==b.bank?Math.max(0,Math.min(a.x2,b.x2)-Math.max(a.x1,b.x1)):0);},0);
      };
      const bankPreference=f=>{
        if(!isMovablePart(p)||f.mount==='dip')return 0;
        const isLED=leds.includes(p),index=leds.indexOf(p),base=isLED||isOutput(p)?'top':'bottom';
        const desired=explicitLayout&&isLED?(ledTarget(p).row<='E'?'top':'bottom'):layoutVariant>=4&&isLED?(index%2?'bottom':'top'):layoutVariant%4>=2?(base==='top'?'bottom':'top'):base;
        const y=hole(f.terminals[0].hole.split(':')[1]).y;
        return Number((y<(BOARD.rows.E+BOARD.rows.F)/2?'top':'bottom')!==desired);
      };
      // A part with a front needs holes behind its legs for the wires (the
      // front stays clear): the top row of a half (A, F) has none.
      const noRoomBehind=f=>Number(FRONT_PARTS.has(p.catalogId)&&f.terminals.every(t=>/^[AF]/.test(t.hole.split(':')[1])));
      // A divider resistor lying across the 조도센서's other strip (its 5V leg) puts the
      // two Arduino wires' ends side by side under and over it, and A1 and 5V are hard
      // to tell apart. A supporting part does not lie across a strip
      // where the device it serves has a leg, when it can go the other way.
      // (The sensor it serves: an input device sharing a net with it other than a supply;
      // LED resistors keep their own placement.)
      const served=new Set(d.nets.filter(n=>n.endpoints.some(ep=>ep.startsWith(p.id+':'))&&!supplyNet(n)).flatMap(n=>n.endpoints.map(ep=>ep.split(':')[0])).filter(id=>id!==p.id&&ioParts.some(io=>io.id===id&&!leds.includes(io))));
      const straddle=f=>{if(isMovablePart(p)||!served.size)return 0;const ps=f.terminals.map(t=>hole(t.hole.split(':')[1]));if(ps.length!==2||ps[0].bus.split(':')[0]!==ps[1].bus.split(':')[0])return 0;
        const bank=ps[0].bus.split(':')[0],cols=ps.map(q=>+q.bus.split(':')[1]),lo=Math.min(...cols),hi=Math.max(...cols);
        return new Set(components.filter(c=>served.has(c.id)).flatMap(c=>c.terminals.map(t=>hole(t.hole.split(':')[1]).bus)).filter(b=>{const [k,c]=b.split(':');return k===bank&&+c>lo&&+c<hi;})).size;};
      // The opposite-half overlap only breaks ties: ranked before the target place, it
      // pushed every input below the LED row out to the board's ends, the 택트 스위치 and
      // 가변저항 stacked in one column. As a tie-break the inputs spread along the lower
      // half under the LEDs.
      const scores=new Map(candidates.map(f=>{const [separate,distance]=pairScore(f);return [f,[noRoomBehind(f),bankPreference(f),separate,straddle(f),distance,score(f),oppositeOverlap(f)]];}));
      candidates.sort((a,b)=>{const x=scores.get(a),y=scores.get(b);for(let k=0;k<x.length;k++)if(x[k]!==y[k])return x[k]-y[k];return 0;});
      f=candidates[0];if(!f)throw Error('브레드보드 한 개에 배치할 공간이 부족합니다. 부품 수를 줄이거나 입출력장치 위치를 조정해 주세요.');
    }
    const {mount,terminals}=f;placed.push({...componentObstacle({...p,terminals}),box:componentBox({...p,terminals}),physical:componentBody({...p,terminals}),disc:DISC_PARTS.has(p.catalogId)});
    for(const t of terminals){occupy(t.hole);busNets.set('B1:'+hole(t.hole.split(':')[1]).bus,terminalNet(p,t.label)||'unconnected:'+p.id+':'+t.label);busEndpoints.set(p.id+':'+t.label,t.hole);}
    const pins={};
    // Follow a series resistor to the controlling pin; stop at supply nets.
    for(const label of cat.pins){const first=d.nets.find(n=>n.endpoints.includes(p.id+':'+label));if(!first)continue;
      const queue=[first],seen=new Set();let found;
      while(queue.length&&!found){const n=queue.shift();if(seen.has(n.id))continue;seen.add(n.id);if(n.endpoints.some(e=>POWER_ENDPOINT.test(e)))continue;
        found=n.endpoints.find(e=>SIGNAL_ENDPOINT.test(e));if(found)break;
        for(const resistor of parts.filter(r=>r.catalogId==='resistor'))for(const terminal of ['1','2'])if(n.endpoints.includes(resistor.id+':'+terminal)){const other=d.nets.find(x=>x.endpoints.includes(resistor.id+':'+(terminal==='1'?'2':'1')));if(other)queue.push(other);}
      }
      if(found)pins[label]=found.slice(4);
    }
    components.push({...p,breadboardProfile:BOARD.id,name:p.name||cat.name,type:p.catalogId,color:palette[i%palette.length],customFootprint:!!f.customFootprint,mount,terminals,pins,diagram:undefined});
  }
  components.sort((a,b)=>d.parts.findIndex(p=>p.id===a.id)-d.parts.findIndex(p=>p.id===b.id));
  const colors=components.map(c=>partBaseColor(c,components));components.forEach((c,i)=>c.color=colors[i]);
  const wires=[];
  const at=a=>hole(String(a).split(':')[1]);
  function freeSockets(a){
    // Internally common switch legs can expose different breadboard strips after rotation.
    // Search the whole equivalent contact, not just the first terminal in the net.
    const equivalent=[...new Set([a,...components.flatMap(c=>c.terminals.map(t=>t.hole)).filter(t=>find(bus(t))===find(bus(a)))])];
    const all=[...new Set(equivalent.flatMap(t=>{const h=hole(t.split(':')[1]),sockets=socketsInStrip('B1:'+h.bus,placed,occupied);return h.bus.startsWith('bottom:')?sockets.reverse():sockets;}))];
    // Nothing plugs in front of a knob or an RGB LED (part-front.mjs) unless the strip has no other hole.
    const clear=all.filter(a=>!inFrontZone(components,a,at,(BOARD.rows.E+BOARD.rows.F)/2));return clear.length?clear:all;
  }
  // A hole with no part between it and where the wire comes from comes first: the wire then crosses no part.
  function socket(a,targetY){const candidates=freeSockets(a);const crossed=x=>Number(!outward(x,placed,targetY));candidates.sort((a,b)=>crossed(a)-crossed(b)||(targetY===undefined?0:Math.abs(hole(a.split(':')[1]).y-targetY)-Math.abs(hole(b.split(':')[1]).y-targetY)));const x=candidates[0];if(!x)throw Error('점퍼선을 꽂을 공간이 부족합니다: '+a);occupy(x);return x;}
  const bus=a=>a.split(':')[0]+':'+hole(a.split(':')[1]).bus;
  // Four-leg switches (and other internally common terminals) already join buses.
  const parents=new Map(),find=k=>{if(!parents.has(k))parents.set(k,k);return parents.get(k)===k?k:find(parents.get(k));};
  for(const c of components)for(const group of catalogById[c.type].internal||[]){const bs=group.map(label=>bus(busEndpoints.get(c.id+':'+label)));for(const b of bs.slice(1))parents.set(find(b),find(bs[0]));}
  // Keep rail plugs out of the straight escape line of Arduino signal leads.
  // A rail plug is a visible obstacle even when wire colors may cross.
  const signalExits=d.nets.filter(n=>n.endpoints.some(ep=>/^UNO:[DA]\d+$/.test(ep))).flatMap(n=>n.endpoints.filter(ep=>!ep.startsWith('UNO:')).map(ep=>busEndpoints.get(ep)).filter(Boolean).map(a=>hole(a.split(':')[1])));
  const railBlocksSignal=a=>{const q=hole(a.split(':')[1]);return Number(signalExits.some(p=>Math.abs(q.x-p.x)<3&&(p.y<BOARD.height/2)===(q.y<BOARD.height/2)));};
  const supplyRails=new Set();
  for(const net of d.nets){const nodes=[];for(const ep of [...net.endpoints].sort((a,b)=>Number(b.startsWith('UNO:'))-Number(a.startsWith('UNO:')))){const a=ep.startsWith('UNO:')?ep:busEndpoints.get(ep);if(!nodes.some(n=>(n.startsWith('UNO:')?n:find(bus(n)))===(a.startsWith('UNO:')?a:find(bus(a)))))nodes.push(a);}
    // The supply is an UNO pin beside the board.
    const supply=nodes.find(a=>/^UNO:(GND|5V|3V3)$/.test(a))||undefined,supplyName=supply&&supply.slice(4);
    // Supplies go Arduino → rail → part (the layout beginners learn first),
    // except a 5V (or 3V3) that feeds a single part, which goes straight from
    // the Arduino pin to that part's strip: no rail for a single use.
    // GND keeps its rail.
    // A switch can also expose only one free hole on a terminal strip, so shared
    // supplies must use a rail rather than that strip as a chain hub. Only when
    // no rail row is left does a single-part supply fall back to a direct wire.
    // Which rails: the half most devices sit in, except that a part with a
    // front takes its supply from behind (above, when it faces the viewer).
    const devices=nodes.filter(a=>!a.startsWith('UNO:')),owner=a=>components.find(c=>c.terminals.some(t=>t.hole===a));
    const votesUp=a=>{const c=owner(a),f=c&&frontOf(c,at);return f&&Math.abs(f.y)>.5?f.y>0:hole(a.split(':')[1]).y<BOARD.height/2;};
    const upper=devices.filter(votesUp).length>=devices.length/2;
    // The measured board's rails read − + / − + from the top (blue line above
    // each pair, red below): GND goes on rows 0/2, supplies on rows 1/3.
    const rows=supplyName==='GND'?(upper?[0,2]:[2,0]):(upper?[1,3]:[3,1]),row=supply?rows.find(r=>!supplyRails.has(r)):undefined;
    if(supply&&nodes.length>2&&row===undefined)throw Error('서로 다른 전원을 나눌 레일 공간이 부족합니다.');
    const direct=!!supply&&supplyName!=='GND'&&devices.length===1;
    if(supply&&nodes.length>1&&row!==undefined&&!direct){
      supplyRails.add(row);
      const available=Array.from({length:BOARD.power.count},(_,i)=>`B1:R${row}H${i+1}`);
      const takeRail=x=>{available.sort((a,b)=>railBlocksSignal(a)-railBlocksSignal(b)||Math.abs(hole(a.split(':')[1]).x-x)-Math.abs(hole(b.split(':')[1]).x-x));const a=available.shift();if(!a)throw Error('전원 레일 연결 공간이 부족합니다.');occupy(a);return a;};
      wires.push({id:'W'+(wires.length+1),from:supply,to:takeRail(BOARD.power.x),net:net.id,label:supplyName});
      for(const device of devices){const to=socket(device,hole(`R${row}H1`).y);wires.push({id:'W'+(wires.length+1),from:takeRail(hole(to.split(':')[1]).x),to,net:net.id,label:supplyName});}
      if(BOARD.power.count>BOARD.power.segmentSize&&wires.some(w=>w.net===net.id&&[w.from,w.to].some(a=>a.startsWith(`B1:R${row}H`)&&Number(a.split('H')[1])>BOARD.power.segmentSize))){
        const takeEnd=segment=>{const candidates=available.filter(a=>Math.floor((Number(a.split('H')[1])-1)/BOARD.power.segmentSize)===segment);candidates.sort((a,b)=>railBlocksSignal(a)-railBlocksSignal(b)||(segment===0?Number(b.split('H')[1])-Number(a.split('H')[1]):Number(a.split('H')[1])-Number(b.split('H')[1])));const a=candidates[0];if(!a)throw Error('나뉜 전원 레일을 이을 구멍이 부족합니다.');available.splice(available.indexOf(a),1);occupy(a);return a;};
        wires.push({id:'W'+(wires.length+1),from:takeEnd(0),to:takeEnd(1),net:net.id,label:supplyName});
      }
      continue;
    }
    // The net's endpoint order is not a physical daisy-chain requirement.
    // Connect roomy strips first, leaving one-socket devices as leaves.
    const capacity=a=>a.startsWith('UNO:')?(occupied.has(a)?0:1):freeSockets(a).length;
    nodes.sort((a,b)=>Number(b.startsWith('UNO:'))-Number(a.startsWith('UNO:'))||capacity(b)-capacity(a));
    const connected=nodes.slice(0,1);
    for(const target of nodes.slice(1)){
      const p=hole(target.split(':')[1]),sources=connected.filter(a=>capacity(a));
      const distance=a=>a.startsWith('UNO:')?0:Math.hypot(hole(a.split(':')[1]).x-p.x,hole(a.split(':')[1]).y-p.y);
      sources.sort((a,b)=>distance(a)-distance(b));const source=sources[0];if(!source)throw Error('점퍼선을 꽂을 공간이 부족합니다: '+target);
      const from=source.startsWith('UNO:')?(occupy(source),source):socket(source),to=socket(target);
      wires.push({id:'W'+(wires.length+1),from,to,net:net.id,label:net.id});connected.push(target);
    }
  }
  return {id:uid('plan'),breadboardProfile:BOARD.id,kind:'starter-kit',placementVersion:PLACEMENT_VERSION,revision,title:d.title,hardware:{board:d.board},intent:{description:d.behavior},components,wires,boards:boards.filter(b=>b&&components.some(c=>c.terminals.some(t=>t.hole.startsWith(`B${b.index}:`)))),nets:structuredClone(d.nets),notes:d.notes||[],createdAt:new Date().toISOString()};
}
export function generateGeneralPlan(d,revision=1,placements={},layoutVariant=0){
  const make=draft=>{const plan=optimizeConnections(packGeneralPlan(draft,revision,placements,layoutVariant));
    if(routeWires(plan).some(w=>!w.points))throw Error('부품을 피해 점퍼선을 연결할 공간이 부족합니다. 입출력장치를 조금 떨어뜨려 놓아 주세요.');return plan;};
  const plan=make(d);
  // A 조도센서's two legs are alike, so it may stand either way round (its A1 and 5V
  // wires are easy to confuse when they cross). The other way is kept when its wires
  // cross fewer times (and run over no more ends or legs).
  if(!(d.parts||[]).some(p=>p.catalogId==='ldr'&&p.pinOrder?.length===2))return plan;
  // Also the 조도센서 at row F: row J puts its wires above it, but on a circuit where that
  // makes a wire run over another's end, row F (wires below it) is kept instead.
  const flip=x=>({...x,parts:x.parts.map(p=>p.catalogId==='ldr'&&p.pinOrder?.length===2?{...p,pinOrder:[...p.pinOrder].reverse()}:p)});
  const tries=[flip(d),{...d,ldrRow:'F'},flip({...d,ldrRow:'F'})];
  const cost=p=>[passOvers(p),endsBelowParts(p),wireCrossings(routeWires(p))];
  let best=plan,bestCost=cost(plan);
  for(const t of tries){let other;try{other=make(t);}catch{continue;}const c=cost(other);if(c.some((v,i)=>v!==bestCost[i])&&c.findIndex((v,i)=>v!==bestCost[i])===c.findIndex((v,i)=>v<bestCost[i])){best=other;bestCost=c;}}
  return best;
}
export function generalInstructions(plan){return beginnerSteps(plan).map(step=>({id:step.id,text:step.title+' — '+step.description+' '+step.details.map(x=>x.text).join(' ')}));}
export function renderGeneralGuide(plan){return renderPaperGuide(plan);}
export function planPlacements(plan){return Object.fromEntries(plan.components.filter(isMovablePart).map(c=>{const [b,h]=c.terminals[0].hole.split(':');return [c.id,{board:+b.slice(1),col:+h.slice(1),row:h[0],...(c.customFootprint?{terminals:structuredClone(c.terminals)}:{})}];}));}
// Parts the AI may pick: kit parts only, never a board.
const KIT_PART_IDS=Object.keys(catalogById).filter(id=>catalogById[id].role!=='board');
export const generalSchema={type:'object',properties:{message:{type:'string'},questions:{type:'array',items:{type:'string'}},readyForApproval:{type:'boolean'},choices:{type:'array',items:{type:'object',properties:{question:{type:'string',description:'Card title: a short Korean noun phrase, not a sentence (e.g. 아두이노 보드 종류; prefer concise Sino-Korean nouns to modifier clauses).'},subtitle:{type:'string',description:'Optional: one short Korean sentence of extra context under the title.'},options:{type:'array',items:{type:'object',properties:{id:{type:'string'},label:{type:'string'},recommended:{type:'boolean'},description:{type:'string'},controls:{type:'array',items:{type:'object',properties:{component:{type:'string'},action:{type:'string'}},required:['component','action']}},catalogId:{type:'string',enum:KIT_PART_IDS}},required:['id','label','description']}}},required:['question','options']}},circuit:{type:'object',properties:{title:{type:'string'},behavior:{type:'string'},layoutPreference:{type:'string',enum:['row','two-rows','auto']},board:{type:'string',enum:BOARD_IDS},parts:{type:'array',items:{type:'object',properties:{id:{type:'string'},catalogId:{type:'string',enum:KIT_PART_IDS},name:{type:'string'},purpose:{type:'string'},value:{type:'string'},variant:{type:'string'},currentLimiting:{type:'string',enum:['onboard','external','unknown']},inputMode:{type:'string',enum:['internal-pullup','external-pullup','external-pulldown']},activeLevel:{type:'string',enum:['LOW','HIGH']},pinOrder:{type:'array',items:{type:'string'}}},required:['id','catalogId','name','pinOrder']}},nets:{type:'array',items:{type:'object',properties:{id:{type:'string'},endpoints:{type:'array',items:{type:'string'}}},required:['id','endpoints']}},notes:{type:'array',items:{type:'string'}}},required:['title','behavior','board','parts','nets','notes']}},required:['message','questions','readyForApproval','choices']};
