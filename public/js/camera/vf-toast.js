// A short notice at the top of the camera panel (#viewfinder-toast).

export function createViewfinderToast(el) {
  let hideTimer = 0, fadeTimer = 0;
  const fadeOut = () => {
    el.classList.remove('show');
    fadeTimer = setTimeout(() => { fadeTimer = 0; if (!el.classList.contains('show')) el.classList.add('hidden'); }, 180);
  };
  return {
    show(message, duration = 1500) {
      const text = String(message || '').trim();
      if (!el || !text) return;
      el.textContent = text;
      clearTimeout(fadeTimer);
      clearTimeout(hideTimer);
      el.classList.remove('hidden');
      requestAnimationFrame(() => el.classList.add('show'));
      if (duration === Infinity) return;
      hideTimer = setTimeout(fadeOut, Math.max(1000, Number(duration) || 1500));
    },
    hide() {
      if (!el) return;
      clearTimeout(hideTimer);
      clearTimeout(fadeTimer);
      fadeOut();
    },
  };
}
