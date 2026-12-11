// Keeps the chat's distance from the bottom while its height changes (the
// edit panel sliding out, the circuit pane coming in), and redoes the edge
// fades on every frame (they otherwise wait for a scroll).
export function pinChatDuring(ms) {
  const history = document.getElementById('chat-history');
  if (!history) return;
  const fromBottom = history.scrollHeight - history.clientHeight - history.scrollTop, end = performance.now() + ms + 40;
  const pin = () => {
    history.scrollTop = history.scrollHeight - history.clientHeight - fromBottom;
    history.dispatchEvent(new Event('scroll'));
    if (performance.now() < end) requestAnimationFrame(pin);
  };
  pin();
  if (!ms) return;
  // One last pin when the input's margin transition ends (or after it, if no event comes).
  const container = document.querySelector('.chat-input-container');
  let last = null;
  const done = event => {
    if (event && event.propertyName !== 'margin-top') return;
    container?.removeEventListener('transitionend', done);
    clearTimeout(last);
    pin();
  };
  container?.addEventListener('transitionend', done);
  last = setTimeout(done, ms + 120);
}
