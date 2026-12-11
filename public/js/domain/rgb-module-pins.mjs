// RGB module pin order: modules print their four pins in different orders, and
// the AI does not ask, so the drawing would put R, G, B and − wherever it liked.
// The app asks, like 택트 스위치 저항 방식: once the circuit
// has an RGB LED module whose order is not confirmed and nothing else is left
// to ask, one card with the common orders (the app adds 기타). The answer is
// kept per module and written into the circuit's pinOrder (− is COM, a common
// cathode module) before it is approved.
export const rgbPinQuestion='RGB 모듈 핀 배열',rgbPinSubtitle='핀이 아래로 오게 두고 기판에 적힌 글자를 왼쪽부터 읽어 주세요.';
const ORDERS=[['R','G','B','COM'],['B','G','R','COM'],['COM','R','G','B'],['COM','B','G','R']];
const shown=order=>order.map(x=>x==='COM'?'−':x).join(', ');
export const rgbPinOptions=()=>ORDERS.map(order=>({id:'rgb-pins-'+order.join('-').toLowerCase(),label:shown(order)}));
const orderOf=id=>ORDERS.find(order=>'rgb-pins-'+order.join('-').toLowerCase()===id)||null;
const modules=draft=>(draft?.parts||[]).filter(p=>p.catalogId==='rgb-led-module');

/** Keeps the answer of the 핀 배열 card for the modules it was asked about. */
export function recordRgbPinSelection(state,selections=[]){
  const answer=(selections||[]).find(a=>a?.question===rgbPinQuestion);if(!answer)return;
  state.rgbPinOrders||={};
  for(const id of state.rgbPinQuestionParts||[])state.rgbPinOrders[id]=orderOf(answer.optionId)||(answer.optionId==='other'?{custom:String(answer.text||'')}:null);
}
/** Writes the confirmed orders into the draft's RGB modules. */
export function applyRgbPinOrders(draft,orders){
  for(const part of modules(draft)){const order=orders?.[part.id];if(!Array.isArray(order))continue;
    part.pinOrder=[...order];part.variant='cathode';part.currentLimiting='onboard';}
  return draft;
}
/** Asks the 핀 배열 card when a module's order is open and nothing else is asked; true when it did. */
export function requestRgbPinOrder(result,state){
  const parts=modules(result?.circuit),open=parts.filter(p=>!state.rgbPinOrders?.[p.id]);
  if(!open.length){if(parts.length)applyRgbPinOrders(result.circuit,state.rgbPinOrders);return false;}
  if(result.choices?.length||result.questions?.length)return false;
  state.rgbPinQuestionParts=open.map(p=>p.id);
  result.choices=[{question:rgbPinQuestion,subtitle:rgbPinSubtitle,options:rgbPinOptions()}];
  result.questions=[rgbPinQuestion];result.readyForApproval=false;return true;
}
/** For the AI: the orders already confirmed (a custom answer in the user's words). */
export const rgbPinNote=state=>JSON.stringify(Object.fromEntries(Object.entries(state.rgbPinOrders||{}).map(([id,o])=>[id,Array.isArray(o)?o:o?.custom||null])));
