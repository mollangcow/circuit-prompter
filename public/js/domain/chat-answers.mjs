import {CATALOG,diagram,boardDiagram,layoutDiagram,layoutKind,partsDiagram,ledsInText,isPartQuestion} from './catalog.mjs';
import {esc} from './circuit.mjs';
import {titleAndSubtitle} from './choices.mjs';

// Chat presentation for choice cards. The text sent to the AI and kept in the
// chat history stays as "질문\n→ 답" blocks; only the bubbles are drawn
// differently: the user's answers as a short list with small pictures. This
// module reads the answers back and builds that list; the chat view replaces
// the bubble with it.

// Questions the app itself asked in earlier wording, shown with today's titles.
const OLD_TITLES={'택트 스위치 연결 방식 설정':'택트 스위치 저항 방식','택트 스위치의 입력을 어떤 방식으로 연결할까요?':'택트 스위치 저항 방식','택트 스위치를 아두이노에 어떤 방법으로 연결할까요? 버튼은 그대로이고 연결 방법만 달라요.':'택트 스위치 저항 방식','택트 스위치를 아두이노에 어떤 방법으로 연결할까요? 버튼은 그대로이고 연결 방법만 다릅니다.':'택트 스위치 저항 방식','LED들을 어떤 모양으로 배치할까요?':'LED 배치 모양'};
// "질문\n→ 답" blocks separated by blank lines, or null when the text is anything else.
export function parseChoiceAnswers(text){
  const blocks=String(text||'').trim().split(/\n\s*\n/);if(!blocks[0])return null;
  const rows=blocks.map(block=>{const m=/^([^\n]+)\n→ ([\s\S]+)$/.exec(block.trim());if(!m)return null;
    const [answer,...controls]=m[2].trim().split(' — ');const other=/^기타: ([\s\S]+)$/.exec(answer);
    const question=OLD_TITLES[m[1].trim()]||titleAndSubtitle(m[1].trim()).title,plain=t=>t.replace(/\s*[·・]\s*/g,', ');
    return {question,answer:plain(other?other[1].trim():answer.trim()),other:!!other,controls:controls.join(' — ').trim()};});
  return rows.every(Boolean)?rows:null;
}
const LAYOUTS={'한 줄 배치':'layout-row','상하 두 줄 배치':'layout-two-rows','위아래 두 줄 배치':'layout-two-rows','자동 배치':'layout-auto'};
const polarity=t=>/애노드|양극|anode|\+|VCC/i.test(t)?'anode':/캐소드|음극|cathode|−|GND/i.test(t)?'cathode':undefined;
// The same pictures the card showed, found again from the words alone.
export function answerArt(question,answer){
  const part=CATALOG.find(p=>p.name===answer||p.name.replace(' 단색 LED',' LED')===answer);
  if(part)return diagram(part.id,{variant:/RGB/i.test(answer)?polarity(answer):undefined});
  const board=boardDiagram(answer);if(board)return board;
  if(LAYOUTS[answer])return layoutDiagram(LAYOUTS[answer]);
  if(/배치|layout/i.test(question)&&layoutKind(answer))return layoutDiagram(layoutKind(answer));
  const variant=/RGB/i.test(question)&&polarity(answer);
  if(variant)return diagram(/모듈|module/i.test(question+' '+answer)?'rgb-led-module':'rgb-led',{variant});
  return isPartQuestion(question)?partsDiagram(ledsInText(answer)):'';
}
export function answerSummaryHtml(rows){
  return `<div class="cp2-answer-summary">${rows.map(r=>{const art=r.other?'':answerArt(r.question,r.answer);
    // Like the card's options: question over answer on the left, the picture on
    // the far right. The role chips were on the card and are not repeated.
    return `<div class="cp2-answer-row"><span class="cp2-answer-text"><small>${esc(r.question)}</small><strong>${r.other?'<em>기타</em> ':''}${esc(r.answer)}</strong></span>${art?`<span class="cp2-answer-art">${art}</span>`:''}</div>`;}).join('')}</div>`;
}

