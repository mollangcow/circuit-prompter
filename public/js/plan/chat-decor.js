// How planning messages look in the chat: the start screen (logo and
// examples of what to say), choice-card answers redrawn as a short list with
// pictures, no middle dots in the AI's prose, and older long restatements hidden.
import {parseChoiceAnswers, answerSummaryHtml} from '../domain/chat-answers.mjs';
import {START_LOGO, startExamplesHtml} from '../domain/start-examples.mjs';
import {answersCopyText} from '../chat/copy.js';

const OLD_INSTRUCTION = /^아래 항목을 선택해 주세요\./;
const FILLER = /^(좋아요|좋습니다|네|알겠어요|알겠습니다|그럼|그러면)[.!]?$/;
const DOTS = /[·・]/;
const noDots = text => text.replace(/\s*[·・]\s*/g, ', ');

// The first screen: the CircuitPrompter logo over the input (its placeholder
// asks the question) with examples of what to say around it.
export function fillStartGuide() {
  const guide = document.getElementById('chat-mode-guide');
  if (!guide) return;
  if (!guide.querySelector('.cp22-start-examples')) guide.insertAdjacentHTML('beforeend', startExamplesHtml());
  if (!guide.querySelector('.cp22-logo')) guide.insertAdjacentHTML('afterbegin', START_LOGO);
}

export function decorateChat(history) {
  for (const el of history.querySelectorAll('.chat-message.user:not([data-cp2-answers]) .message-content')) {
    const rows = parseChoiceAnswers(el.innerText), msg = el.closest('.chat-message');
    msg.dataset.cp2Answers = rows ? 'yes' : 'no';
    if (rows) {
      el.innerHTML = answerSummaryHtml(rows);
      msg.classList.add('is-choice-answers');
      msg.dataset.cp2Copy = answersCopyText(rows);
    }
  }
  for (const el of history.querySelectorAll('.chat-message.assistant:not(.is-thinking):not([data-cp2-intro]) .message-content')) {
    // Still typing (characters in spans): checked once the text is whole again.
    if (el.querySelector('.cp2-type-ch')) continue;
    const msg = el.closest('.chat-message');
    msg.dataset.cp2Intro = 'checked';
    // No middle dots in the AI's prose (code blocks are left alone).
    for (const p of el.querySelectorAll(':scope > p, :scope > ul li, :scope > ol li'))
      for (const node of [...p.childNodes]) if (node.nodeType === 3 && DOTS.test(node.data)) node.data = noDots(node.data);
    // After card answers, sentences asking to check below or approve go: the buttons say it.
    if (msg.previousElementSibling?.classList.contains('is-choice-answers'))
      for (const p of el.querySelectorAll(':scope > p'))
        for (const node of [...p.childNodes]) if (node.nodeType === 3)
          node.data = node.data.replace(/(^|\s)(좋아요|좋습니다|네|알겠어요)[.!]\s*/, '$1').replace(/\s*아래에서[^.]*(확인|승인)[^.]*\.\s*/g, ' ').trim();
    const paragraphs = [...el.querySelectorAll('p')];
    if (!paragraphs.some(p => OLD_INSTRUCTION.test(p.textContent.trim()))) continue;
    for (const p of paragraphs) if (OLD_INSTRUCTION.test(p.textContent.trim()) || FILLER.test(p.textContent.trim())) p.remove();
    if (!el.textContent.trim()) msg.hidden = true;
  }
  // A long AI reply right after a choice-answer bubble only restates the plan:
  // hidden unless it carries the review or a plan card, or is the latest reply.
  // Loading dots (is-thinking) are not replies.
  const messages = [...history.querySelectorAll(':scope > .chat-message:not(.is-thinking)')];
  messages.forEach((msg, i) => {
    if (!msg.classList.contains('assistant') || msg.querySelector('#cp2-inline-review,.cp2-plan-card') || i === messages.length - 1) return;
    const text = msg.querySelector('.message-content')?.textContent.trim() || '';
    if (!text || (messages[i - 1]?.classList.contains('is-choice-answers') && text.length > 80)) msg.hidden = true;
  });
}

// Re-decorates on every new bubble and when a typed reply is whole again.
export function installChatDecor(app) {
  const history = document.getElementById('chat-history');
  if (!history) return;
  new MutationObserver(() => decorateChat(history)).observe(history, {childList: true});
  app.on('typed', () => decorateChat(history));
  decorateChat(history);
}
