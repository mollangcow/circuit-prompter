// A scan: a camera frame (or a photo a feature supplies), the circuit area cut
// out, the parts found by the AI, and the boxes tied to the plan's parts.
//
// Circuit area: the AI is asked only on a computer camera's first scan; the
// box is kept per camera and frame size and reused while they stay the same
// (a camera on a stand does not move). A phone photo is not cut: the person
// aimed the phone at the board.
import {findCircuit, findParts} from './scan-ai.js';
import {scanRect} from './scan-geometry.mjs';
import {prepareDetections, matchScan} from './part-match.mjs';

const PHONE_ID = 'cp22-phone';
const LOCATOR = {side: 1024, quality: 0.8};
const INFERENCE = {side: 1600, quality: 0.85};
const SNAPSHOT = {side: 1800, quality: 0.84};
const TEXT_CROP = '회로 영역을 찾고 크롭하는 중입니다...';
const TEXT_DETECT = 'AI가 부품을 인식 중입니다...';
const TEXT_HOLD = '인식이 완료될 때까지 촬영 방향을 유지해 주세요.';

function scaled(source, maxSide) {
  const long = Math.max(source.width, source.height);
  const scale = maxSide > 0 && long > maxSide ? maxSide / long : 1;
  const out = Object.assign(document.createElement('canvas'), {width: Math.max(1, Math.round(source.width * scale)), height: Math.max(1, Math.round(source.height * scale))});
  const g = out.getContext('2d');
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(source, 0, 0, out.width, out.height);
  return out;
}
const jpeg = (source, {side, quality}) => scaled(source, side).toDataURL('image/jpeg', quality);
const base64Of = dataUrl => String(dataUrl || '').split(',')[1] || '';
const kb = dataUrl => Math.round(String(dataUrl || '').length * 3 / 4 / 1024);

function cut(source, r) {
  const out = Object.assign(document.createElement('canvas'), {width: r.right - r.left, height: r.bottom - r.top});
  out.getContext('2d').drawImage(source, r.left, r.top, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

export function createScan(ctx) {
  const {app, el, view} = ctx;
  const cropBoxes = new Map();
  let scanning = false;
  const videoCamera = () => { const track = el.video.srcObject?.getVideoTracks?.()[0]; return track?.getSettings?.().deviceId || track?.label || ''; };

  // Loading overlay with its two lines (what is happening; hold the camera still).
  const loadingText = el.loading.querySelector('p');
  let holdLine = el.loading.querySelector('.cp22-scan-sub');
  if (!holdLine) {
    holdLine = Object.assign(document.createElement('p'), {className: 'cp22-scan-sub', textContent: TEXT_HOLD});
    el.loading.append(holdLine);
  }

  async function prepare(settings, source, phone) {
    const t0 = performance.now(), cameraId = videoCamera();
    const key = `${cameraId}|0|${source.width}x${source.height}`;
    let box = null, cropMode = 'none';
    if (!phone) {
      if (cropBoxes.has(key)) { box = cropBoxes.get(key); cropMode = 'reused'; }
      else {
        const locator = base64Of(jpeg(source, LOCATOR));
        box = (locator ? await findCircuit(settings, locator) : null)?.box || null;
        cropMode = 'ai';
        if (box) cropBoxes.set(key, box);
      }
    }
    let photo = source, rect;
    const r = box ? scanRect(source.width, source.height, box) : null;
    if (r) {
      photo = cut(source, r);
      rect = {x: r.left / source.width, y: r.top / source.height, w: (r.right - r.left) / source.width, h: (r.bottom - r.top) / source.height};
    }
    // Live tracking keeps the whole frame and where the photo was cut from it.
    try { app.hooks.onScanFrame?.(source, photo === source ? undefined : rect); } catch (error) { console.warn(error); }
    const inference = jpeg(photo, INFERENCE);
    return {
      inference, snapshot: jpeg(photo, SNAPSHOT), didCrop: photo !== source,
      clock: {start: t0, crop: Math.round(performance.now() - t0), cropped: photo !== source, cropMode: phone ? 'phone' : cropMode, detectKB: kb(inference)},
    };
  }

  // Find the parts on the photo and tie them to the plan.
  async function detect(settings, prepared, project) {
    const t0 = performance.now(), clock = prepared.clock;
    try {
      const raw = await findParts(settings, base64Of(prepared.inference));
      if (app.project() !== project) return false;
      const plan = app.parts.plan();
      view.setSnapshot(prepared.snapshot);
      view.toSnapshotMode();
      view.fit();
      if (plan) {
        const result = matchScan({plan, components: project.components, previousBoxes: project.detectedBoxes, detected: prepareDetections(raw, plan)});
        project.components = result.components;
        project.detectedBoxes = result.boxes;
        try {
          if (result.dropped.length) app.hooks.onScanDropped?.(result.dropped);
          app.hooks.onScanMatched?.(result.report);
        } catch (error) { console.warn(error); }
      } else {
        project.detectedBoxes = prepareDetections(raw, null);
        project.components = [];
      }
      el.overlay.innerHTML = '';
      ctx.boxes.render();
      const state = app.state();
      if (state) state.scanShot = true;
      app.save();
      return true;
    } finally {
      const detectMs = Math.round(performance.now() - t0);
      try {
        app.hooks.onScanTiming?.({crop_ms: clock?.crop ?? null, crop_mode: clock?.cropMode ?? null, detect_ms: detectMs,
          total_ms: clock ? Math.round(performance.now() - clock.start) : detectMs, cropped: clock?.cropped ?? null,
          detect_kb: clock?.detectKB ?? kb(prepared.inference), model: settings.model || ''});
      } catch (error) { console.warn(error); }
    }
  }

  // A scan of the live view, or of the canvas `app.camera.frameSource` resolves to
  // (read once: it is cleared when the scan starts; such a photo is not cut).
  async function scan() {
    const project = app.project();
    if (!project || scanning) return false;
    let settings;
    try { settings = app.requireKey(); } catch (error) { app.toast(error.message); return false; }
    const source = app.camera.frameSource;
    app.camera.frameSource = null;
    if (!source && !view.liveReady()) {
      app.toast('카메라가 꺼져 있거나 준비되지 않았습니다. "카메라 켜기"를 눌러주세요.', 2200);
      return false;
    }
    scanning = true;
    const oldText = loadingText?.textContent || '';
    el.loading.classList.remove('hidden');
    if (loadingText) loadingText.textContent = TEXT_CROP;
    el.overlay.innerHTML = '';
    app.emit('scan-start');
    let ok = false;
    try {
      const frame = source ? await source() : view.frame();
      const phone = !!source || videoCamera() === PHONE_ID;
      const prepared = await prepare(settings, frame, phone);
      if (loadingText) loadingText.textContent = TEXT_DETECT;
      ok = await detect(settings, prepared, project);
      // Before the loading overlay goes: live tracking takes this photo as its reference.
      if (ok && app.project() === project) app.hooks.snapshotCaptured?.();
      if (ok && prepared.didCrop) app.toast('회로 영역을 크롭한 원본 이미지로 저장했습니다.', 1800);
    } catch (error) {
      el.overlay.innerHTML = '';
      ctx.boxes.render();
      app.toast('스캔 중 오류 발생: ' + error.message);
    } finally {
      el.loading.classList.add('hidden');
      if (loadingText) loadingText.textContent = oldText;
      scanning = false;
      app.emit('scan-end', {ok});
    }
    return ok;
  }

  return {scan, scanning: () => scanning};
}
