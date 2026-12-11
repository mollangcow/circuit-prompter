// The camera panel: live view or photo (#webcam / #snapshot-preview), the
// scan choice card, and the cover fit of #media-wrapper (the picture fills
// the panel, cut above and below or at the sides; the boxes hug the wrapper).
import {createStream} from './stream.js';
import {createScanChoice} from './scan-choice.js';

const isDataUrl = value => /^data:image\//i.test(String(value || '').trim());
const STARTUP_REFITS = [60, 180, 420, 900];

export function createViewfinder(ctx) {
  const {app, el} = ctx;
  let poweredOff = true, canReturn = false, refitFrame = 0;

  const stream = createStream({
    video: el.video,
    toast: (text, ms) => app.toast(text, ms),
    onReady: () => fit(),
    onRefused: () => { poweredOff = true; },
    onActiveRemoved: () => {
      poweredOff = true;
      if (snapshot()) { toSnapshotMode(); el.overlay.innerHTML = ''; ctx.boxes.render(); }
      else el.video.classList.add('hidden');
    },
  });

  const snapshot = () => { const value = el.shot.getAttribute('src') || ''; return isDataUrl(value) ? value : ''; };
  const snapshotVisible = () => !el.shot.classList.contains('hidden') && !!snapshot();
  const liveVisible = () => !el.video.classList.contains('hidden');
  const clearSnapshot = () => { el.shot.removeAttribute('src'); el.shot.classList.add('hidden'); };
  const clearBoxes = () => { el.overlay.innerHTML = ''; };

  const choice = createScanChoice(ctx, {
    refreshDevices: () => stream.refresh(),
    onDevices: fn => stream.onDevices(fn),
    select: id => stream.select(id),
    goLive: () => goLive(),
    cancel: () => cancelChoice(),
  });

  // Size #media-wrapper so the picture covers the panel.
  function fit() {
    const cw = el.container.clientWidth, ch = el.container.clientHeight;
    if (!cw || !ch) return;
    const photo = snapshotVisible() && el.shot.naturalWidth > 0 && el.shot.naturalHeight > 0;
    const srcW = photo ? el.shot.naturalWidth : el.video.videoWidth, srcH = photo ? el.shot.naturalHeight : el.video.videoHeight;
    if (!srcW || !srcH) {
      el.wrapper.style.width = `${cw}px`;
      el.wrapper.style.height = `${ch}px`;
    } else {
      const scale = Math.max(cw / srcW, ch / srcH);
      el.wrapper.style.width = `${Math.max(1, Math.floor(srcW * scale))}px`;
      el.wrapper.style.height = `${Math.max(1, Math.floor(srcH * scale))}px`;
    }
    ctx.boxes?.scheduleLabels();
  }

  // Fit on the next frame and redraw the boxes for the new size.
  function refit() {
    cancelAnimationFrame(refitFrame);
    refitFrame = requestAnimationFrame(() => {
      refitFrame = 0;
      fit();
      if (!(app.project()?.detectedBoxes || []).length) return;
      if (!liveVisible() && el.shot.classList.contains('hidden')) return;
      clearBoxes();
      ctx.boxes.render();
    });
  }

  // Show the photo (if any) with the camera stopped.
  function toSnapshotMode() {
    stream.stop();
    poweredOff = true;
    canReturn = false;
    if (!snapshot()) { clearSnapshot(); el.video.classList.add('hidden'); clearBoxes(); return; }
    choice.hide();
    el.shot.classList.remove('hidden');
    el.video.classList.add('hidden');
  }

  // The scan choice card: 'initial' empties the camera panel, 'new' opens over the photo.
  function showChoice(mode = 'initial', options = {}) {
    choice.show(mode, options);
    if (mode === 'initial') {
      stream.stop();
      poweredOff = true;
      clearSnapshot();
      el.video.classList.add('hidden');
      clearBoxes();
      el.wrapper.style.width = '100%';
      el.wrapper.style.height = '100%';
    } else if (snapshot()) {
      el.shot.classList.remove('hidden');
      el.video.classList.add('hidden');
      clearBoxes();
      ctx.boxes.render();
    }
    fit();
  }

  function cancelChoice() {
    choice.hide();
    if (snapshot()) {
      el.shot.classList.remove('hidden');
      el.video.classList.add('hidden');
      clearBoxes();
      ctx.boxes.render();
    }
    fit();
  }

  // Live view with the chosen camera (the photo stays to come back to).
  async function resume({force = false} = {}) {
    choice.hide();
    if (poweredOff && !force) { fit(); return; }
    poweredOff = false;
    if (!stream.ready()) {
      const opened = await stream.open(stream.selected() || null, () => !poweredOff);
      if (!opened && (poweredOff || !stream.live())) { fit(); return; }
    }
    canReturn = snapshotVisible();
    el.shot.classList.add('hidden');
    el.video.classList.remove('hidden');
    clearBoxes();
    fit();
  }

  async function goLive() {
    await stream.refresh();
    choice.hide();
    await resume({force: true});
  }

  // Leave the live view: back to the photo it came from, or to the empty camera.
  function cancelLive() {
    const back = canReturn && !!snapshot();
    stream.stop();
    poweredOff = true;
    canReturn = false;
    if (back) { toSnapshotMode(); clearBoxes(); ctx.boxes.render(); return; }
    el.shot.classList.add('hidden');
    el.video.classList.add('hidden');
    clearBoxes();
    showChoice('initial');
    fit();
  }

  // Start the camera (a given one, else the default) and resolve with the playing video.
  async function start(deviceId) {
    poweredOff = false;
    if (deviceId || !stream.live()) {
      const opened = await stream.open(deviceId || null, () => !poweredOff);
      if (!opened) throw Error('카메라 권한과 연결을 확인한 뒤 다시 켜 주세요.');
    }
    const video = el.video;
    if (!video.srcObject) throw Error('카메라를 연결해 주세요.');
    await video.play();
    if (video.readyState < 2) await new Promise((resolve, reject) => {
      const done = () => { clearTimeout(timer); resolve(); };
      const timer = setTimeout(() => { video.removeEventListener('loadeddata', done); reject(Error('카메라 영상을 받지 못했습니다. 다시 켜 주세요.')); }, 8000);
      video.addEventListener('loadeddata', done, {once: true});
    });
    el.shot.classList.add('hidden');
    video.classList.remove('hidden');
    choice.hide();
    refit();
    return video;
  }

  function stop() { stream.stop(); poweredOff = true; }

  // The current video frame at full size.
  function frame() {
    const w = el.video.videoWidth || 0, h = el.video.videoHeight || 0;
    if (!w || !h) throw new Error('카메라 프레임을 아직 읽을 수 없습니다.');
    const canvas = Object.assign(document.createElement('canvas'), {width: w, height: h});
    canvas.getContext('2d').drawImage(el.video, 0, 0, w, h);
    return canvas;
  }

  // A full-size frame (JPEG .92) and a copy at most 1280 px wide for analysis (JPEG .84).
  async function captureRaw() {
    const video = await start(), canvas = Object.assign(document.createElement('canvas'), {width: video.videoWidth, height: video.videoHeight});
    canvas.getContext('2d').drawImage(video, 0, 0);
    const scale = Math.min(1, 1280 / canvas.width);
    const analysis = Object.assign(document.createElement('canvas'), {width: Math.round(canvas.width * scale), height: Math.round(canvas.height * scale)});
    analysis.getContext('2d').drawImage(canvas, 0, 0, analysis.width, analysis.height);
    return {dataUrl: canvas.toDataURL('image/jpeg', 0.92), analysisDataUrl: analysis.toDataURL('image/jpeg', 0.84), at: Date.now()};
  }

  // Show a photo (the project keeps it); an empty value only clears the shown photo.
  function setSnapshot(url) {
    if (!isDataUrl(url)) { clearSnapshot(); fit(); return false; }
    el.shot.setAttribute('src', url);
    el.shot.classList.remove('hidden');
    el.video.classList.add('hidden');
    const project = app.project();
    if (project) project.snapshotDataUrl = url;
    refit();
    return true;
  }

  // Switch to another camera; a running live view moves to it at once.
  function select(deviceId) {
    stream.select(deviceId);
    if (!poweredOff && stream.live()) void stream.open(stream.selected() || null, () => !poweredOff);
  }

  // The camera panel for the project just opened. A photo the person did not
  // take (handed over from the assembly) is not shown: the camera starts empty.
  function applyProject(project) {
    if (!project) {
      clearSnapshot();
      el.video.classList.add('hidden');
      clearBoxes();
      choice.hide();
      stop();
      return;
    }
    if (isDataUrl(project.snapshotDataUrl)) {
      el.shot.setAttribute('src', project.snapshotDataUrl);
      toSnapshotMode();
      clearBoxes();
      ctx.boxes.render();
    } else showChoice('initial');
    if (project.cp2?.plan && !project.cp2.scanShot && snapshotVisible()) showChoice('initial');
  }

  function bind() {
    for (const media of [el.shot, el.video]) {
      media.setAttribute('draggable', 'false');
      media.addEventListener('dragstart', event => event.preventDefault());
    }
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => refit());
      [document.querySelector('.main-container'), document.querySelector('.workspace-section'), document.querySelector('.workspace-body'), el.container]
        .forEach(node => node && observer.observe(node));
    }
    window.addEventListener('resize', () => refit());
    window.addEventListener('load', () => refit());
    el.shot.addEventListener('load', () => refit());
    // A new stream size, or the panel growing between 2:1 and 4:3.
    el.video.addEventListener('resize', () => fit());
    el.container.addEventListener('transitionend', event => { if (event.target === el.container && event.propertyName === 'height') fit(); });
    stream.watchDevices();
    void stream.refresh();
    fit();
    refit();
    STARTUP_REFITS.forEach(ms => setTimeout(refit, ms));
  }

  return {
    stream, bind, fit, refit, frame, start, stop, captureRaw, setSnapshot, select, applyProject,
    showChoice, cancelChoice, goLive, cancelLive, toSnapshotMode,
    snapshot,
    scanPhoto: () => (snapshotVisible() && snapshot()) || '',
    live: () => liveVisible() && stream.live(),
    liveReady: () => !poweredOff && stream.ready(),
    showingMedia: () => snapshotVisible() || liveVisible(),
    choiceVisible: () => choice.visible(),
    clearBoxes,
  };
}
