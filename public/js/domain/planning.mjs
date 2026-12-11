import {refreshButtonControls,requestButtonConfiguration} from './button-configuration.mjs';
import {requestLayoutPreference} from './layout-preference.mjs';
import {requestRgbPinOrder} from './rgb-module-pins.mjs';
import {requestLedColors} from './led-colors.mjs';
import {validateCircuit,generateGeneralPlan} from './general-plan.mjs';
import {normalizeQuestionChoices,openQuestions,isBehaviorQuestion,IDEA_QUESTION} from './choices.mjs';
import {missingNamedParts,namedPartsFeedback} from './named-parts.mjs';

export function validateDetailResult(result){
  if(!result||typeof result!=='object'||(!normalizeQuestionChoices(result.choices,result.questions).length&&!openQuestions(result.choices,result.questions).length&&!(result.readyForApproval===true&&result.circuit))){
    throw Error('응답에 선택지나 회로 정보가 없습니다. 다시 요청해 주세요.');
  }
  return result;
}

// A partial draft may be waiting for an app-owned question. Add those
// questions before deciding that the model returned no usable next step.
export function prepareDetailResult(state,result,{ledColorsNamed={}}={}){
  if(result&&typeof result==='object'){
    if(requestButtonConfiguration(result,state)){
      state.circuitDraft=result.circuit;delete result.circuit;
    }
    // RGB module pin order (rgb-module-pins.mjs): asked by the app, like the button wiring.
    if(requestRgbPinOrder(result,state)){
      state.circuitDraft=result.circuit;delete result.circuit;
    }
    // LED colours (led-colors.mjs): the app asks for colours the user has not chosen, before the layout.
    if(requestLedColors(result,state,ledColorsNamed)){
      state.circuitDraft=result.circuit;delete result.circuit;
    }
    if(requestLayoutPreference(result,state.layoutPreference)){
      state.circuitDraft=result.circuit;delete result.circuit;
    }
  }
  return validateDetailResult(result);
}

// named (named-parts.mjs): the parts the user named; a circuit that leaves any
// out is sent back once with them listed (a second answer is taken as it is).
// Behaviour options: three different ideas, so the user can compare them. A
// question with fewer is sent back once; with more, only the first three are used.
export const BEHAVIOR_OPTION_COUNT=3;
const behaviorIndexes=result=>normalizeQuestionChoices(result?.choices,result?.questions).flatMap((q,i)=>q.question!==IDEA_QUESTION&&isBehaviorQuestion(q.question,q.options)?[i]:[]);
const realOptions=choice=>(Array.isArray(choice?.options)?choice.options:[]).filter(o=>!['unsure','other'].includes(typeof o==='string'?o:o?.id));
export function shortBehaviorQuestions(result){
  return behaviorIndexes(result).filter(i=>realOptions(result.choices?.[i]).length<BEHAVIOR_OPTION_COUNT).map(i=>result.choices[i].question);
}
export function trimBehaviorOptions(result){
  for(const i of behaviorIndexes(result)){const c=result.choices?.[i];if(!c)continue;
    const keep=realOptions(c).slice(0,BEHAVIOR_OPTION_COUNT);c.options=c.options.filter(o=>keep.includes(o)||['unsure'].includes(typeof o==='string'?o:o?.id));}
  return result;
}
export const behaviorCountFeedback=questions=>`The behaviour question ${JSON.stringify(questions)} has fewer than ${BEHAVIOR_OPTION_COUNT} options. Return it again with exactly ${BEHAVIOR_OPTION_COUNT} options, each a clearly different idea (the inputs play different roles or the outputs react in a different way, not the same idea with another order, speed or count), keeping everything else the same.`;
export async function resolveDetailResult(generate,state,{signal,onRepair=()=>{},named={},ledColorsNamed={}}={}){
  let feedback='';
  for(let attempt=0;attempt<2;attempt++){
    signal?.throwIfAborted();
    const result=await generate(feedback);
    signal?.throwIfAborted();
    const missing=!attempt&&result?.circuit?missingNamedParts(named,result.circuit):[];
    if(missing.length){onRepair({missing});feedback=namedPartsFeedback(missing);continue;}
    const short=!attempt?shortBehaviorQuestions(result):[];
    if(short.length){onRepair({behaviorOptions:short});feedback=behaviorCountFeedback(short);continue;}
    if(result&&typeof result==='object')trimBehaviorOptions(result);
    try{return prepareDetailResult(state,result,{ledColorsNamed});}
    catch(error){
      if(attempt||error.message!=='응답에 선택지나 회로 정보가 없습니다. 다시 요청해 주세요.')throw error;
      onRepair();
      feedback='The previous response has no actionable next step: '+JSON.stringify(result).slice(0,12000)+
        '\nRepair this response using the SAME confirmed user requirements. Return actual choices with question and options for remaining decisions. Do not return only a message or empty choices with readyForApproval=false. If only the app-owned button wiring question remains, include a provisional circuit draft with stable pushbutton IDs and purposes so the app can create it; keep readyForApproval=false. If no decisions remain, return readyForApproval=true with the complete circuit. Never invent user answers or repeat already answered questions.';
    }
  }
}

export function canPrepareCircuit(result){
  // A question asked in the chat (no options) is still unanswered.
  return Boolean(result.circuit&&result.readyForApproval===true&&!normalizeQuestionChoices(result.choices,result.questions).length&&!openQuestions(result.choices,result.questions).length);
}
// A renderer/worker failure does not mean the user's circuit requirements are
// incomplete. Only electrical validation belongs in the model's repair context.
export function draftValidationFeedback(s){
  const internal=String(s?.draftFailureCode||'').startsWith('LAYOUT_')||/점퍼 삽입 공간|배선.*공간|배치.*간섭 없는 배선/.test(s?.draftError||'');
  return internal?'':s?.draftError||'';
}

export function emptyProjectState(){
  return {version:2,intent:null,plan:null,review:null,test:null,events:[],regions:{},intentUploaded:false,hardwareDraft:{},pendingIntent:null,proposal:null,request:null};
}
// Every project starts with a new circuit design ('new').
export function projectMode(project){
  if(!project)return null;
  return 'new';
}
export function initializeProject(project,mode){
  if(mode!=='new')throw Error('시작 방법을 선택해 주세요.');
  project.circuitEntry=mode;
  project.cp2=emptyProjectState();
  return project;
}
export function chatOnlyProject(project){
  return projectMode(project)==='new'&&!project.cp2?.assemblyStarted&&!project.cp2?.review&&!project.cp2?.intentUploaded;
}
export function projectState(project){
  if(!project)return null;
  if(!project.cp2)project.cp2=emptyProjectState();
  const s=project.cp2;
  // Retired revision UI flags must never lock an existing circuit.
  delete s.editingConfiguration;
  delete s.revisionConversation;
  if(s.version!==2){
    // Keep approved work, but discard the old unrequested sample defaults.
    if(!s.plan){s.intent=null;s.pendingIntent=null;s.hardwareDraft={};s.proposal=null;s.request=null;}
    s.version=2;
  }
  // Solver failures are not requests to redesign the user's circuit.
  if(s.draftRecovery||s.choices?.some(q=>q.options?.some(o=>['revise-layout-request','review-layout-request'].includes(o.id)))){s.choices=[];s.choiceAnswers={};s.draftRecovery=false;}
  if(s.choices?.length||s.proposal?.questions?.length){s.choices=refreshButtonControls(normalizeQuestionChoices(s.choices,s.proposal?.questions),s.circuitDraft||s.pendingCircuit||s.approvedCircuit,s.buttonQuestionParts);s.choiceAnswers||={};}
  return s;
}
export function acceptDraft(s,result,request,preparation){
  s.request=request;s.choicesDismissed=false;s.reviewEditing=false;s.reviewingApproved=false;
  s.choices=refreshButtonControls(normalizeQuestionChoices(result.choices,result.questions),result.circuit||s.circuitDraft,s.buttonQuestionParts);s.choiceAnswers={};s.choiceIndex=0;s.choicesCollapsed=false;
  if(result.circuit||Object.hasOwn(result,'choices')){
    s.proposal=null;s.pendingCircuit=null;s.pendingIntent=null;s.hardwareDraft={};s.draftError=null;s.draftFailureCode=null;s.preparedCircuitPlan=null;s.preparedCircuitKey=null;s.preparedWireEdits=null;s.draftRecovery=false;
    if(result.circuit){
      s.circuitDraft=result.circuit;
      try{if(canPrepareCircuit(result)){validateCircuit(result.circuit);if(preparation?.error)throw preparation.error;const plan=preparation?.plan||generateGeneralPlan(result.circuit);s.pendingCircuit=result.circuit;s.preparedCircuitPlan=plan;s.preparedCircuitKey=JSON.stringify(result.circuit);s.preparedWireEdits=preparation?.wireEdits||null;}}
      catch(e){s.draftError=e.message;s.draftFailureCode=e.code||'DRAFT_INVALID';}
    }
    s.proposal={title:result.circuit?.title||'',kind:'starter-kit',ready:result.readyForApproval===true,supported:true,questions:[...new Set([...(result.questions||[]),...openQuestions(result.choices,result.questions)])],components:result.circuit?.parts?.map(p=>p.name)||[]};
    return;
  }
  // A response with neither a circuit nor choices (not the schema's shape) is
  // kept as a proposal that cannot be reviewed.
  s.proposal={title:typeof result.title==='string'?result.title:'',components:Array.isArray(result.components)?result.components.filter(x=>typeof x==='string'):[],kind:result.circuitKind,ready:result.readyForApproval===true,supported:result.supported===true,questions:result.questions||[]};
  s.hardwareDraft={};
  s.pendingIntent=null;
}
export function canReviewProposal(s){
  if(s?.proposal?.kind==='starter-kit')return Boolean(s.request&&s.proposal.ready&&!s.choices?.length&&!s.proposal.questions.length&&s.pendingCircuit&&!s.draftError);
  return false;
}

export function needsLayoutRecovery(s,version){return Boolean(s?.draftError&&s.circuitDraft&&!s.choices?.length&&!s.pendingCircuit&&s.layoutAttemptVersion!==version);}

// A behaviour-only request: once the circuit is being built, a request that
// changes only what it does keeps the circuit on the board. The AI's circuit
// counts as the same when its parts (ids, kinds, values, variants, input modes,
// pin order) and its connections, Arduino pins included, are the approved ones.
// A moved pin is a wiring change (e.g. LED brightness needs PWM pins, so the
// yellow and green LEDs move from D4/D5 to D5/D6) and goes through the circuit review.
const partShape=p=>JSON.stringify([p.id,p.catalogId,String(p.value??''),p.variant||'',p.inputMode||'',p.currentLimiting||'',p.pinOrder||[]]);
const netShape=n=>JSON.stringify((n.endpoints||[]).slice().sort());
const sortedShapes=(list,shape)=>JSON.stringify((list||[]).map(shape).sort());
export function behaviorOnlyChange(approved,circuit){
  if(!approved||!circuit||approved.board!==circuit.board)return false;
  return sortedShapes(approved.parts,partShape)===sortedShapes(circuit.parts,partShape)&&sortedShapes(approved.nets,netShape)===sortedShapes(circuit.nets,netShape);
}
// The approved circuit and plan with the new behaviour, title and part purposes
// and names; parts, nets, pins, holes and wires stay. The plan keeps its id and
// revision, so the assembly and its diagnosis (동작 진단) still belong to it; the code is made
// again because its behaviour changed (codeSignature).
export function applyBehaviorChange(s,circuit){
  const byId=new Map(circuit.parts.map(p=>[p.id,p]));
  const words=p=>{const n=byId.get(p.id);return n?{...p,...(n.purpose?{purpose:n.purpose}:{}),...(n.name?{name:n.name}:{})}:p;};
  s.approvedCircuit={...s.approvedCircuit,title:circuit.title||s.approvedCircuit.title,behavior:circuit.behavior,parts:s.approvedCircuit.parts.map(words),...(circuit.notes?{notes:circuit.notes}:{})};
  s.circuitDraft=structuredClone(s.approvedCircuit);
  s.plan={...s.plan,title:s.approvedCircuit.title,intent:{...(s.plan.intent||{}),description:circuit.behavior},components:s.plan.components.map(words)};
  s.intent=s.plan.intent;s.intentUploaded=false;
  s.pendingCircuit=null;s.preparedCircuitPlan=null;s.preparedCircuitKey=null;s.pendingIntent=null;s.proposal=null;
  s.choices=[];s.choiceAnswers={};s.choiceIndex=0;s.draftError=null;s.draftFailureCode=null;s.reviewEditing=false;s.reviewingApproved=false;
}

// A pin-only change: the same parts and connections, but some signals on other
// Arduino pins (e.g. a brightness change that needs PWM pins). The parts stay where
// the user put them; only the jumper wires to the moved pins change. Returns the
// moves [{part, terminal, from, to}] or null when it is not such a change.
const BOARD_PIN=/^UNO:[DA]\d+$/;
const netWithoutPin=n=>JSON.stringify((n.endpoints||[]).map(e=>BOARD_PIN.test(e)?'BOARD':e).sort());
export function pinMoves(approved,circuit){
  if(!approved||!circuit||approved.board!==circuit.board)return null;
  if(sortedShapes(approved.parts,partShape)!==sortedShapes(circuit.parts,partShape))return null;
  if(sortedShapes(approved.nets,netWithoutPin)!==sortedShapes(circuit.nets,netWithoutPin))return null;
  const pinOf=nets=>{const m=new Map();for(const n of nets||[]){const pin=(n.endpoints||[]).find(e=>BOARD_PIN.test(e));if(!pin)continue;for(const e of n.endpoints)if(!BOARD_PIN.test(e)&&!e.startsWith('UNO:'))m.set(e,pin);}return m;};
  const before=pinOf(approved.nets),after=pinOf(circuit.nets),moves=[],seen=new Set();
  for(const [end,pin] of after){const old=before.get(end);if(!old||old===pin)continue;const key=old+'>'+pin;if(seen.has(key))continue;seen.add(key);
    const [part,terminal]=end.split(':');moves.push({part,terminal,from:old.split(':')[1],to:pin.split(':')[1]});}
  // Prefer the device itself over a resistor on the same line.
  const kind=new Map(circuit.parts.map(p=>[p.id,p.catalogId]));
  const byPin=new Map();for(const m of moves){const k=m.from+'>'+m.to,cur=byPin.get(k);if(!cur||(/resistor/.test(kind.get(cur.part)||'')&&!/resistor/.test(kind.get(m.part)||'')))byPin.set(k,m);}
  const out=[...byPin.values()];
  return out.length?out:null;
}
