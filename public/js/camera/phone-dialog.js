// 휴대폰 카메라 연결: the QR code for the phone, above the tool dock. The
// dialog polls the link; once the phone is there it closes and the phone
// becomes the camera.
import {qrSvg} from '../domain/qr.mjs';
import {anchorToDock} from '../assembly/dock-anchor.js';
import {startSession, phoneState, connectPhone} from './phone.js';

const wait = ms => new Promise(r => setTimeout(r, ms));
const LINK_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
// On the same Wi-Fi the phone also passes the self-signed certificate's warning.
const STEPS = ['휴대폰과 컴퓨터를 같은 Wi-Fi에 연결합니다.', '휴대폰 카메라로 QR 코드를 찍어 접속합니다.', '보안 경고가 나오면 고급(또는 세부사항 보기)을 눌러 계속 진행합니다.', '카메라 권한을 허용합니다.'];

export async function openPhoneDialog(app) {
  let session;
  try { session = await startSession(); } catch (e) { app.toast(e.message); return; }
  // Opens with the app's modal transition (fade and rise, .modal-backdrop.hidden);
  // the link is a 링크 복사 button, not shown as text; X closes.
  const modal = document.createElement('div');
  modal.className = 'modal-backdrop cp22-phone-backdrop hidden';
  modal.innerHTML = `<div class="modal glass-panel cp22-phone-modal" role="dialog" aria-modal="true" aria-labelledby="cp22-phone-title">
    <div class="modal-header"><h3 id="cp22-phone-title">휴대폰 카메라 연결</h3><button type="button" class="btn-close" data-close aria-label="닫기"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button></div>
    <div class="modal-body">
      <div class="cp22-phone-qr">${qrSvg(session.url, {label: '휴대폰 카메라 연결 QR 코드'})}</div>
      <ol class="cp22-phone-steps">${STEPS.map((t, i) => `<li><b aria-hidden="true">${i + 1}</b><span>${t}</span></li>`).join('')}</ol>
      <button type="button" class="btn cp22-phone-copy" data-button-size="l" data-copy>${LINK_ICON}<span>링크 복사</span></button>
    </div></div>`;
  document.body.append(modal);
  anchorToDock(modal, modal.querySelector('.cp22-phone-modal'));
  requestAnimationFrame(() => requestAnimationFrame(() => modal.classList.remove('hidden')));
  let open = true;
  const close = () => { if (!open) return; open = false; modal.classList.add('hidden'); setTimeout(() => modal.remove(), 240); };
  modal.querySelector('[data-close]').onclick = close;
  modal.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  modal.addEventListener('click', e => { if (e.target === modal) close(); });
  const copy = modal.querySelector('[data-copy]'), label = copy.querySelector('span');
  copy.onclick = async () => {
    try { await navigator.clipboard.writeText(session.url); }
    catch { void app.prompt?.({title: '링크', value: session.url, ok: '닫기'}); return; }
    label.textContent = '복사됨';
    clearTimeout(copy._t);
    copy._t = setTimeout(() => { label.textContent = '링크 복사'; }, 1500);
  };
  copy.focus({preventScroll: true});
  while (open) {
    await wait(800);
    const s = await phoneState();
    if (!open) break;
    if (s?.connected) { close(); await connectPhone(); break; }
  }
}
