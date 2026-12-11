import test from 'node:test';import assert from 'node:assert/strict';
import {normalizeQuestionChoices,choiceSubmission} from '../../public/js/domain/choices.mjs';
import {projectState} from '../../public/js/domain/planning.mjs';
const choices=()=>normalizeQuestionChoices([{question:'어떤 보드인가요?',options:[{id:'uno-r3',label:'Uno R3',description:'사용할 보드'},{id:'uno-r4',label:'Uno R4'}]},{question:'어떻게 켤까요?',options:[{id:'toggle',label:'한 번 누르면 켜기, 다시 누르면 끄기'},{id:'hold',label:'누르는 동안만 켜기'}]}]);
test('board and behavior choices survive without catalog IDs; legacy parts retain diagrams',()=>{const q=choices();assert.equal(q.length,2);assert.equal(q[0].options[0].label,'Uno R3');assert.equal(q[0].options[0].catalogId,undefined);const legacy=normalizeQuestionChoices([{question:'LED?',options:['led-red','rgb-led']}]);assert.equal(legacy[0].options[1].catalogId,'rgb-led');});
test('every question needs a selection and Other requires non-whitespace text',()=>{const q=choices();assert.throws(()=>choiceSubmission(q,{}));assert.throws(()=>choiceSubmission(q,{'question-0':{optionId:'uno-r3'}}));assert.throws(()=>choiceSubmission(q,{'question-0':{optionId:'uno-r3'},'question-1':{optionId:'other',text:'  '}}));assert.throws(()=>choiceSubmission(q,{'question-0':{optionId:'bogus'},'question-1':{optionId:'hold'}}));});
test('one submission preserves option IDs and exact custom intent',()=>{const q=choices(),answer=choiceSubmission(q,{'question-0':{optionId:'uno-r3'},'question-1':{optionId:'other',text:'두 번 누르면 5초간 켜줘'}});assert.equal(answer.selections.length,2);assert.equal(answer.selections[0].optionId,'uno-r3');assert.equal(answer.selections[1].text,'두 번 누르면 5초간 켜줘');assert.match(answer.text,/기타: 두 번 누르면 5초간 켜줘/);});
test('saved unanswered board/behavior questions gain options without choosing defaults',()=>{const project={cp2:{version:2,choices:[],proposal:{questions:['사용 중인 보드가 어떤 모델인가요?','버튼을 누르면 LED가 동시에 켜질까요, 순서대로 켜질까요?']}}};const s=projectState(project);assert.equal(s.choices.length,2);assert.ok(s.choices[0].options.some(o=>o.label==='Uno R3'));assert.ok(s.choices[1].options.some(o=>o.id==='toggle-all'));assert.deepEqual(s.choiceAnswers,{});s.choiceAnswers['question-0']={optionId:'board-0'};assert.equal(projectState(project).choiceAnswers['question-0'].optionId,'board-0');});

test('question intro omits repeated questions and keeps an unambiguous behavior statement',async()=>{
  const {choiceIntro}=await import('../../public/js/domain/choices.mjs');
  assert.equal(choiceIntro('버튼을 누르면 순서대로 전환합니다.\n정확한 구성을 위해 질문합니다.\n1. 보드는 무엇인가요?'), '버튼을 누르면 순서대로 전환합니다.');
  assert.equal(choiceIntro('좋아요. 빨강 LED를 버튼으로 켜고 끄는 회로를 만들겠습니다. 어떤 보드인가요?'),'빨강 LED를 버튼으로 켜고 끄는 회로를 만들겠습니다.','fillers are skipped');
  assert.equal(choiceIntro('좋아요.'),'','nothing to say: no bubble');
  assert.doesNotMatch(choiceIntro('어떤 보드를 쓰시나요?\nUno R3 / R4'),/Uno|어떤 보드/);
  const value=choiceIntro('어떤 LED인가요?');assert.equal(choiceIntro(value),value);
});

test('control responsibilities survive normalization and submission independently of titles',()=>{
 const q=normalizeQuestionChoices([{question:'동작 방식?',options:[{id:'count',label:'개수 증감 제어',controls:[{component:'버튼 1',action:'LED 개수 증가'},{component:'버튼 2',action:'LED 개수 감소'}]}]}]);
 const normalized=normalizeQuestionChoices(q);assert.deepEqual(normalized,q);
 const result=choiceSubmission(q,{'question-0':{optionId:'count'}});
 assert.equal(result.selections[0].controls[1].action,'LED 개수 감소');assert.match(result.text,/버튼 1: LED 개수 증가/);
});
test('legacy option title and details display separately without changing submitted meaning',async()=>{
 const {optionPresentation}=await import('../../public/js/domain/choices.mjs');
 const option={id:'group',label:'그룹별 제어 (버튼 1: LED 1·2번, 버튼 2: LED 3·4번)'};
 assert.equal(optionPresentation(option).title,'그룹별 제어');assert.deepEqual(optionPresentation(option).controls,[{component:'버튼 1',action:'LED 1·2번'},{component:'버튼 2',action:'LED 3·4번'}]);
 const q=normalizeQuestionChoices([{question:'방식?',options:[option]}]);assert.match(choiceSubmission(q,{'question-0':{optionId:'group'}}).text,/버튼 2: LED 3·4번/);
});
test('recommendation rules: owned-part questions get none (kits differ), method questions keep the pick',()=>{
 const [rgb,board,wiring,led]=normalizeQuestionChoices([
  {question:'사용하실 RGB LED의 종류와 극성은 무엇인가요?',options:[{id:'cathode',label:'공통 음극(캐소드) RGB LED',catalogId:'rgb-led',recommended:true},{id:'anode',label:'공통 양극(애노드) RGB LED',catalogId:'rgb-led'},{id:'module',label:'저항 내장형 RGB LED 모듈',catalogId:'rgb-led-module'}]},
  {question:'사용할 아두이노 보드를 선택해 주세요.',options:[{id:'r3',label:'Uno R3',recommended:true},{id:'r4',label:'Uno R4 Minima'}]},
  {question:'택트 스위치의 입력을 어떤 방식으로 연결할까요?',options:[{id:'pullup',label:'내부 풀업',recommended:true},{id:'pulldown',label:'외부 풀다운'}]},
  {question:'어떤 LED를 갖고 있나요?',options:[{id:'red',label:'빨강 단색 LED',catalogId:'led-red',recommended:true},{id:'rgb',label:'RGB LED',catalogId:'rgb-led'}]},
 ]);
 const picks=q=>q.options.filter(o=>o.recommended).map(o=>o.id);
 assert.deepEqual(picks(rgb),[]);assert.deepEqual(picks(board),[]);assert.deepEqual(picks(wiring),['pullup']);assert.deepEqual(picks(led),[]);
});
test('a question without usable options is not a card; it is asked in the chat instead',async()=>{
 const {openQuestions}=await import('../../public/js/domain/choices.mjs');
 const choices=[{question:'전원은 어떻게 연결할까요?',options:[]},{question:'초기 상태는?',options:[{id:'on',label:'켜짐'}]},{question:'어떤 센서인가요?',options:['no-such-part']}];
 assert.deepEqual(normalizeQuestionChoices(choices).map(q=>[q.id,q.question]),[['question-0','초기 상태는?']]);
 assert.deepEqual(openQuestions(choices),['전원은 어떻게 연결할까요?','어떤 센서인가요?']);
 assert.ok(normalizeQuestionChoices(choices).every(q=>q.options.every(o=>o.id!=='unsure')),'no filler option');
});
test('the recommended option comes first; separating middle dots become commas; 기타 allows 100 characters',()=>{
 const [q]=normalizeQuestionChoices([{question:'연결 방식은?',options:[{id:'a',label:'외부 풀다운 · 10kΩ',description:'저항 · 5V선 추가'},{id:'b',label:'내부 풀업',recommended:true}]}]);
 assert.deepEqual(q.options.map(o=>o.id),['b','a']);assert.ok(q.options[0].recommended);
 assert.equal(q.options[1].label,'외부 풀다운, 10kΩ');assert.equal(q.options[1].description,'저항, 5V선 추가');
 assert.doesNotThrow(()=>choiceSubmission([q],{'question-0':{optionId:'other',text:'가'.repeat(100)}}));
 assert.throws(()=>choiceSubmission([q],{'question-0':{optionId:'other',text:'가'.repeat(101)}}),/100자/);
});
test('catalog parts show their short card text, also on saved cards with the long description',async()=>{
 const {CATALOG,catalogById}=await import('../../public/js/domain/catalog.mjs');
 assert.ok(CATALOG.every(p=>p.brief.length<=20&&!p.brief.includes('·')),'every part text is short and has no middle dots');
 assert.ok(CATALOG.filter(p=>/^led-/.test(p.id)).every(p=>p.brief===''),'single-color LEDs have no text: the name and drawing say it');
 const [q]=normalizeQuestionChoices([{question:'어떤 LED를 갖고 있나요?',options:['led-red',{id:'rgb',label:'RGB LED',catalogId:'rgb-led',description:catalogById['rgb-led'].description},{id:'mod',label:'모듈',catalogId:'rgb-led-module',description:'AI가 쓴 짧은 설명'}]}]);
 assert.deepEqual(q.options.map(o=>o.description),['','다리가 네 개인 LED입니다','기판에 LED와 핀이 붙어 있습니다']);
 // The AI's own wording for a part ("가장 흔히 쓰이는 빨간색") is replaced by the app's text, here none.
 const [leds]=normalizeQuestionChoices([{question:'보유 LED',options:[{id:'r',label:'빨강',catalogId:'led-red',description:'가장 흔히 쓰이는 빨간색'},{id:'y',label:'노랑',catalogId:'led-yellow',description:'따뜻한 노란색 불빛'}]}]);
 assert.deepEqual(leds.options.map(o=>o.description),['','']);
 // Two options of the same part keep the AI's text: it is what tells them apart.
 const [rgb]=normalizeQuestionChoices([{question:'RGB LED 종류',options:[{id:'c',label:'공통 음극',catalogId:'rgb-led',description:'가장 긴 다리를 GND에 꽂습니다'},{id:'a',label:'공통 양극',catalogId:'rgb-led',description:'가장 긴 다리를 5V에 꽂습니다'}]}]);
 assert.deepEqual(rgb.options.map(o=>o.description),['가장 긴 다리를 GND에 꽂습니다','가장 긴 다리를 5V에 꽂습니다']);
 // Plain sentences, not clipped noun phrases (…꺼짐, …점등).
 assert.ok(CATALOG.every(p=>!p.brief||/니다$/.test(p.brief)),'every part text is a sentence ending in 니다 (합니다체)');
});
test('board options get a board drawing that tells the two Unos apart',async()=>{
 const {boardDiagram}=await import('../../public/js/domain/catalog.mjs');
 const [r3,wifi]=['Uno R3','Uno R4 WiFi'].map(boardDiagram);
 assert.ok(r3&&wifi);assert.equal(boardDiagram('기타'),'');
 assert.equal((r3.match(/width="1.6" height="1.6"/g)||[]).length,28,'R3: 28-pin DIP chip');assert.ok(!/<text/.test(r3+wifi),'no text on the boards');
 assert.equal((wifi.match(/r="1.25"/g)||[]).length,96,'R4 WiFi: 12×8 LED matrix');
 assert.notEqual(r3,wifi);
});
test('a question keeps a short title and an optional one-line subtitle; app questions use noun-phrase titles',async()=>{
 const {buttonInputQuestion,buttonInputSubtitle}=await import('../../public/js/domain/button-configuration.mjs');
 const {layoutQuestion,selectedLayout}=await import('../../public/js/domain/layout-preference.mjs');
 const [a,b]=normalizeQuestionChoices([{question:'사용할 아두이노 보드',subtitle:'보드에 적힌 이름을 확인해 주세요.',options:[{id:'r3',label:'Uno R3',recommended:true},{id:'w',label:'Uno R4 WiFi'}]},{question:'LED 배치 모양',options:[{id:'x',label:'가로 한 줄'}]}]);
 assert.equal(a.subtitle,'보드에 적힌 이름을 확인해 주세요.');assert.equal(b.subtitle,undefined);
 assert.ok(a.options.every(o=>!o.recommended),'a board question is about what the user has');
 assert.equal(buttonInputQuestion,'택트 스위치 저항 방식');assert.ok(buttonInputSubtitle);assert.ok(!/[?？]$/.test(layoutQuestion));
 assert.equal(selectedLayout([{question:'LED들을 어떤 모양으로 배치할까요?',optionId:'layout-row'}]),'row','older saved wording still counts');
});
test('LED layout options are plain words and each gets a breadboard picture',async()=>{
 const {layoutDiagram}=await import('../../public/js/domain/catalog.mjs');
 const {requestLayoutPreference}=await import('../../public/js/domain/layout-preference.mjs');
 const r={circuit:{parts:[{catalogId:'led-red'},{catalogId:'led-green'}]},choices:[],questions:[]};assert.ok(requestLayoutPreference(r,null));
 const opts=r.choices[0].options;assert.deepEqual(opts.map(o=>o.label),['한 줄 배치','상하 두 줄 배치','자동 배치']);
 assert.ok(opts.every(o=>!/같은 높이|중앙 홈|가운데 홈/.test(o.description)),'no vague wording');
 assert.ok(opts.every(o=>layoutDiagram(o.id).includes('<svg')));assert.equal(layoutDiagram('other'),'');
});
test('sentence-style questions from the AI are tidied into a short title and a subtitle',async()=>{
 const {titleAndSubtitle}=await import('../../public/js/domain/choices.mjs');
 assert.deepEqual(titleAndSubtitle('사용할 아두이노 보드를 선택해 주세요.'),{title:'아두이노 보드 선택',subtitle:''});
 assert.deepEqual(titleAndSubtitle('어떤 LED를 갖고 있나요?'),{title:'보유 LED',subtitle:''});
 assert.deepEqual(titleAndSubtitle('LED 종류는 무엇인가요? 몸체 색을 보면 알 수 있습니다.'),{title:'LED 종류',subtitle:'몸체 색을 보면 알 수 있습니다.'});
 assert.deepEqual(titleAndSubtitle('LED 배치 모양','이미 있는 서브제목'),{title:'LED 배치 모양',subtitle:'이미 있는 서브제목'});
});
test('choice answers are drawn as a list with pictures; the text sent to the AI is unchanged',async()=>{
 const {parseChoiceAnswers,answerSummaryHtml}=await import('../../public/js/domain/chat-answers.mjs');
 const q=normalizeQuestionChoices([{question:'사용할 아두이노 보드',options:[{id:'r3',label:'Uno R3'},{id:'w',label:'Uno R4 WiFi'}]},{question:'버튼 동작',options:[{id:'t',label:'누를 때마다 켜고 끄기',controls:[{component:'버튼 1',action:'LED 켜기'}]}]},{question:'LED 배치 모양',options:[{id:'layout-row',label:'한 줄 배치'}]}]);
 const {text}=choiceSubmission(q,{'question-0':{optionId:'r3'},'question-1':{optionId:'t'},'question-2':{optionId:'other',text:'세로로 놓고 싶어요'}});
 const rows=parseChoiceAnswers(text);
 assert.deepEqual(rows.map(r=>[r.question,r.answer,r.other,r.controls]),[['아두이노 보드 선택','Uno R3',false,''],['버튼 동작','누를 때마다 켜고 끄기',false,'버튼 1: LED 켜기'],['LED 배치 모양','세로로 놓고 싶어요',true,'']]);
 const html=answerSummaryHtml(rows);assert.equal((html.match(/cp2-answer-row/g)||[]).length,3);assert.match(html,/Uno R3 보드 다이어그램/);
 assert.equal(parseChoiceAnswers('그냥 평범한 메시지'),null);
});
test('the line above the circuit review drops fillers and "확인/승인해 주세요"; parts show as short chips',async()=>{
 const {reviewIntro}=await import('../../public/js/domain/choices.mjs');
 assert.equal(reviewIntro('좋아요. 세 LED를 버튼으로 켜고 끄도록 만들겠습니다. 아래에서 부품과 동작을 확인한 뒤 승인해 주세요.'),'세 LED를 버튼으로 켜고 끄도록 만들겠습니다.');
 assert.equal(reviewIntro('좋아요.'),'좋아요.','something always stays for the review to hang under');
 const {reviewPartChips}=await import('../../public/js/domain/review-parts.mjs');
 const html=reviewPartChips({parts:[{catalogId:'pushbutton'},{catalogId:'led-red'},{catalogId:'resistor',value:'330'},{catalogId:'resistor',value:'330'}]});
 assert.equal((html.match(/<li>/g)||[]).length,3);assert.match(html,/저항 330Ω<\/span><b class="cp2-review-qty">×2<\/b>/);assert.match(html,/택트 스위치<\/span><b class="cp2-review-qty">×1<\/b>/);assert.match(html,/빨강 LED/);assert.doesNotMatch(html,/·/);
 const withBoard=reviewPartChips({parts:[{catalogId:'pushbutton'}]},'Arduino Uno R4 WiFi');assert.equal((withBoard.match(/<li>/g)||[]).length,3,'board and breadboard tiles come first');assert.match(withBoard,/Uno R4 WiFi 보드 다이어그램/);
});
test('layout options the AI words itself still get the layout pictures',async()=>{
 const {layoutKind}=await import('../../public/js/domain/catalog.mjs');
 assert.deepEqual(['가로 한 줄 배치','위아래 두 줄 배치','자동 배치','기타'].map(layoutKind),['layout-row','layout-two-rows','layout-auto','']);
 const {answerArt}=await import('../../public/js/domain/chat-answers.mjs');
 assert.match(answerArt('LED 배치 방식','위아래 두 줄 배치'),/<svg/);
});
test('options that name several LEDs get one picture with each of them',async()=>{
 const {ledsInText,isPartQuestion,partsDiagram}=await import('../../public/js/domain/catalog.mjs');
 assert.deepEqual(ledsInText('빨강과 초록'),['led-red','led-green']);
 assert.deepEqual(ledsInText('빨강 2개'),['led-red','led-red']);
 assert.deepEqual(ledsInText('초록 두 개'),['led-green','led-green']);
 assert.equal(isPartQuestion('사용할 LED 색상'),true);
 assert.equal(isPartQuestion('LED 동작 방식'),false,'behavior options that list colors get no part picture');
 assert.equal((partsDiagram(['led-red','led-green']).match(/<svg /g)||[]).length,3,'one outer picture holding two LED drawings');
 const {answerArt}=await import('../../public/js/domain/chat-answers.mjs');
 assert.match(answerArt('사용할 LED 색상','빨강과 초록'),/<svg/);
 assert.equal(answerArt('LED 동작 방식','빨강 → 노랑 → 초록'),'');
});

// The board question in the first conversation: last, alone, and not at all with a known board connected.
import {isBoardChoice,deferBoardChoice,boardOfFqbn} from '../../public/js/domain/choices.mjs';
test('board card: asked only alone, dropped beside other questions or with a board connected',()=>{
  const board={question:'아두이노 보드 종류',options:[{id:'uno-r3',label:'Uno R3'},{id:'uno-r4-wifi',label:'Uno R4 WiFi'}]};
  const idea={question:'회로 아이디어',options:[{id:'a',label:'어두워지면 켜지는 조명'},{id:'b',label:'기울이면 알리는 경보'}]};
  assert.equal(isBoardChoice(board),true);assert.equal(isBoardChoice(idea),false);
  assert.equal(isBoardChoice({question:'LED 색',options:[{id:'led-red',label:'빨강 LED',catalogId:'led-red'}]}),false);
  assert.deepEqual(deferBoardChoice({choices:[board,idea],questions:[board.question,idea.question]}).choices,[idea]);
  assert.deepEqual(deferBoardChoice({choices:[board]}).choices,[board]);
  assert.deepEqual(deferBoardChoice({choices:[board]},'uno-r3').choices,[]);
  assert.equal(boardOfFqbn('arduino:avr:uno'),'uno-r3');assert.equal(boardOfFqbn('arduino:renesas_uno:unor4wifi'),'uno-r4-wifi');assert.equal(boardOfFqbn('x'),'');
});
test('idea card: options lose a catalogId the AI put on them; other cards keep theirs',async()=>{
  const {plainIdeas,IDEA_QUESTION}=await import('../../public/js/domain/choices.mjs');
  const r=plainIdeas({choices:[{question:IDEA_QUESTION,options:[{id:'a',label:'어두워지면 켜지는 조명',catalogId:'ldr'}]},{question:'LED 색',options:[{id:'r',label:'빨강',catalogId:'led-red'}]}]});
  assert.equal(r.choices[0].options[0].catalogId,undefined);assert.equal(r.choices[1].options[0].catalogId,'led-red');
});
test('RGB module options: a no-resistor option is drawn without the chip resistors',async()=>{
  const C=await import('../../public/js/domain/catalog.mjs');
  assert.equal(C.noOnboardResistors({label:'저항 미내장형'}),true);
  assert.equal(C.noOnboardResistors({label:'저항 내장형'}),false);
  assert.equal(C.noOnboardResistors({label:'RGB LED 모듈',description:'저항이 없는 모듈이에요'}),true);
  const rects=s=>(s.match(/<rect/g)||[]).length;
  assert.equal(rects(C.diagram('rgb-led-module'))-rects(C.diagram('rgb-led-module',{resistors:false})),9);
});

test('review intro keeps an answer\'s own numbered steps whole (the reply must not end at "1.")',async()=>{
  const {reviewIntro}=await import('../../public/js/domain/choices.mjs');
  const inline='저항 몸통에 그려진 색 띠를 보고 구분할 수 있습니다. 1. 저항의 색 띠 순서가 빨강, 빨강, 갈색인지 확인해 주세요.';
  assert.equal(reviewIntro(inline),inline);
  const lines='저항 몸통에 그려진 색 띠를 보고 구분할 수 있습니다.\n1. 저항의 색 띠 순서가 빨강, 빨강, 갈색인지 확인해 주세요.\n2. 회로도대로 꽂혀 있는지 확인해 주세요.';
  assert.equal(reviewIntro(lines),lines);
  // The plan's own ask still goes, and nothing is left hanging.
  assert.equal(reviewIntro(lines+'\n아래 회로 계획을 확인한 뒤 승인해 주세요.'),lines);
  assert.doesNotMatch(reviewIntro('색 띠로 구분합니다. 1.'),/1\.$/);
});
