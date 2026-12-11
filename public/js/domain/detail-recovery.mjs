// Explicit pending requests remain recoverable even when an older circuit exists.
// Historical assistant prose alone is not evidence of failure after approval.
export function interruptedDetails(state,messages=[]){
 if(state.detailRequest)return state.detailRequest;
 if(state.plan||state.approvedCircuit)return null;
 const last=messages.at(-1),user=[...messages].reverse().find(m=>m.role==='user');
 return last?.role==='assistant'&&/선택\s*카드|아래 항목을 선택/.test(last.text||'')&&user
  ?{text:user.text,answer:last.text,context:{}}:null;
}
