// The camera side of 프로그래밍, around the camera core (js/camera): the
// computer camera picker and its gate, the phone link and its scan flow,
// live tracking of the part boxes, the camera's state classes, the centre
// notes, the scan hint, the stale-photo note, the x-ray layer, the camera
// intro popup, and the camera dock's own buttons (cameraDock, which the
// planning side's dock builds into its camera page).
//
// After a scan the camera goes live again (the phone's, paused since its
// shutter, or the computer's), the photo fading into the live view, and the
// boxes follow the circuit in it. A scan that failed leaves no photo: the
// phone's camera is only told to go on.
import {showTutorial} from '../tutorial/index.js';
import {deviceTests} from '../domain/device-test.mjs';
import {catalogById} from '../domain/catalog.mjs';
import {displayName} from '../domain/assembly-stages.mjs';
import {reviewSignature, reviewChange, layoutShift} from '../domain/review-changes.mjs';
import {reducedMotion} from '../ui/dom.js';
import {installPhoneCamera, PHONE_ID, phoneConnected, onPhoneChange, endPhone, resumePhone, onPhoneLive, setPhoneLive, setPhoneTest, setPhoneTrack, onPhoneCommand} from '../camera/phone.js';
import {openPhoneDialog} from '../camera/phone-dialog.js';
import {installCameraPicker} from '../camera/picker.js';
import {installLiveTrack} from '../camera/live-track-view.js';
import {installBoxMotion} from '../camera/box-motion.js';
import {ensureXray} from '../camera/xray.js';
import {TEST_LABELS} from './copy.js';

// Lines in the middle of the camera (the phone's own copy is in phone.html).
const CAM_WAIT = {
  aim: ['모든 부품이 점퍼선에 가려지지 않고 보이도록 각도를 맞춰 주세요.', '아두이노 보드는 찍지 않아도 됩니다.'],
  upload: ['진단 코드를 업로드 중입니다', '진단 코드가 적용될 때까지 촬영 방향을 유지해 주세요.'],
  // Every device of the circuit has its box and 진단 실행 waits.
  ready: ['부품을 모두 인식했습니다.', '진단 실행을 눌러 주세요.'],
  // The scan missed a device or found a part the circuit does not have (재스캔 in the dock).
  rescan: ['부품을 제대로 인식하지 못했습니다.', '각도를 바꿔 다시 스캔해 주세요.'],
};
// The circuit left the picture (the phone says the same, phone.html).
const TRACK_LOST_NOTE = '회로가 화면에서 벗어났습니다.\n스캔했을 때처럼 회로 전체가 보이도록 카메라를 맞춰 주세요.';
const SHOT_STALE_NOTE = '회로 구성이 변경되어 재촬영이 필요합니다.';
const PHONE_ICON = '<svg class="cp22-phone-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="6.5" y="2.5" width="11" height="19" rx="2.6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10.5 18.2h3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const SHOT_ICON = '<svg class="cp22-shot-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path fill-rule="evenodd" d="M9.2 4h5.6l1.6 2.2H20a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8.2a2 2 0 0 1 2-2h3.6zM12 8.8a4.2 4.2 0 1 0 0 8.4a4.2 4.2 0 1 0 0-8.4zM12 10.4a2.6 2.6 0 1 1 0 5.2a2.6 2.6 0 1 1 0-5.2z"/></svg>';
const UNDO_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>';
const CLOSE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
const wait = ms => new Promise(r => setTimeout(r, ms));

export function installCameraSide(v, {moveToStage = () => {}, runCode = () => {}, syncDock = () => {}} = {}) {
  const {app} = v;
  const vf = document.getElementById('viewfinder-container'), shot = document.getElementById('snapshot-preview');
  if (!vf || v.side) return v.side;
  const dockTest = () => document.querySelector('#cp22-dock .cp22-dock-test');
  const phoneLive = () => vf.classList.contains('cp22-phone-live');
  let scanDropped = null, scanFresh = false, lastSub = '', shotOnce = false, resuming = false, liveTrack = null;

  // ---- Scan results: which devices have no box, which boxes are not circuit parts.
  // The last scan missed a device of the circuit or found a part it does not have,
  // and nothing is diagnosed past it yet: 재스캔 instead of 진단 실행.
  const scanMismatch = (s = v.state()) => { const c = s?.scanCheck; return !!c && (c.missing?.length > 0 || c.extra?.length > 0) && !!s?.plan && ['run', 'resume'].includes(v.testMode()); };
  // Every input and output device has a box: tied to it, or an untied box named like it.
  function scanCoversCircuit(plan) {
    const ov = document.getElementById('bbox-overlay'), boxes = [...ov?.querySelectorAll(':scope>.bounding-box:not(.cp22-box-ghost)') || []], tests = plan ? deviceTests(plan).filter(t => t.kind) : [];
    if (!tests.length || !boxes.length) return false;
    const named = t => {
      const c = plan.components.find(x => x.id === t.id), names = [c && displayName(c), catalogById[t.type]?.name].filter(Boolean);
      return boxes.some(b => !b.dataset.part && names.includes((b.querySelector('.box-label-text')?.textContent || '').split(' · ')[0].trim()));
    };
    return tests.every(t => boxes.some(b => b.dataset.part === t.id) || named(t));
  }
  // 진단 실행 is the next step: the dock's button shows 진단 실행, can be pressed, and the scan found every device.
  function scanReady() {
    const b = dockTest(), s = v.state();
    return !!b && !b.hidden && !b.disabled && !b.dataset.up && !v.test && v.testMode() === 'run' && !!app.project()?.cp2?.scanShot && !scanMismatch(s) && scanCoversCircuit(s?.plan);
  }
  app.hooks.onScanDropped = names => { scanDropped = names; };
  app.hooks.onScanMatched = report => {
    const s = v.state(), io = new Set(deviceTests(s?.plan || {components: [], nets: []}).filter(t => t.kind).map(t => t.id));
    const plain = n => /resistor|저항/i.test(n) && !/photo|light|ldr|cds|variable|potentio|trim|조도|가변/i.test(n);
    if (s) { s.scanCheck = {missing: (report?.planOnly || []).filter(id => io.has(id)), extra: (scanDropped || []).filter(n => n && !plain(n))}; v.save(); }
    scanDropped = null;
  };

  // ---- Camera state classes.
  const syncCameraLive = () => { const video = app.camera?.video(); vf.classList.toggle('cp22-live', !!video && !!video.srcObject?.active && getComputedStyle(video).display !== 'none'); };
  // The photo in place of the x-ray (and its hint and tutorial) while it is shown.
  const syncShot = () => {
    const on = !!shot && !shot.classList.contains('hidden') && !!shot.getAttribute('src');
    vf.classList.toggle('cp22-has-shot', on);
    if (on) shotOnce = true;
  };
  if (shot) new MutationObserver(syncShot).observe(shot, {attributes: true, attributeFilter: ['class', 'src']});
  syncShot();
  { const video = app.camera?.video(); if (video) { for (const ev of ['playing', 'emptied', 'pause', 'ended', 'loadeddata']) video.addEventListener(ev, syncCameraLive); new MutationObserver(syncCameraLive).observe(video, {attributes: true, attributeFilter: ['class', 'style', 'hidden']}); } }
  // The computer's own cameras (not the phone's stand-in device).
  const countCameras = async () => { try { const ds = await navigator.mediaDevices?.enumerateDevices?.() || []; vf.classList.toggle('cp22-no-cam', !ds.some(d => d.kind === 'videoinput' && d.deviceId !== PHONE_ID)); } catch {} };

  // ---- The phone link.
  installPhoneCamera(app);
  const phoneText = () => phoneConnected() ? '연결 종료' : (vf.classList.contains('cp22-has-shot') && (shotOnce = true), shotOnce ? '재연결' : '휴대폰 카메라 연결');
  // 연결 종료 only while the phone is really there; a phone that went away
  // gets 휴대폰 카메라 연결 again, which opens a new link.
  function togglePhone() {
    if (!phoneConnected()) return void openPhoneDialog(app);
    if (phoneLive()) cancelLive();
    void endPhone();
  }
  const phoneButton = document.createElement('button');
  phoneButton.type = 'button';
  phoneButton.id = 'cp22-phone-connect';
  phoneButton.className = 'btn';
  phoneButton.innerHTML = `${PHONE_ICON}<span>휴대폰 카메라 연결</span>`;
  phoneButton.onclick = togglePhone;
  // Leave the live view: the phone pauses too when it was the camera.
  function cancelLive() {
    if (phoneLive()) void setPhoneLive(false);
    app.camera?.cancelLive();
  }
  // Back to the phone's live view: the photo and its boxes stay until the
  // phone's first fresh frame, then fade into the live view together.
  const photoGhost = () => {
    const media = document.getElementById('media-wrapper');
    if (!media) return null;
    const g = media.cloneNode(true);
    g.removeAttribute('id');
    for (const el of g.querySelectorAll('[id]')) el.removeAttribute('id');
    g.querySelector('video')?.remove();
    g.classList.add('cp22-photo-ghost');
    g.setAttribute('aria-hidden', 'true');
    const r = vf.getBoundingClientRect(), m = media.getBoundingClientRect();
    Object.assign(g.style, {position: 'absolute', left: (m.left - r.left) + 'px', top: (m.top - r.top) + 'px', width: m.width + 'px', height: m.height + 'px', margin: '0', transform: 'none', pointerEvents: 'none', zIndex: '20'});
    vf.append(g);
    return g;
  };
  const fadeGhost = ghost => {
    if (!ghost) return;
    if (reducedMotion()) ghost.remove();
    else ghost.animate([{opacity: 1}, {opacity: 0}], {duration: 320, easing: 'ease-out', fill: 'forwards'}).finished.then(() => ghost.remove(), () => ghost.remove());
    setTimeout(() => ghost.remove(), 600);
  };
  async function goLivePhone() {
    if (resuming) return;
    resuming = true;
    let ghost = null;
    try { await resumePhone({beforeShow: () => { ghost = photoGhost(); }}); }
    finally { resuming = false; fadeGhost(ghost); }
  }
  // 활성화 on the photo: the phone's camera goes live; 스캔 there takes the photo.
  async function liveFromPhoto() { if (!phoneConnected() || resuming) return; await goLivePhone(); }
  const backLive = async () => {
    syncCameraLive();
    if (!vf.classList.contains('cp22-has-shot') || vf.classList.contains('cp22-live')) { if (phoneConnected()) void setPhoneLive(true); return; }
    vf.classList.add('cp22-relive');
    try {
      if (phoneConnected()) await goLivePhone();
      else {
        const ghost = photoGhost();
        try { await app.camera?.goLive(); for (let i = 0; i < 30; i++) { syncCameraLive(); if (vf.classList.contains('cp22-live')) break; await wait(100); } }
        finally { fadeGhost(ghost); }
      }
    } finally { vf.classList.remove('cp22-relive'); }
  };
  app.on('scan-end', () => setTimeout(() => void backLive(), 0));
  const phoneLabel = () => {
    vf.classList.toggle('cp22-phone-linked', phoneConnected());
    phoneButton.querySelector('span').textContent = phoneText();
    const t = document.querySelector('#cp22-dock .cp22-dock-phone span');
    if (t) t.textContent = phoneText();
  };
  onPhoneChange(phoneLabel);
  phoneLabel();
  // The phone went away without 연결 종료: the live view ends, so the dock goes back.
  onPhoneChange(() => { if (!phoneConnected() && phoneLive()) cancelLive(); });
  onPhoneChange(() => syncDock());
  onPhoneLive(({live, by}) => {
    if (!live && by === 'stop' && phoneLive()) cancelLive();
    else if (live && by === 'phone' && !phoneLive()) void goLivePhone();
  });
  // The phone's dock buttons are this dock's buttons, pressed from there.
  onPhoneCommand(name => {
    if (name === 'run') { const r = document.querySelector('#cp22-dock .cp22-dock-run'); if (!r || r.disabled || r.dataset.run === 'up') return; void runCode(); return; }
    const b = dockTest(), reset = !!b?.classList.contains('is-reset');
    if (!['test', 'reset'].includes(name) || !b || b.disabled || b.hidden || (name === 'reset') !== reset) return;
    // The phone asked before sending 진단 초기화.
    if (name === 'reset') { if (v.testMode() === 'reset') v.resetTest('phone'); } else v.runTest('phone');
  });

  // ---- The computer camera, live tracking, the box motion.
  installCameraPicker(app, {phoneButton});
  void countCameras();
  navigator.mediaDevices?.addEventListener?.('devicechange', countCameras);
  liveTrack = installLiveTrack(app, {stale: () => vf.classList.contains('cp22-shot-stale'), lostNote: TRACK_LOST_NOTE});
  app.hooks.onScanFrame = (canvas, crop) => liveTrack.prepare(canvas, crop);
  installBoxMotion();
  // The parts under the cursor in the chat's part menu are marked on the camera (by component id).
  app.on('parts-focus', ids => {
    const want = new Set((ids || []).map(id => String(id || '').trim()).filter(Boolean));
    for (const box of document.querySelectorAll('#bbox-overlay .bounding-box')) box.classList.toggle('slash-component-focus', want.has(String(box.dataset.compId || '').trim()));
  });
  // A floating close button at the bottom centre of the camera (hidden in this layout; the dock has 되돌아가기).
  if (!vf.querySelector(':scope>.cp22-cam-close')) {
    const closeCam = document.createElement('button');
    closeCam.type = 'button';
    closeCam.className = 'cp22-cam-close';
    closeCam.setAttribute('aria-label', '닫기');
    closeCam.innerHTML = CLOSE_ICON;
    closeCam.onclick = () => moveToStage('assembly');
    vf.append(closeCam);
  }

  // ---- Centre note: the angle while live before the first scan, the upload,
  // 인식 불일치 and 인식 완료 (at the top, clear of the boxes). It gives way
  // to the circuit-lost note.
  const camNote = document.createElement('div');
  camNote.className = 'cp22-cam-note';
  camNote.setAttribute('role', 'status');
  camNote.setAttribute('aria-live', 'polite');
  vf.append(camNote);
  setInterval(() => {
    const lost = vf.classList.contains('cp22-live') && vf.classList.contains('cp22-tracking') && vf.classList.contains('cp22-track-lost');
    if (lost) { camNote.classList.remove('is-on'); return; }
    const scanning = !!app.camera?.scanning(), up = !!dockTest()?.dataset.up,
      aim = vf.classList.contains('cp22-live') && !app.project()?.cp2?.scanShot && !!vf.offsetParent,
      rescan = !scanning && !up && !aim && !!vf.offsetParent && !v.test && scanMismatch(),
      ready = !scanning && !up && !aim && !rescan && !!vf.offsetParent && scanReady(),
      text = scanning ? '' : up ? CAM_WAIT.upload : aim ? CAM_WAIT.aim : rescan ? CAM_WAIT.rescan : ready ? CAM_WAIT.ready : '';
    if (text) { camNote.innerHTML = text.map((l, i) => i ? `<small>${l}</small>` : `<b>${l}</b>`).join(''); camNote.classList.toggle('is-top', ready || rescan); }
    camNote.classList.toggle('is-on', !!text);
  }, 300);

  // ---- The phone's own dock and boxes, sent while a phone is connected: the
  // 진단 button's state, which of 스캔 and 진단 실행 the live dock shows, the
  // run button's state, where the diagnosis stands for the camera, and the
  // photo's boxes to follow.
  setInterval(() => {
    if (!phoneConnected()) return;
    const b = dockTest();
    setPhoneTest(!b ? '' : b.dataset.up ? 'up' : b.classList.contains('is-stop') ? 'running' : b.disabled ? '' : b.classList.contains('is-reset') ? 'reset' : 'ready');
    const sb = document.querySelector('#cp22-dock .cp22-dock-shoot'), one = !sb ? '' : sb.hidden ? 'test' : 'scan';
    const rb = document.querySelector('#cp22-dock .cp22-dock-run'), run = !rb ? '' : rb.dataset.run === 'up' ? 'up' : rb.dataset.run === 'on' ? (rb.disabled ? 'off' : 'on') : rb.disabled ? 'off' : 'ready';
    const shotOn = !!app.project()?.cp2?.scanShot, t = liveTrack?.share?.() || null, phase = v.ledPhase() || '', more = ['resume', 'restart'].includes(v.testMode());
    // The phone blurs its view while this page recognises a scan or the diagnosis code goes up.
    const busy = app.camera?.scanning() ? 'scan' : b?.dataset.up ? 'upload' : '';
    const ready = !busy && !phase && scanReady(), rescan = !busy && !phase && !v.test && scanMismatch();
    setPhoneTrack((shotOn ? '1' : '0') + (phase ? phase[0] : '-') + (more ? 'r' : '-') + (ready ? 'y' : '-') + (rescan ? 'x' : '-') + run + '.' + one + '.' + busy + '.' + (t ? t.key : ''),
      () => ({shot: shotOn, phase, run, one, busy, ready, rescan, testLabel: more ? TEST_LABELS.resume : TEST_LABELS.run, ref: t?.ref || null, boxes: t?.boxes || []}));
  }, 400);

  // ---- The stale photo: a photo taken before the circuit's parts, connections
  // or pins changed (or its parts moved a lot) no longer shows the circuit to
  // diagnose. A line asks for a new photo and 진단 실행 stays off.
  function shotStale(s = v.state()) {
    if (!s?.plan || !s.shotPlan || !app.camera?.snapshot()) return false;
    const now = reviewSignature(s.plan), c = reviewChange(s.shotPlan, now);
    return c === 'circuit' || c === 'pins' || (c === 'layout' && layoutShift(s.shotPlan, now) === 'big');
  }
  function syncShotStale(s = v.state()) {
    const stale = shotStale(s);
    let note = vf.querySelector(':scope>.cp22-shot-stale-note');
    if (stale && !note) { note = document.createElement('p'); note.className = 'cp22-shot-stale-note'; note.setAttribute('role', 'status'); note.textContent = SHOT_STALE_NOTE; vf.append(note); }
    if (!stale) note?.remove();
    if (vf.classList.contains('cp22-shot-stale') !== stale) { vf.classList.toggle('cp22-shot-stale', stale); v.syncDockTest(); }
  }
  // Over the x-ray: a hint shown until its X is pressed, never again after that (s.scanHint).
  function syncScanHint(s) {
    let hint = vf.querySelector(':scope>.cp22-scan-hint');
    if (s.scanHint === false) { hint?.remove(); return; }
    if (hint) return;
    hint = document.createElement('div');
    hint.className = 'cp22-drag-hint cp22-scan-hint';
    hint.setAttribute('role', 'note');
    hint.innerHTML = '<span>카메라로 회로를 스캔해 진단하고 실행할 수 있습니다.</span><button type="button" class="cp22-drag-hint-close" aria-label="안내 닫기"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>';
    const still = reducedMotion();
    hint.querySelector('button').onclick = () => {
      const close = () => { s.scanHint = false; v.save(); hint.remove(); };
      if (still) return close();
      hint.querySelector('button').disabled = true;
      hint.animate([{opacity: 1, transform: 'translateX(-50%)'}, {opacity: 0, transform: 'translate(-50%,-4px)'}], {duration: 160, easing: 'ease-in', fill: 'forwards'}).onfinish = close;
      setTimeout(() => { if (hint.isConnected) close(); }, 220);
    };
    vf.append(hint);
    if (!still) hint.animate([{opacity: 0, transform: 'translate(-50%,-4px)'}, {opacity: 1, transform: 'translateX(-50%)'}], {duration: 220, easing: 'cubic-bezier(.2,.8,.2,1)'});
  }
  // On every render in 프로그래밍 and when a stage motion lets go.
  function syncCameraSide() {
    const s = v.state();
    syncShot();
    syncCameraLive();
    if (!s?.plan) return;
    syncScanHint(s);
    syncShotStale(s);
    ensureXray(app, v.designBoard);
  }
  // A scan's photo now shows this circuit: live tracking takes its frame as the reference.
  function onSnapshot() { liveTrack?.commit(); syncShotStale(); }

  // The first time the camera panel opens in a project (the planning side
  // calls this on coming into 프로그래밍 from an earlier stage). Closed, the
  // USB port is checked next: 연결 확인 필요 opens when there is none.
  function showCameraIntro() {
    const s = v.state();
    if (!s || s.camIntroSeen || document.querySelector('.cp-tutorial')) return;
    s.camIntroSeen = true;
    v.save();
    void showTutorial('diagnosis').then(() => v.hwCheck('intro'));
  }

  // ---- The camera dock's own buttons (the planning side builds the page and
  // appends 진단 실행 and 동작 코드 실행 itself).
  // 스캔 in the live view (재스캔 after a mismatch), 활성화 on the photo.
  const shootLabel = live => live ? (scanMismatch() ? '재스캔' : '스캔') : '활성화';
  const cameraDock = {
    // 'live' | 'shot:0|1' | 'idle:0|1' (with a phone connected or not).
    sub() {
      const sub = vf.classList.contains('cp22-live') || vf.classList.contains('cp22-relive') ? 'live' : vf.classList.contains('cp22-has-shot') ? 'shot:' + (phoneConnected() ? 1 : 0) : 'idle:' + (phoneConnected() ? 1 : 0);
      if (vf.classList.contains('cp22-has-shot')) shotOnce = true;
      // Into the live view: back on a photo just recognised (cp22-relive), the
      // scan is fresh; any other way in, it is to be done (a running diagnosis keeps its button).
      if (sub === 'live' && lastSub !== 'live') scanFresh = vf.classList.contains('cp22-relive') || v.testMode() === 'stop';
      lastSub = sub;
      return sub;
    },
    build(page, {live, back}) {
      const mk = (cls, label, icon, fn, {variant, text} = {}) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn cp22-dock-' + cls;
        b.dataset.buttonSize = 'xl';
        if (variant) b.dataset.buttonVariant = variant;
        b.innerHTML = text ? `${icon || ''}<span>${label}</span>` : icon;
        if (!text) { b.setAttribute('aria-label', label); b.title = label; }
        b.onclick = fn;
        return b;
      };
      // 연결 종료 in Danger red; 휴대폰 카메라 연결 and 재연결 in dark gray.
      const phone = () => {
        const b = mk('phone', phoneText(), PHONE_ICON, togglePhone, {variant: phoneConnected() ? 'danger' : '', text: true});
        b.classList.add(phoneText() === '휴대폰 카메라 연결' ? 'is-long' : 'is-mid');
        if (!phoneConnected()) b.classList.add('is-dark');
        return b;
      };
      // The camera goes live first, and only 스캔 takes the photo and recognises it.
      const shoot = () => mk('shoot', shootLabel(live), SHOT_ICON, () => live ? void app.camera?.scan() : void liveFromPhoto(), {text: true});
      if (live) page.append(mk('cancel', '취소', '', cancelLive, {variant: 'tertiary', text: true}), shoot());
      else page.append(mk('close', '되돌아가기', UNDO_ICON, back, {variant: 'tertiary'}), phone(), shoot());
    },
    // One button for the circuit while live: 스캔 until a scan finished in this
    // live view, then 진단 실행 in its place (진단 중지 while it runs). On the
    // photo: 활성화 with a phone, and 진단 초기화 / 진단 재시작 where they stand.
    sync(page) {
      const shootBtn = page?.querySelector(':scope>.cp22-dock-shoot'), test = page?.querySelector(':scope>.cp22-dock-test');
      if (!shootBtn || !test) return;
      const m = v.testMode(), live = !!page.querySelector(':scope>.cp22-dock-cancel'), bad = scanMismatch();
      const showTest = m === 'stop' || !!test.dataset.up || (bad ? false : live ? scanFresh && m !== 'reset' : m === 'reset' || m === 'restart');
      const showShoot = m !== 'stop' && (live ? !showTest : phoneConnected() && m !== 'restart');
      const label = shootBtn.querySelector(':scope>span'), want = shootLabel(live);
      if (label && label.textContent !== want) label.textContent = want;
      if (shootBtn.hidden !== !showShoot) shootBtn.hidden = !showShoot;
      if (test.hidden !== !showTest) test.hidden = !showTest;
      // 스캔 in Primary until the circuit was scanned once (재스캔 too: it is the
      // next step), then dark gray; 활성화 dark gray. Both the middle length.
      const primary = live && (!app.project()?.cp2?.scanShot || bad);
      shootBtn.classList.toggle('btn-primary', primary);
      shootBtn.classList.add('is-mid');
      shootBtn.classList.toggle('is-dark', !primary);
    },
  };

  v.side = {cancelLive, liveFromPhoto, togglePhone, phoneText, scanMismatch, scanReady};
  Object.assign(v, {syncCameraSide, onSnapshot, showCameraIntro, cameraDock});
  syncCameraSide();
  return v.side;
}
