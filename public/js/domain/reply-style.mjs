// How every AI answer in the chat reads: short, the conclusion first, in words
// a beginner understands at once. Added to each prompt that writes chat text
// (the main chat, the upload and 작동오류 help, the part chat).
// copy-lint-ignore (AI prompt text, not screen copy)
export const BRIEF_KO=' 답변은 아주 짧게 쓰세요: 결론을 한 문장으로 먼저 쓰고, 사용자가 할 일이 있으면 짧은 번호 단계 3개 이하로만 덧붙이세요. 전체는 4문장 안쪽으로 씁니다. 처음 해 보는 사람이 바로 알아듣는 쉬운 말만 쓰고, 이론이나 원리 설명, 배경 설명, 덧붙이는 이유, 측정값이나 수치 나열, 어려운 전문 용어는 빼세요.';
export const BRIEF_EN=' Keep it very short: the conclusion first in one plain sentence, then at most 3 short numbered steps only if the user has something to do; 4 sentences at most in all. Use words a first-time beginner understands at once; leave out theory, background, extra reasons, lists of readings or numbers, and jargon.';
// Chat answers while the circuit is being designed: how to assemble is never
// said here, the 조립 가이드 shows it once the circuit diagram is made. When a
// circuit diagram already exists and the request changes its parts, the
// answer ends with the fixed USB line: the board may still
// be plugged in from the last assembly.
export const USB_OFF_NOTE='조립 전에 아두이노의 USB 케이블을 먼저 분리합니다.';
// copy-lint-ignore (AI prompt text, not screen copy)
export const designReplyRule=hasCircuit=>' 이 답변은 회로 구성을 정하는 단계입니다. 부품을 꽂는 방법, 다리를 어느 줄에 넣는지, 점퍼선 연결 같은 조립 방법은 한 줄도 쓰지 말고 번호 단계도 쓰지 마세요. 조립 방법은 회로도를 만든 뒤 앱의 조립 가이드가 단계별로 보여 줍니다.'
// copy-lint-ignore (AI prompt text, not screen copy)
  +(hasCircuit?` 이미 만든 회로도가 있습니다. 최신 요청이 그 회로의 부품을 추가, 제거, 교체하는 것이면 답변의 마지막 문장으로 "${USB_OFF_NOTE}"를 글자 그대로 한 번 쓰세요. 부품이 바뀌지 않는 요청(동작만 바꾸기, 질문)에는 이 문장을 쓰지 마세요.`:` USB 케이블을 분리하라는 말은 쓰지 마세요.`);

// Sentences sending the user to look elsewhere on the screen (아래, 밑, 하단: a card or a screen
// to check or pick from), for a reply that has nothing below it.
const POINTER=/(아래|밑|하단)[^.!?\n]{0,40}(확인|선택|고르|골라|나타나|보이|뜨는|뜹니다|표시|참고)|화면을 확인해 주세요/;
export function dropPointers(text){
  const t=String(text||'');
  const out=t.split(/(?<=[.!?])\s+|\n+/).filter(x=>x.trim()&&!POINTER.test(x)).join(' ').trim();
  return out===t.replace(/\s+/g,' ').trim()?t:out;
}
