// A popup opened from the tool dock (휴대폰 카메라 연결, 연결 확인 필요,
// 진단 초기화) sits just above the dock, centred on it, rather than in the
// middle of the screen. Its backdrop stays; only the card moves. The card
// stays inside the window (16px from its edges); where there is no room above
// the dock it rises only as far as the window's top. Usable as the `place`
// option of app.confirm.
const GAP = 12, EDGE = 16;

export function anchorToDock(backdrop, card) {
  const dock = document.getElementById('cp22-dock');
  if (!backdrop || !card || !dock || !dock.getClientRects().length) return false;
  backdrop.classList.add('cp22-at-dock');
  const place = () => {
    if (!backdrop.isConnected) return stop();
    const r = dock.getBoundingClientRect(), w = card.offsetWidth, h = card.offsetHeight;
    const x = Math.max(EDGE, Math.min(innerWidth - EDGE - w, r.left + r.width / 2 - w / 2)), y = Math.max(EDGE, r.top - GAP - h);
    // Inline !important: the modal card's own centring rules must not win.
    card.style.setProperty('left', Math.round(x) + 'px', 'important');
    card.style.setProperty('top', Math.round(y) + 'px', 'important');
  };
  const ro = window.ResizeObserver ? new ResizeObserver(place) : null;
  ro?.observe(card);
  addEventListener('resize', place);
  function stop() { ro?.disconnect(); removeEventListener('resize', place); }
  place();
  return true;
}
