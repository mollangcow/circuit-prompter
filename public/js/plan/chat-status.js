// Transient chat UI while a circuit is being prepared. Neither is saved with
// the conversation: both are removed when the work ends.
import {reducedMotion} from '../ui/dom.js';

// The layout step: a panel with what is being calculated and a sliding bar.
export function showPlanningStatus(history) {
  const panel = document.createElement('section');
  panel.className = 'cp2-planning-status';
  panel.setAttribute('aria-label', '회로 준비 상태');
  panel.setAttribute('aria-busy', 'true');
  panel.innerHTML = '<strong class="cp2-planning-title" role="status" aria-live="polite"></strong><span class="cp2-planning-detail"></span>';
  const bar = document.createElement('div');
  bar.className = 'cp2-planning-bar';
  bar.setAttribute('aria-hidden', 'true');
  bar.innerHTML = '<i></i>';
  panel.append(bar);
  const title = panel.querySelector('strong'), detail = panel.querySelector('.cp2-planning-detail');
  const update = (attempt = 1) => {
    title.textContent = '부품과 점퍼선 위치를 계산하고 있습니다';
    detail.textContent = attempt > 1
      ? `부품과 연결을 유지한 채 다른 배치를 찾고 있습니다(${attempt}번째 시도)`
      : '부품 간 간섭과 연결할 구멍을 확인하고 있습니다.';
  };
  update();
  history.append(panel);
  panel.scrollIntoView({block: 'nearest'});
  let exit;
  const remove = ({animate = false} = {}) => {
    if (!animate || !panel.isConnected || reducedMotion()) { exit?.cancel(); panel.remove(); return; }
    if (exit) return;
    panel.setAttribute('aria-hidden', 'true');
    panel.setAttribute('aria-busy', 'false');
    exit = panel.animate([{opacity: 1, transform: 'translateY(0)'}, {opacity: 0, transform: 'translateY(-6px)'}], {duration: 180, easing: 'ease-in', fill: 'forwards'});
    exit.finished.then(() => panel.remove(), () => {});
  };
  return {update, remove};
}

// The choice cards being prepared: the same three bouncing dots as a coming
// AI reply, in an AI bubble at the end of the chat. Screen readers hear the label.
export function showChoiceLoading(history) {
  const row = document.createElement('div');
  row.className = 'chat-message assistant is-thinking cp2-choice-loading';
  row.setAttribute('aria-busy', 'true');
  row.innerHTML = '<div class="message-content"><span class="thinking-dots" role="status" aria-label="선택지를 준비하고 있습니다"><span></span><span></span><span></span></span></div>';
  history.append(row);
  if (history.scrollHeight - history.scrollTop - history.clientHeight < 240) history.scrollTo({top: history.scrollHeight, behavior: 'smooth'});
  let exit;
  return {
    remove({animate = true} = {}) {
      if (!animate || reducedMotion()) { exit?.cancel(); row.remove(); return; }
      if (exit || !row.isConnected) return;
      row.setAttribute('aria-hidden', 'true');
      exit = row.animate([{opacity: 1}, {opacity: 0}], {duration: 160, easing: 'ease-out', fill: 'forwards'});
      exit.finished.then(() => row.remove(), () => {});
    },
  };
}
