// A phone on the same Wi-Fi as the camera. The phone page (public/phone.html,
// served over HTTPS by the server's phone listener) sends a live view and, on
// its shutter, one full-size photo. Here the phone joins the camera list as
// one more camera: its frames are drawn on a canvas whose stream stands in for
// a webcam's (so the viewfinder, the x-ray and the scan work as they do), and
// a photo from the phone is scanned at once (app.camera.frameSource).
//
// Two states: a link is open (the QR code's session), and the phone is really
// there (its frames or polls keep coming, the server's "connected").
// The phone sends its picture already turned and cut to 4:3 as its viewfinder
// shows it, so it is shown as it comes.
const wait = ms => new Promise(r => setTimeout(r, ms));
const getJson = path => fetch(path, {cache: 'no-store'}).then(r => r.ok ? r.json() : null);
const postJson = (path, body) => fetch(path, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body || {}), cache: 'no-store'});

export const PHONE_ID = 'cp22-phone';
export const PHONE_LABEL = '휴대폰 카메라';

let app = null, active = false, present = false, photoSeq = 0, photoLoop = false;
let stateLoop = false, lastLive = null, sentTest = null, lastCmd = null, sentTrack = null, trackOff = false;
const tracks = new Set(), listeners = new Set(), liveListeners = new Set(), cmdListeners = new Set();

export const phoneActive = () => active;
export const phoneConnected = () => active && present;
export function onPhoneChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
// {live, by}: the phone paused (by 'photo' or 'stop') or went live again ('phone').
export function onPhoneLive(fn) { liveListeners.add(fn); return () => liveListeners.delete(fn); }
// A press on the phone's dock: 'test', 'reset' or 'run'.
export function onPhoneCommand(fn) { cmdListeners.add(fn); return () => cmdListeners.delete(fn); }
const notify = () => { for (const fn of listeners) try { fn(phoneConnected()); } catch {} };
const setActive = on => { if (active === on) return; active = on; if (!on) present = false; if (on) void watchState(); notify(); };
const setPresent = on => { if (present === on) return; present = on; notify(); };

const wantsPhone = c => { const id = c?.video?.deviceId; return id === PHONE_ID || id?.exact === PHONE_ID || id?.ideal === PHONE_ID || (Array.isArray(id?.exact) && id.exact.includes(PHONE_ID)); };
export const isPhoneRequest = c => wantsPhone(c);
const phoneLive = () => [...tracks].some(t => t.readyState === 'live');

// Adds the phone to navigator.mediaDevices while a link is open, and restores
// a link opened before this page was (re)loaded.
export function installPhoneCamera(theApp) {
  app = theApp;
  const md = navigator.mediaDevices;
  if (!md || md.__cpPhone) return;
  md.__cpPhone = true;
  const enumerate = md.enumerateDevices.bind(md), getUserMedia = md.getUserMedia.bind(md);
  md.enumerateDevices = async () => {
    const list = await enumerate();
    return active ? [...list, {deviceId: PHONE_ID, groupId: PHONE_ID, kind: 'videoinput', label: PHONE_LABEL, toJSON() { return {deviceId: PHONE_ID, kind: 'videoinput', label: PHONE_LABEL}; }}] : list;
  };
  md.getUserMedia = c => wantsPhone(c) ? phoneStream() : getUserMedia(c);
  // If its phone is still sending, the camera panel shows it again at once.
  getJson('/api/phone/state').then(s => {
    if (!s?.active) return;
    photoSeq = s.photoSeq;
    lastLive = s.live ?? null;
    setActive(true);
    void watchPhotos();
    if (s.connected && s.live !== false) void resumeWhenReady();
  }).catch(() => {});
}

// The phone's frames on a canvas; its stream is what the camera shows and captures.
function phoneStream() {
  if (!active) return Promise.reject(Object.assign(new Error('휴대폰이 연결되어 있지 않습니다.'), {name: 'NotFoundError'}));
  // 4:3 from the start, like the frames the phone sends.
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 960;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const stream = canvas.captureStream(30), track = stream.getVideoTracks()[0];
  // Cameras are told apart by the track's device id.
  const settings = track.getSettings.bind(track);
  track.getSettings = () => ({...settings(), deviceId: PHONE_ID});
  try { Object.defineProperty(track, 'label', {value: PHONE_LABEL}); } catch {}
  tracks.add(track);
  void pump(canvas, ctx, track);
  return Promise.resolve(stream);
}
async function pump(canvas, ctx, track) {
  let seq = 0;
  while (track.readyState === 'live' && active) {
    try {
      const r = await fetch('/api/phone/frame?after=' + seq, {cache: 'no-store'});
      if (r.status !== 200) continue;
      seq = +r.headers.get('X-Seq') || seq + 1;
      const bmp = await createImageBitmap(await r.blob());
      if (canvas.width !== bmp.width || canvas.height !== bmp.height) { canvas.width = bmp.width; canvas.height = bmp.height; }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(bmp, 0, 0);
      bmp.close?.();
    } catch { await wait(600); }
  }
  tracks.delete(track);
}

// Photos from the phone's shutter: a scan of that photo, as if the computer's
// own scan had been pressed with the phone as camera.
async function watchPhotos() {
  if (photoLoop) return;
  photoLoop = true;
  while (active) {
    try {
      const r = await fetch('/api/phone/photo?after=' + photoSeq, {cache: 'no-store'});
      if (r.status !== 200) continue;
      photoSeq = +r.headers.get('X-Seq') || photoSeq + 1;
      await scanPhoto(await r.blob());
    } catch { await wait(1000); }
  }
  photoLoop = false;
}
async function scanPhoto(blob) {
  // (Both: the phone holds its view after its shutter until told to go on.)
  if (!phoneLive()) { app?.toast('프로그래밍 탭에서 휴대폰 카메라를 켠 뒤 촬영합니다.'); void setPhoneLive(true); return; }
  if (app?.camera?.scanning()) { app.toast('회로를 인식하는 중입니다.'); void setPhoneLive(true); return; }
  const bmp = await createImageBitmap(blob), canvas = document.createElement('canvas');
  canvas.width = bmp.width;
  canvas.height = bmp.height;
  canvas.getContext('2d').drawImage(bmp, 0, 0);
  bmp.close?.();
  // The next scan reads this photo instead of the live view (and does not crop it).
  app.camera.frameSource = async () => canvas;
  await app.camera.scan();
}

// Turn the phone on as the camera (the same path as 카메라 활성화).
async function usePhone() {
  await app?.camera?.devices();
  app?.camera?.select(PHONE_ID);
  await app?.camera?.goLive();
}

// A new session: the server's QR URL; the phone becomes the camera once it is there (phone-dialog.js).
export async function startSession() {
  const r = await fetch('/api/phone/session', {method: 'POST', cache: 'no-store'});
  const session = await r.json();
  if (!r.ok || !session.ok) throw new Error(session.error || '휴대폰 연결을 준비하지 못했습니다.');
  photoSeq = session.photoSeq;
  setActive(true);
  void watchPhotos();
  return session;
}
export const phoneState = () => getJson('/api/phone/state').catch(() => null);
export const connectPhone = () => usePhone();

// The computer's side of the live flag: on when the computer goes live with the phone, off on 취소.
export async function setPhoneLive(on) { lastLive = !!on; await postJson('/api/phone/live', {on: !!on}).catch(() => {}); }
// The phone's dock shows the computer's 진단 button state ('' off, ready, up, running, reset).
export function setPhoneTest(value) {
  if (!active || value === sentTest) return;
  sentTest = value;
  postJson('/api/phone/test', {state: value}).then(r => { if (!r.ok && sentTest === value) sentTest = null; }).catch(() => { if (sentTest === value) sentTest = null; });
}
// The parts found on the circuit photo, sent once per change (sig names the
// data; data() builds it only when it is sent).
export function setPhoneTrack(sig, data) {
  if (!active || trackOff || sig === sentTrack) return;
  sentTrack = sig;
  postJson('/api/phone/track', {sig, data: data()}).then(r => { if (r.status === 404) trackOff = true; else if (!r.ok && sentTrack === sig) sentTrack = null; }).catch(() => { if (sentTrack === sig) sentTrack = null; });
}

// While a link is open its state is checked every second: an end on the
// phone, whether the phone is still there, a press on its dock, and the phone
// pausing or going live by itself.
async function watchState() {
  if (stateLoop) return;
  stateLoop = true;
  sentTest = null;
  lastCmd = null;
  sentTrack = null;
  while (active) {
    const s = await phoneState();
    if (!active) break;
    if (s && !s.active) { stopPhone(); break; }
    if (s) {
      setPresent(!!s.connected);
      // What the server holds differs from what was sent (a new link): sent again.
      if (typeof s.test === 'string' && sentTest !== null && s.test !== sentTest) sentTest = null;
      if (typeof s.trackSig === 'string' && sentTrack !== null && s.trackSig !== sentTrack) sentTrack = null;
      // A press on the phone since the last look (the first look only takes the count).
      if (typeof s.cmdSeq === 'number') { if (lastCmd !== null && s.cmdSeq > lastCmd && s.cmd) for (const fn of cmdListeners) try { fn(s.cmd); } catch {} lastCmd = s.cmdSeq; }
      if (typeof s.live === 'boolean' && s.live !== lastLive) {
        const by = s.liveBy || '';
        lastLive = s.live;
        if (by !== 'computer') for (const fn of liveListeners) try { fn({live: s.live, by}); } catch {}
      }
    }
    await wait(1000);
  }
  stateLoop = false;
}
// Stop showing the phone: its frames end (the camera sees its track end).
function stopPhone() { setActive(false); for (const t of tracks) try { t.stop(); } catch {} }
// 연결 종료 on the computer.
export async function endPhone() {
  await fetch('/api/phone/end', {method: 'POST', cache: 'no-store'}).catch(() => {});
  stopPhone();
}

// Back to the phone's live view: the phone's camera on again, and the live
// view only once its first fresh frame is here, so the photo (and its boxes)
// stays until then. `beforeShow` runs right before.
const frameSeqNow = () => phoneState().then(s => s?.frameSeq ?? 0);
export async function resumePhone({beforeShow} = {}) {
  const from = await frameSeqNow();
  await setPhoneLive(true);
  for (let t = 0; t < 40 && active; t++) { if (await frameSeqNow() > from) break; await wait(250); }
  if (!active) return;
  try { beforeShow?.(); } catch {}
  await usePhone();
}

// After a reload: once the app is up, back to the phone's live view (unless a
// camera already runs or the phone went away meanwhile).
async function resumeWhenReady() {
  for (let i = 0; i < 40 && !app?.camera; i++) await wait(250);
  await wait(600);
  if (!active || app?.camera?.video()?.srcObject?.active) return;
  await usePhone();
}
