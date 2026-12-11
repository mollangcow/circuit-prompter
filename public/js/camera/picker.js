// The computer's own camera: a switch and a 카메라 선택 menu (with the phone
// button beside them) in the camera's bottom bar, and the gate they control:
// requests for the computer's cameras pass only while the switch is on (the
// phone's stand-in always passes). Off when the page opens.
// - 카메라 선택 opens a small menu of the computer's cameras above it (none:
//   연결된 카메라 없음). Picking one starts it, or switches to it while the
//   live view runs. The scan choice card's 카메라 활성화 opens the same menu.
// - The bar also keeps the camera panel's classes in step: cp22-cam-off while
//   the switch is off, cp22-phone-live while the live view is the phone.
// The bar itself is hidden in this layout (diagnosis.css): only the phone
// camera is offered there, through the tool dock.
import {esc, reducedMotion} from '../ui/dom.js';
import {PHONE_ID, isPhoneRequest} from './phone.js';

const PHONE_LABEL_RE = /iphone|ipad|android|galaxy|pixel|phone|휴대폰|desk ?view|데스크 ?뷰|continuity|연속성/i;
const CAMERA_ICON = '<svg class="camera-fill-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4.5 6A2.5 2.5 0 0 0 2 8.5v7A2.5 2.5 0 0 0 4.5 18h8a2.5 2.5 0 0 0 2.5-2.5v-7A2.5 2.5 0 0 0 12.5 6h-8Z"></path><path d="m17.2 9.18 3.1-2.05A1.1 1.1 0 0 1 22 8.05v7.9a1.1 1.1 0 0 1-1.7.92l-3.1-2.05a1.55 1.55 0 0 1-.7-1.29v-3.06c0-.52.26-1.01.7-1.29Z"></path></svg>';
// A camera's name without the USB port id the system adds ("USB Camera (046d:0825)" → "USB Camera").
export const cameraName = label => String(label || '').replace(/\s*\((?:[0-9a-f]{4}:[0-9a-f]{4}|vid:[^)]*)\)\s*$/i, '').trim();

// `phoneButton` (optional) is moved into the bar beside the picker.
export function installCameraPicker(app, {phoneButton = null} = {}) {
  const vf = document.getElementById('viewfinder-container'), live = document.getElementById('btn-choice-live');
  if (!vf || vf._cpPicker) return;
  vf._cpPicker = true;
  let bar = vf.querySelector(':scope>.cp22-cam-actions');
  if (!bar) {
    bar = document.createElement('div');
    bar.className = 'viewfinder-actions cp22-cam-actions';
    vf.append(bar);
  }
  const left = document.createElement('div');
  left.className = 'cp22-cam-left';
  left.innerHTML = `<span class="cp22-cam-switch-wrap" data-tip="카메라 권한 및 활성화"><button type="button" class="cp22-cam-switch" role="switch" aria-checked="false" aria-label="카메라 권한 및 활성화"><span class="cp22-cam-switch-track"><span class="cp22-cam-switch-thumb"></span></span></button></span>
    <button type="button" class="btn btn-primary cp22-cam-choose" aria-haspopup="listbox" aria-expanded="false" disabled>${CAMERA_ICON}<span>카메라 선택</span></button>`;
  if (phoneButton) { phoneButton.classList.add('viewfinder-action-pill'); left.append(phoneButton); }
  bar.prepend(left);
  const toggle = left.querySelector('.cp22-cam-switch'), choose = left.querySelector('.cp22-cam-choose');
  let menu = null, anchor = null, allowed = false;
  const isLive = () => vf.classList.contains('cp22-live');
  const track = () => app.camera?.video()?.srcObject?.getVideoTracks?.()[0];
  const phoneLive = () => track()?.getSettings?.().deviceId === PHONE_ID;
  // 카메라 선택 shows the computer camera in use while the live view runs;
  // the change slides and fades in, and the button's width follows.
  const chooseLabel = choose.querySelector('span');
  const showLabel = text => {
    if (chooseLabel.textContent === text) return;
    const from = choose.offsetWidth;
    chooseLabel.textContent = text;
    if (reducedMotion() || !from) return;
    const to = choose.offsetWidth;
    choose.animate([{width: from + 'px'}, {width: to + 'px'}], {duration: 240, easing: 'cubic-bezier(.2,.8,.2,1)'});
    chooseLabel.animate([{opacity: 0, transform: 'translateY(6px)'}, {opacity: 1, transform: 'none'}], {duration: 240, easing: 'cubic-bezier(.2,.8,.2,1)'});
  };
  const syncLabel = () => {
    const t = track(), phone = isLive() && t?.getSettings?.().deviceId === PHONE_ID, own = isLive() && t && !phone;
    showLabel(own && cameraName(t.label) || '카메라 선택');
    // While the phone is the camera, the bottom left is hidden (diagnosis.css).
    vf.classList.toggle('cp22-phone-live', !!phone);
  };
  new MutationObserver(syncLabel).observe(vf, {attributes: true, attributeFilter: ['class']});
  // The gate: requests for the computer's cameras pass only while it is on.
  const md = navigator.mediaDevices;
  if (md && !md.__cpGate) {
    md.__cpGate = true;
    const ask = md.getUserMedia.bind(md);
    md.getUserMedia = c => !c?.video || allowed || isPhoneRequest(c) ? ask(c) : Promise.reject(Object.assign(new Error('카메라가 꺼져 있습니다.'), {name: 'NotAllowedError'}));
  }
  const close = (focus = false) => {
    if (!menu) return;
    const m = menu;
    menu = null;
    anchor?.setAttribute('aria-expanded', 'false');
    m.classList.add('hidden');
    setTimeout(() => m.remove(), 160);
    document.removeEventListener('pointerdown', outside, true);
    if (focus) anchor?.focus();
  };
  const outside = e => { if (menu && !menu.contains(e.target) && !anchor?.contains(e.target)) close(); };
  const setAllowed = on => {
    allowed = on;
    toggle.setAttribute('aria-checked', String(on));
    choose.disabled = !on;
    if (live) live.disabled = !on;
    vf.classList.toggle('cp22-cam-off', !on);
    if (!on) close();
  };
  setAllowed(false);
  // Off: a computer camera that is running stops; the phone keeps going.
  toggle.onclick = () => { const on = !allowed; setAllowed(on); if (!on && isLive() && !phoneLive()) app.camera?.cancelLive(); };
  // Live: switch cameras in place. Off: the camera goes live with the one picked.
  const start = id => {
    close();
    if (id) app.camera?.select(id);
    if (!isLive()) void app.camera?.goLive();
  };
  const open = async btn => {
    if (menu) return close();
    if (!allowed) return;
    // Until the browser grants the camera it gives the computer's cameras no
    // id or name, so ask once first. Judged on the computer's own cameras
    // only: the phone's stand-in always has an id and must not count.
    const raw = async () => (await navigator.mediaDevices?.enumerateDevices?.().catch(() => []) || []).filter(d => d.kind === 'videoinput');
    let all = await raw();
    const own = list => list.filter(d => d.deviceId !== PHONE_ID);
    if (!own(all).some(d => d.deviceId)) {
      try { const st = await navigator.mediaDevices.getUserMedia({video: true}); st.getTracks().forEach(t => t.stop()); }
      catch (err) { if (err?.name === 'NotAllowedError' || err?.name === 'SecurityError') return start(''); }
      all = await raw();
    }
    const cams = own(all).filter(d => d.deviceId && !PHONE_LABEL_RE.test(d.label || ''));
    if (menu) return;
    const current = app.camera?.device() || '';
    anchor = btn;
    menu = document.createElement('div');
    menu.className = 'custom-select-menu cp22-cam-picker hidden';
    menu.tabIndex = -1;
    menu.setAttribute('role', 'listbox');
    menu.setAttribute('aria-label', '카메라 선택');
    menu.innerHTML = '<div class="custom-select-menu-header">카메라 선택</div>' + (cams.length ? '' : '<div class="cp22-cam-picker-empty" role="status">연결된 카메라 없음</div>')
      + cams.map((d, i) => `<button type="button" class="custom-select-menu-item" role="option" data-id="${esc(d.deviceId)}" aria-selected="${d.deviceId === current}">${esc(cameraName(d.label) || `카메라 ${i + 1}`)}</button>`).join('');
    btn.parentElement.append(menu);
    btn.setAttribute('aria-expanded', 'true');
    const items = [...menu.querySelectorAll('[role=option]')];
    requestAnimationFrame(() => { if (!menu) return; menu.classList.remove('hidden'); (items.find(b => b.getAttribute('aria-selected') === 'true') || items[0] || menu).focus({preventScroll: true}); });
    menu.addEventListener('click', ev => { const b = ev.target.closest('[data-id]'); if (b) start(b.dataset.id); });
    menu.addEventListener('keydown', ev => {
      const i = items.indexOf(document.activeElement);
      if (ev.key === 'Escape') { ev.preventDefault(); close(true); }
      else if ((ev.key === 'ArrowDown' || ev.key === 'ArrowUp') && items.length) { ev.preventDefault(); items[(i + (ev.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus(); }
      else if (ev.key === 'Tab') close();
    });
    document.addEventListener('pointerdown', outside, true);
  };
  choose.onclick = () => void open(choose);
  if (live) {
    live.setAttribute('aria-haspopup', 'listbox');
    live.setAttribute('aria-expanded', 'false');
    live.addEventListener('click', e => { e.preventDefault(); e.stopImmediatePropagation(); void open(live); }, true);
  }
}
