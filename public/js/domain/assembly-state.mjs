// Assembly state kept in the project and the pure helpers around it: the
// persisted progress, the step groups of the assembly guide, the device cards'
// graph wording, upload failure reasons and where a diagnosis stands. No DOM:
// the assembly view imports these.
import {assemblySteps as assemblyStages,stagesSignature,stepGroups,shortName} from './assembly-stages.mjs';
import {reviewSignature} from './review-changes.mjs';
import {deviceGroups} from './board-groups.mjs';
import {hole,withBoardProfile,boardProfileId} from './board-profile.mjs';
import {SIGNAL_ENDPOINT} from './board-endpoints.mjs';
import {deviceTests,testSketch,RGB_RUN_BASE,RGB_LEVEL_BASE,rgbLevels,scaleOf,celsiusOf} from './device-test.mjs';
import {diagnosisPassed} from './run-code.mjs';

// ---- Persisted progress (project JSON). Stale progress is replaced, so every
// layout, pin or circuit change restarts assembly without touching reset sites.
const keyOf=plan=>JSON.stringify(reviewSignature(plan))+'#'+stagesSignature(assemblyStages(plan).stages);
export function freshAssembly(plan){
  const {stages}=assemblyStages(plan);
  return {planId:plan.id,key:keyOf(plan),stageIndex:0,open:false,cameraId:'',stages:stages.map(s=>({id:s.id,checks:[],advances:[]})),actual:{components:{},wires:{}},startedAt:Date.now(),completedAt:null};
}
// The drawing's identity: id, revision and where every part and wire is.
// 위치 편집 (moving parts) keeps the id and revision, so drawings cached by
// those alone would stay in the old layout until a tab switch or a reload.
export function layoutKey(plan){
  if(!plan)return '';
  const text=JSON.stringify([(plan.components||[]).map(c=>[c.id,c.terminals]),(plan.wires||[]).map(w=>[w.id,w.from,w.to,w.route||w.path||w.points||''])]);
  let h=5381;for(let i=0;i<text.length;i++)h=((h<<5)+h+text.charCodeAt(i))|0;
  return plan.id+':'+plan.revision+':'+(h>>>0).toString(36);
}
// Parts moved in 위치 편집 and nothing else (same parts, connections, pins):
// the assembly carries on under the new layout — its steps by id with their
// checks, the step it was on, its finish — instead of starting over.
export function keepAssembly(assembly,plan){
  if(!assembly)return null;
  const {stages}=assemblyStages(plan),byId=new Map((assembly.stages||[]).map(st=>[st.id,st]));
  const next={...assembly,planId:plan.id,key:keyOf(plan),stages:stages.map(st=>byId.get(st.id)||{id:st.id,checks:[],advances:[]})};
  next.stageIndex=Math.max(0,Math.min(assembly.stageIndex||0,next.stages.length-1));
  return next;
}
export const assemblyCurrent=s=>!!(s?.plan&&s.assembly&&s.assembly.planId===s.plan.id&&s.assembly.key===keyOf(s.plan));
export function ensureAssembly(s){if(!assemblyCurrent(s)){s.assembly=freshAssembly(s.plan);
  // Carried diagnosis (run-code.mjs carryDiagnosis): the passed results kept for this plan at its approval.
  const c=s.carriedDiagnosis;if(c?.planId===s.plan?.id&&c.revision===s.plan?.revision)s.assembly.deviceTest={...c,results:{...c.results}};delete s.carriedDiagnosis;}
  return s.assembly;}
export const assemblyDone=s=>assemblyCurrent(s)&&!!s.assembly.completedAt;
// Going back to before the assembly. A finished assembly is kept, so the
// scan's part boxes and the diagnosis results stay: only a mark (guidePaused)
// says the circuit shows with 조립 가이드 시작 instead of its steps, and the
// guide starts from step 1 again. An unfinished one is cleared (its progress
// starts over). True when it was kept.
export function leaveGuide(s){
  if(assemblyDone(s)){s.guidePaused=true;s.assembly.stageIndex=0;s.assembly.open=false;s.workspaceView='guide';return true;}
  delete s.assembly;delete s.guidePaused;s.assemblyStarted=false;s.workspaceView='guide';s.review=null;s.test=null;s.regions={};return false;
}
// The mark counts only with the finished assembly it was made for (a new circuit or layout drops it).
export const guidePaused=s=>!!s?.guidePaused&&assemblyDone(s);

// Steps by device: one step per input or output device (the device, its
// supporting parts and its wires, as the board groups them). Wires that only
// feed the power rails (5V and GND to the rails) come first as 공통 연결, so
// every device step finds its power already there. Items keep their order
// from stepGroups inside a step.
export function deviceStepGroups(plan){
  const order=stepGroups(plan).flatMap(g=>g.ids),owner=new Map(),devices=deviceGroups(plan);
  for(const g of devices)for(const id of [...g.parts,...g.wires])if(!owner.has(id))owner.set(id,g.id);
  const groups=new Map();
  for(const id of order){const key=owner.get(id)||'common';if(!groups.has(key))groups.set(key,[]);groups.get(key).push(id);}
  const name=new Map(devices.map(g=>[g.id,g.name]));
  // Top parts first: the device steps go from the top of the board down (then left to right),
  // by where each device's legs are.
  const at=id=>stepPlace(plan,[id]),devicesIn=[...groups].filter(([k])=>k!=='common').sort(([a],[b])=>{const p=at(a),q=at(b);return p.y-q.y||p.x-q.x;});
  const out=kindStepGroups(plan,devicesIn,name);
  // The shared rail feeds (Arduino 5V and GND to the rails, rail bridges)
  // always come first: every device step then finds its power there.
  if(groups.has('common'))out.unshift({id:'device-common',title:'공통 연결',captureHint:'아두이노 포함 촬영',ids:groups.get('common')});
  return out.filter(g=>g.ids.length);
}
// Where a step's parts sit on the board: the mean of their legs' holes (board coordinates), for ordering.
function stepPlace(plan,ids){
  const pts=plan.components.filter(c=>ids.includes(c.id)).flatMap(c=>c.terminals.filter(t=>/^B\d+:[A-J]\d+$/.test(t.hole)).map(t=>withBoardProfile(boardProfileId(plan),()=>hole(t.hole.split(':')[1]))));
  if(!pts.length)return {x:Infinity,y:Infinity};
  return {x:pts.reduce((n,p)=>n+p.x,0)/pts.length,y:pts.reduce((n,p)=>n+p.y,0)/pts.length};
}
// Several devices of one kind: when two or more devices are of one kind (LEDs of
// any colour, 택트 스위치 …), their steps become three, where the first of them
// was: the devices (LED 4개), then their supporting parts (저항 4개), then their
// jumper wires (점퍼선 8개). A kind with one device keeps its own step.
export function kindStepGroups(plan,deviceIds,name=new Map()){
  const byId=new Map(plan.components.map(c=>[c.id,c])),kindOf=k=>byId.get(k)?shortName(byId.get(k)):k;
  const count=new Map();for(const [k] of deviceIds)count.set(kindOf(k),(count.get(kindOf(k))||0)+1);
  const out=[],done=new Set();
  const label=(ids,fallback)=>{const names=[...new Set(ids.map(id=>shortName(byId.get(id))))];return names.length===1?names[0]:fallback;};
  for(const [k,ids] of deviceIds){
    const kind=kindOf(k);
    if(count.get(kind)<2){out.push({id:'device-'+k,title:`${name.get(k)||kind} 연결`,captureHint:'브레드보드 전체 촬영',ids});continue;}
    if(done.has(kind))continue;done.add(kind);
    const all=deviceIds.filter(([d])=>kindOf(d)===kind),members=new Set(all.map(([d])=>d));
    const ids3=[[],[],[]];
    for(const [,list] of all)for(const id of list)ids3[members.has(id)?0:byId.has(id)?1:2].push(id);
    const [parts,support,wires]=ids3,slug=all[0][0];
    const partStep=parts.length?{id:'kind-'+slug+'-parts',title:`${kind} ${parts.length}개 장착`,captureHint:'브레드보드 전체 촬영',ids:parts,devices:[...members]}:null;
    const supportStep=support.length?{id:'kind-'+slug+'-support',title:`${label(support,'보조 부품')} ${support.length}개 장착`,captureHint:'브레드보드 전체 촬영',ids:support,devices:[...members]}:null;
    // The higher of the two goes in first (top parts first: resistors in row C before LEDs in row E); wires last.
    const pair=[partStep,supportStep].filter(Boolean);if(pair.length===2&&stepPlace(plan,support).y<stepPlace(plan,parts).y)pair.reverse();
    out.push(...pair);
    if(wires.length)out.push({id:'kind-'+slug+'-wires',title:`${kind} 점퍼선 ${wires.length}개 연결`,captureHint:'브레드보드 전체 촬영',ids:wires,devices:[...members]});
  }
  return out;
}
// The middle of a device card: inputs and outputs share one
// graph. The line is the last 6 s with the newest value at the right end.
// Right of it one column holds the labels of the graph's ends (0 and 1023,
// 눌림 and 안눌림, 0 and 255) and the value chip, which has a fixed width and
// moves up and down with the line's end (one tween drives both). Outputs
// are drawn from what the test sketch reports it is writing to them.
const ON_OFF={labels:['켜짐','꺼짐'],step:true,norm:v=>v?1:0,text:v=>v?'켜짐':'꺼짐'},RGB_NAMES=['빨강','초록','파랑'],RGB_LANE_COLORS=['#e53935','#43a047','#1e88e5'];
export function graphSpec(dt,plan){
  const full=scaleOf(plan),pressed=v=>(v===0)===!!dt.pullup;
  if(dt.kind==='switch')return {labels:['눌림','안눌림'],step:true,norm:v=>pressed(v)?1:0,text:v=>pressed(v)?'눌림':'안눌림'};
  if(dt.kind==='temperature')return {labels:['50℃','0℃'],norm:v=>celsiusOf(plan,v)/50,text:v=>`${Math.round(celsiusOf(plan,v)*10)/10}℃`};
  if(dt.kind==='turn'||dt.kind==='light')return {labels:[String(full),'0'],norm:v=>v/full,text:String};
  if(dt.kind==='led')return dt.pwm?{labels:['255','0'],norm:v=>v/255,text:String}:ON_OFF;
  // While the circuit's own program runs the value is RGB_RUN_BASE + the channels that are on (1, 2, 4): their names, 꺼짐 with none.
  // In the diagnosis it is 0 (off) or the colour lit (1 red, 2 green, 3 blue).
  // One line cannot show two colours on at once, and the chip's words would not fit, so the
  // card draws one lane per colour (lanes, laneOn), each lane's label lit in its colour while
  // that colour is on; text stays for the camera box's value.
  // RGB brightness: each lane's line stands at that colour's brightness (0 to 255), and
  // its label carries the number while the colour is on (device-test.mjs rgbLevels).
  if(dt.kind==='rgb'){const lv=rgbLevels,on=v=>RGB_NAMES.filter((_,k)=>lv(v)[k]>0);return {lanes:RGB_NAMES.map((name,k)=>({name,color:RGB_LANE_COLORS[k]})),laneOn:(v,k)=>lv(v)[k]>0,laneLevel:(v,k)=>lv(v)[k]/255,laneText:(v,k)=>lv(v)[k]>0?`${RGB_NAMES[k]} ${lv(v)[k]}`:RGB_NAMES[k],labels:[...RGB_NAMES].reverse().concat('꺼짐'),step:true,norm:v=>Math.max(0,...RGB_NAMES.map((_,k)=>lv(v)[k]>0?k+1:0))/3,text:v=>v>=RGB_LEVEL_BASE?RGB_NAMES.map((n,k)=>lv(v)[k]>0?`${n} ${lv(v)[k]}`:'').filter(Boolean).join(', ')||'꺼짐':v>=RGB_RUN_BASE?on(v).join(', ')||'꺼짐':v?RGB_NAMES[v-1]||'':'꺼짐'};}
  if(dt.kind==='tone')return ON_OFF;
  if(dt.kind==='servo')return {labels:['180°','0°'],step:true,norm:v=>v/180,text:v=>v+'°'};
  return null;
}
// Why an upload of the test sketch failed: from the server's failure code
// when it sends one, else from arduino-cli's or the server's own text. A board
// that stops answering after another program (Arduino IDE) held its port needs
// the USB cable out and in again; that case gets the 해결 방법 steps.
export function uploadFailure(e){
  const raw=String(e?.message||e||''),t=raw.toLowerCase();
  const stuck={reason:'no-response',note:'보드 응답 없음, USB 재연결 필요',help:'steps'},late={reason:'timeout',note:'업로드 시간 초과, USB 재연결 필요',help:'steps'};
  const missing={reason:'port-missing',note:'포트 미인식, 새로고침 필요'},locked={reason:'port-locked',note:'포트 사용 중, 잠시 후 재시도 필요'};
  const core={reason:'core-missing',note:'보드 패키지 미설치, 설치 필요'},compile={reason:'compile',note:'진단 코드 컴파일 오류',help:'ai'};
  if(e?.name==='AbortError')return late;
  // The server's code (api.mjs copies it onto the error). The server files both its own port
  // lock ("다른 작업 중") and arduino-cli's "no device found / resource busy …" under port_busy,
  // and "not in sync / timed out" under no_response, so each maps to the reason its text gives.
  // Codes with no reason of their own (cli_missing, board_unsupported) fall through to the text.
  const code=typeof e?.code==='string'?e.code:'';
  if(code==='port_busy')return /다른 작업 중/.test(raw)?locked:stuck;
  const byCode={port_missing:missing,no_response:late,timeout:late,core_missing:core,compile_error:compile}[code];
  if(byCode)return byCode;
  if(/no device found|장치를 찾을 수 없|resource busy|can.t open device|could not open port|ser_open|access is denied|permission denied/.test(t))return stuck;
  if(/현재 연결되어 있지 않습니다/.test(raw))return missing;
  if(/다른 작업 중/.test(raw))return locked;
  if(/not in sync|programmer is not responding|timed? ?out|시간 초과/.test(t))return late;
  if(/platform not installed|unknown fqbn|invalid fqbn|플랫폼/.test(t))return core;
  if(/error:|compilation|컴파일/.test(t))return compile;
  return {reason:'unknown',note:'진단 코드 업로드 실패',help:'ai'};
}
// The board pins a device works through (D2, A0): the signal ends of the
// nets of its group (an LED through its resistor).
export function devicePins(plan,id){
  const g=deviceGroups(plan).find(x=>x.id===id),ids=new Set(g?.parts||[id]);
  const out=new Set();for(const n of plan.nets||[])if(n.endpoints.some(e=>ids.has(String(e).split(':')[0])))for(const e of n.endpoints)if(SIGNAL_ENDPOINT.test(e)){const p=String(e).split(':')[1];out.add(p);}
  return [...out];
}
// The run scene of the x-ray tutorial: two readings a device might show while the
// circuit's own program runs, worded as its card's graph words them (graphSpec): a switch
// 안눌림 then 눌림, a knob or light sensor half then most of its scale, an LED
// 꺼짐 then 켜짐. None for a device without a reading.
export function simValues(dt,plan){
  const g=dt?.kind&&graphSpec(dt,plan);if(!g)return [];
  const full=scaleOf(plan),k=dt.kind;
  const raw=k==='switch'?(dt.pullup?[1,0]:[0,1])
    :k==='temperature'?[22,25].map(c=>{let best=0;for(let v=0;v<=full;v++)if(Math.abs(celsiusOf(plan,v)-c)<Math.abs(celsiusOf(plan,best)-c))best=v;return best;})
    :k==='turn'||k==='light'?[Math.round(full*.5),Math.round(full*.72)]
    :k==='led'&&dt.pwm?[64,200]:k==='rgb'?[RGB_LEVEL_BASE+255,RGB_LEVEL_BASE+128*256]:k==='servo'?[45,135]:[0,1];
  return raw.map(v=>String(g.text(v)));
}
// A short fingerprint of a sketch's text, to tell whether the board still holds it.
export const codeStamp=text=>{let h=5381;for(let i=0;i<text.length;i++)h=((h<<5)+h+text.charCodeAt(i))>>>0;return h.toString(36)+'.'+text.length.toString(36);};
// The run id of the diagnosis sketch the board still holds (written down at its upload), or ''.
export function boardRun(record,plan,port){const b=record?.board;if(!b?.runId||!port||b.port!==port)return '';return codeStamp(testSketch(plan,b.runId).code)===b.stamp?b.runId:'';}
// Where the diagnosis of a circuit stands, for the button: 'reset' | 'restart' | 'resume' | 'run' ('stop' while it runs is the view's).
export function testStanding(s){if(diagnosisPassed(s))return 'reset';const r=s?.assembly?.deviceTest,plan=s?.plan;
  if(!plan||!r||r.planId!==plan.id||r.revision!==plan.revision)return 'run';
  const tests=deviceTests(plan).filter(t=>t.kind),outputs=tests.filter(t=>t.role==='output');
  if(outputs.length&&outputs.every(t=>r.results?.[t.id]==='pass')&&tests.some(t=>t.role==='input'&&r.results?.[t.id]!=='pass'))return 'restart';
  return Object.values(r.results||{}).includes('pass')?'resume':'run';}
// Compact text for a hole or pin: hole names and leg marks only, e.g.
// "UNO 5V", "상단 + 레일 12", "E14".
const RAILS=['상단 − 레일','상단 + 레일','하단 − 레일','하단 + 레일'];
export function shortPlace(address){
  const a=String(address);if(a.startsWith('UNO:'))return 'UNO '+(a.slice(4)==='3V3'?'3.3V':a.slice(4));
  const h=a.replace(/^B\d+:/,''),rail=/^R([0-3])H(\d+)$/.exec(h);return rail?`${RAILS[+rail[1]]} ${rail[2]}`:h;
}
