// The scan choice card (#scan-choice-panel). 'initial': the empty camera,
// "뷰파인더 생성". 'new': "새로운 라이브 스캔" over the current photo, shown
// as a small popover above its anchor button (bottom right without one).
// The hidden <select> keeps the camera list for features that read it.
import {icons, reducedMotion} from '../ui/dom.js';

const CAMERA_ICON = `
    <svg class="camera-fill-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M4.5 6A2.5 2.5 0 0 0 2 8.5v7A2.5 2.5 0 0 0 4.5 18h8a2.5 2.5 0 0 0 2.5-2.5v-7A2.5 2.5 0 0 0 12.5 6h-8Z"></path>
      <path d="m17.2 9.18 3.1-2.05A1.1 1.1 0 0 1 22 8.05v7.9a1.1 1.1 0 0 1-1.7.92l-3.1-2.05a1.55 1.55 0 0 1-.7-1.29v-3.06c0-.52.26-1.01.7-1.29Z"></path>
    </svg>
  `;

export function createScanChoice({el}, {refreshDevices, onDevices, select, goLive, cancel}) {
  const card = el.panel.querySelector('.scan-choice-card');
  let mode = null, anchor = null, popTimer = 0;

  function renderDevices(devices, selected) {
    const s = el.select;
    s.innerHTML = '';
    if (!devices.length) {
      s.append(new Option('카메라 없음', ''));
      s.value = '';
      s.disabled = true;
      return;
    }
    s.disabled = false;
    devices.forEach(d => s.append(new Option(d.label, d.deviceId)));
    s.value = selected;
  }
  onDevices(renderDevices);
  el.select.addEventListener('change', () => select(el.select.value));
  el.liveBtn.addEventListener('click', () => void goLive());
  el.cancelBtn.addEventListener('click', () => cancel());

  function copy() {
    el.title.textContent = mode === 'new' ? '새로운 라이브 스캔' : '뷰파인더 생성';
    el.desc.textContent = mode === 'new' ? '현재 이미지를 유지한 채 카메라 위치를 다시 잡고 스캔해 주세요.' : '카메라를 선택하고 뷰파인더를 생성해 주세요.';
    el.liveBtn.innerHTML = `${CAMERA_ICON} 카메라 활성화`;
    el.cancelBtn.classList.toggle('hidden', mode !== 'new');
  }

  // Above the anchor button, inside the camera panel.
  function place() {
    const v = el.container.getBoundingClientRect(), b = anchor?.getBoundingClientRect?.();
    if (!b?.width) { el.panel.style.removeProperty('--cp22-pop-right'); el.panel.style.removeProperty('--cp22-pop-bottom'); return; }
    el.panel.style.setProperty('--cp22-pop-right', `${Math.max(12, v.right - b.right)}px`);
    el.panel.style.setProperty('--cp22-pop-bottom', `${Math.max(12, v.bottom - b.top + 8)}px`);
  }

  // The popover class stays on while the closing transition runs, so the card closes where it opened.
  function syncPopover() {
    const open = !el.panel.classList.contains('hidden'), pop = el.panel.classList.contains('cp22-scan-popover');
    clearTimeout(popTimer);
    if (open && el.panel.classList.contains('is-over-snapshot')) {
      place();
      if (!pop) {
        el.panel.classList.add('cp22-scan-popover');
        if (!reducedMotion()) card?.animate([{opacity: 0, transform: 'translateY(8px) scale(.96)'}, {opacity: 1, transform: 'none'}], {duration: 220, easing: 'cubic-bezier(.2,.8,.2,1)'});
      }
    } else if (!open && pop) {
      popTimer = setTimeout(() => { if (el.panel.classList.contains('hidden')) el.panel.classList.remove('cp22-scan-popover'); }, 240);
    } else if (open && pop) el.panel.classList.remove('cp22-scan-popover');
  }

  return {
    show(next = 'initial', options = {}) {
      mode = next;
      anchor = options.anchor || null;
      el.wrap.classList.remove('hidden');
      void refreshDevices();
      copy();
      el.panel.classList.toggle('is-over-snapshot', mode === 'new');
      el.panel.classList.remove('hidden');
      syncPopover();
      icons(el.panel);
    },
    hide() {
      mode = null;
      el.panel.classList.remove('is-over-snapshot');
      el.panel.classList.add('hidden');
      syncPopover();
    },
    visible: () => !el.panel.classList.contains('hidden'),
    mode: () => mode,
  };
}
