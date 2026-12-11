import {SIGNAL_ENDPOINT,POWER_ENDPOINT,logicSupply,groundEndpoint} from './board-endpoints.mjs';
// This preference is recorded only from an actual choice-card submission.
// Model-generated inputMode values are never evidence of user consent.
// Asked about the wiring, not the switch: all three use the same four-leg tact
// switch, so beginners should not go looking for a different kind of button.
export const buttonInputQuestion='택트 스위치 저항 방식',buttonInputSubtitle='아두이노 안의 저항을 쓸지, 저항을 따로 꽂을지 고릅니다.';
// The card text for a board. Both UNO boards use the same wording.
export const buttonInputSubtitleFor=board=>buttonInputSubtitle;
// Earlier wordings of the card title, still found in saved projects.
const OLD_QUESTIONS=['택트 스위치 연결 방식 설정','택트 스위치의 입력을 어떤 방식으로 연결할까요?','택트 스위치를 아두이노에 어떤 방법으로 연결할까요? 버튼은 그대로이고 연결 방법만 다릅니다.'];
export const buttonInputOptions=[
 {id:'button-internal-pullup',label:'내부 풀업',recommended:true,description:'추가 부품 없음'},
 {id:'button-external-pulldown',label:'외부 풀다운',description:'스위치마다 10kΩ 저항 1개 추가'},
 {id:'button-external-pullup',label:'외부 풀업',description:'스위치마다 10kΩ 저항 1개 추가'}
];
export const buttonInputOptionsFor=board=>buttonInputOptions;
// A card saved before its wording changed (an open card in a saved project)
// shows the current title, subtitle and option text; the answers stay keyed
// by the card's id, so nothing chosen is lost.
export function refreshButtonChoice(choice,board){
 if(!choice||!(choice.question===buttonInputQuestion||OLD_QUESTIONS.includes(choice.question)||choice.options?.some(o=>o?.id==='button-internal-pullup')))return choice;
 choice.question=buttonInputQuestion;choice.subtitle=buttonInputSubtitleFor(board);
 const fresh=buttonInputOptionsFor(board);
 for(const o of choice.options||[]){const f=fresh.find(x=>x.id===o?.id);if(f){o.label=f.label;o.description=f.description;}}
 return choice;
}
// Chips describe what each physical input does in the user's project.
// Bias resistors and electrical levels belong only in the option description.
export function buttonInputControls(buttons,behavior=''){
 return buttons.map((p,i)=>{
  let action=p.purpose?.trim();
  if(!action){
   const name=(p.name||'').replace(/택트\s*스위치|푸시\s*버튼|버튼|스위치/gi,'').replace(/[()（）\d]/g,'').trim();
   if(/^(왼쪽|오른쪽)\s*이동$/.test(name)&&/점등 위치/.test(behavior))action=`점등 위치를 ${name.startsWith('왼쪽')?'왼쪽':'오른쪽'}으로 이동`;
   else action=name||'역할 확인 필요';
  }
  return {component:`택트 스위치 ${i+1}`,action};
 });
}
export function refreshButtonControls(choices,draft,ids){
 const buttons=draft?.parts?.filter(p=>p.catalogId==='pushbutton'&&(!ids?.length||ids.includes(p.id)));
 for(const q of choices||[])for(const option of q.options||[]){
  if(!['button-internal-pullup','button-external-pulldown','button-external-pullup'].includes(option.id))continue;
  if(buttons?.length)option.controls=buttonInputControls(buttons,draft.behavior);
  else if(option.controls?.some(c=>/이 연결 방식 적용|입력 핀|외부 저항/.test(c.action)))option.controls=buttonInputControls(option.controls.filter(c=>/택트|버튼/.test(c.component)&&!/[0-9]개/.test(c.component)).map(c=>({name:c.component})));
 }
 return choices;
}
const modes={'button-internal-pullup':'internal-pullup','button-external-pulldown':'external-pulldown','button-external-pullup':'external-pullup'};
export function recordButtonSelection(state,selections=[]){
 // Cards saved before the question was reworded still count.
 const answer=selections.find(a=>a.question===buttonInputQuestion||OLD_QUESTIONS.includes(a.question));if(!answer)return;
 state.buttonPreferences||={};
 for(const id of state.buttonQuestionParts||[])state.buttonPreferences[id]=modes[answer.optionId]||(answer.optionId==='other'?'custom':null);
 if(answer.optionId==='other')state.buttonInputCustom=answer.text;
}
// The AI's own questions about how a switch is wired (not what it does: 버튼 동작 방식 stays).
export const BUTTON_WIRING=/배선|풀업|풀다운|pull[- ]?(?:up|down)|(?:버튼|스위치).*(?:연결 방식|연결 방법|저항)/i;
export function requestButtonConfiguration(result,state){
 const buttons=result.circuit?.parts?.filter(p=>p.catalogId==='pushbutton')||[];
 const unresolved=buttons.filter(p=>!state.buttonPreferences?.[p.id]);
 if(!unresolved.length){if(buttons.length&&result.readyForApproval&&!result.choices?.length&&!result.questions?.length)applyButtonConfiguration(result.circuit,state.buttonPreferences);return false;}
 // The wiring is the app's question. When the AI asks it itself (e.g. "버튼 배선 방식" with no
 // options), this card would never come and the question would stand in the chat as text:
 // the AI's own asking of it is dropped and the card below takes its place.
 result.choices=(result.choices||[]).filter(c=>!BUTTON_WIRING.test(String(c?.question||'')+' '+String(c?.subtitle||'')));
 result.questions=(result.questions||[]).filter(q=>!BUTTON_WIRING.test(String(q?.question??q)));
 if(result.choices.length||result.questions.length)return false;
 state.buttonQuestionParts=unresolved.map(p=>p.id);
 result.choices=[{question:buttonInputQuestion,subtitle:buttonInputSubtitleFor(result.circuit.board),options:buttonInputOptionsFor(result.circuit.board).map(o=>({...o,controls:buttonInputControls(unresolved,result.circuit.behavior)}))}];
 result.questions=[buttonInputQuestion];result.readyForApproval=false;return true;
}
// Rebuild only the confirmed bare-button bias topology. Shared or unrelated
// resistors are retained. Pin allocation and all other device nets stay intact.
export function applyButtonConfiguration(draft,preferences){
 for(const button of draft.parts.filter(p=>p.catalogId==='pushbutton')){
  const mode=preferences?.[button.id];if(!mode||mode==='custom')continue;
  const prefix=button.id+':',nets=draft.nets,signal=nets.find(n=>n.endpoints.some(e=>e.startsWith(prefix))&&n.endpoints.some(e=>SIGNAL_ENDPOINT.test(e)));
  if(!signal)throw Error((button.name||button.id)+'의 입력 핀 연결을 확인해 주세요.');
  const pin=signal.endpoints.find(e=>SIGNAL_ENDPOINT.test(e)),vcc=logicSupply(draft.board),gnd=groundEndpoint(draft.board);
  const bias=draft.parts.filter(p=>p.catalogId==='resistor'&&['1','2'].some(t=>{
   const input=nets.find(n=>n.endpoints.includes(p.id+':'+t)),supply=nets.find(n=>n.endpoints.includes(p.id+':'+(t==='1'?'2':'1')));
   return input===signal&&input.endpoints.every(e=>e===pin||e.startsWith(prefix)||e.startsWith(p.id+':'))&&supply?.endpoints.some(e=>POWER_ENDPOINT.test(e));
  }));
  const removed=new Set(bias.map(p=>p.id));draft.parts=draft.parts.filter(p=>!removed.has(p.id));
  draft.nets=nets.map(n=>({...n,endpoints:n.endpoints.filter(e=>!e.startsWith(prefix)&&!removed.has(e.split(':')[0]))}));
  const ensure=(endpoint,label)=>{let n=draft.nets.find(n=>n.endpoints.includes(endpoint));if(!n){let id=label;while(draft.nets.some(n=>n.id===id))id+='x';n={id,endpoints:[endpoint]};draft.nets.push(n);}return n;};
  const input=ensure(pin,button.id+'-input'),ground=ensure(gnd,'gnd');input.endpoints.push(prefix+'A1',prefix+'A2');
  const pulldown=mode==='external-pulldown',other=pulldown?ensure(vcc,'supply'):ground;other.endpoints.push(prefix+'B1',prefix+'B2');
  if(mode!=='internal-pullup'){
   let id=button.id.slice(0,20)+'-bias';while(draft.parts.some(p=>p.id===id))id+='x';
   draft.parts.push({id,catalogId:'resistor',name:'버튼 입력 저항',value:'10000',pinOrder:['1','2']});input.endpoints.push(id+':1');(pulldown?ground:ensure(vcc,'supply')).endpoints.push(id+':2');
  }
  button.inputMode=mode;button.activeLevel=pulldown?'HIGH':'LOW';
  draft.nets=draft.nets.filter(n=>n.endpoints.length>1);
 }
 const buttons=draft.parts.filter(p=>p.catalogId==='pushbutton');
 if(buttons.length&&buttons.every(p=>preferences?.[p.id]&&preferences[p.id]!=='custom')){
  draft.notes=(draft.notes||[]).filter(n=>!/풀업|풀다운|pull[ -]?(?:up|down)/i.test(n));
  for(const p of buttons)draft.notes.push(`${p.name||p.id}: ${p.inputMode==='internal-pullup'?'내부 풀업을 써서 외부 저항 없이 GND에 연결합니다.':p.inputMode==='external-pulldown'?'10kΩ 외부 풀다운 저항을 씁니다.':'10kΩ 외부 풀업 저항을 씁니다.'} 누르면 ${p.activeLevel}로 읽습니다.`);
 }
 return draft;
}
