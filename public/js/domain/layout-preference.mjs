export const layoutQuestion='LED 배치 모양',layoutSubtitle='LED를 브레드보드에 어떻게 놓을지 골라 주세요.';
export function selectedLayout(selections=[]){
 // Cards saved with the earlier sentence-style question still count.
 const answer=selections.find(s=>s.question===layoutQuestion||s.question==='LED들을 어떤 모양으로 배치할까요?');
 if(answer?.optionId==='other')return {custom:answer.text};
 return answer?({'layout-row':'row','layout-two-rows':'two-rows','layout-auto':'auto'})[answer.optionId]||null:null;
}
export function requestLayoutPreference(result,preference){
 const leds=result.circuit?.parts.filter(p=>p.catalogId.startsWith('led-')||['rgb-led','rgb-led-module'].includes(p.catalogId))||[];
 if(leds.length<2)return false;
 const resolved=typeof preference==='string'?preference:preference?.custom?result.circuit.layoutPreference:null;
 if(['row','two-rows','auto'].includes(resolved)){result.circuit.layoutPreference=resolved;return false;}
 if(result.choices?.length||result.questions?.length)return false;
 result.choices=[{question:layoutQuestion,subtitle:layoutSubtitle,options:[
 {id:'layout-row',label:'한 줄 배치',description:'LED를 모두 브레드보드 상단에 한 줄로 꽂습니다'},
 {id:'layout-two-rows',label:'상하 두 줄 배치',description:'LED를 반씩 나눠 상단과 하단에 한 줄씩 꽂습니다'},
 {id:'layout-auto',label:'자동 배치',description:'선이 짧고 덜 겹치도록 앱이 자리를 정합니다'}
 ]}];result.questions=[layoutQuestion];result.readyForApproval=false;
 return true;
}
