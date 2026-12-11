// A copy button under the bottom-right corner of the bubble the pointer is
// over, for both the AI's replies and the user's own messages.
//
// What gets copied: a bubble's `data-cp2-copy` text when it has one (a
// choice-answer bubble sets it with answersCopyText); otherwise the text as it
// is shown, block by block (hidden blocks and buttons left out). The circuit
// plan review and plan cards have their own buttons and get no copy button.

const COPY_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2.5"/><path d="M5 15H4.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V5"/></svg>';
const DONE_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

// Choice answers as text: one answer is "질문: 답"; two or more are a Markdown list.
export function answersCopyText(rows) {
  const line = row => `${row.question}: ${row.answer}`;
  return rows.length === 1 ? line(rows[0]) : rows.map(row => `- ${line(row)}`).join('\n');
}

export function bubbleCopyText(msg) {
  if (msg.dataset.cp2Copy) return msg.dataset.cp2Copy;
  const content = msg.querySelector('.message-content');
  if (!content) return '';
  const blocks = [];
  for (const el of content.children) {
    if (el.matches('button, .cp2-review-footer') || el.hidden || getComputedStyle(el).display === 'none') continue;
    const text = el.innerText.trim();
    if (text) blocks.push(text);
  }
  return (blocks.length ? blocks.join('\n\n') : content.innerText).trim();
}

async function writeClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers / insecure origins: a hidden textarea and execCommand.
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
    document.body.append(area);
    area.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { /* not supported */ }
    area.remove();
    return ok;
  }
}

const copyable = msg => msg && !msg.hidden
  && !msg.querySelector('#cp2-inline-review, .cp2-plan-card')
  && !msg.classList.contains('is-thinking')
  && !!msg.querySelector('.message-content')?.textContent.trim();

function setState(btn, label, icon, copied) {
  btn.innerHTML = icon;
  btn.classList.toggle('is-copied', copied);
  btn.setAttribute('aria-label', label);
  btn.title = label;
}

// Puts the button at the bubble's bottom-right, just below it.
function place(msg) {
  const bubble = msg.querySelector('.message-content');
  let btn = msg.querySelector(':scope > .cp2-copy-btn');
  if (!btn) {
    btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cp2-copy-btn';
    setState(btn, '복사', COPY_ICON, false);
    msg.append(btn);
  }
  const m = msg.getBoundingClientRect(), b = bubble.getBoundingClientRect();
  btn.style.left = `${Math.round(b.right - m.left - btn.offsetWidth)}px`;
  btn.style.top = `${Math.round(b.bottom - m.top)}px`;
  return btn;
}

export function installChatCopy(history) {
  const bubbleOf = target => target.closest?.('#chat-history > .chat-message');
  history.addEventListener('mouseover', event => {
    const msg = bubbleOf(event.target);
    if (!msg || event.target.closest('.cp2-copy-btn')) return;
    if (copyable(msg)) place(msg);
    else msg.querySelector(':scope > .cp2-copy-btn')?.remove();
  });
  history.addEventListener('focusin', event => {
    const msg = bubbleOf(event.target);
    if (copyable(msg) && !event.target.closest('.cp2-copy-btn')) place(msg);
  });
  history.addEventListener('click', async event => {
    const btn = event.target.closest('.cp2-copy-btn');
    if (!btn) return;
    event.preventDefault();
    const ok = await writeClipboard(bubbleCopyText(btn.closest('.chat-message')));
    setState(btn, ok ? '복사 완료' : '복사하지 못했습니다', ok ? DONE_ICON : COPY_ICON, ok);
    clearTimeout(btn._reset);
    btn._reset = setTimeout(() => setState(btn, '복사', COPY_ICON, false), 1500);
  });
}
