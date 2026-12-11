// Live tracking, the screen side: after a scan the camera goes live again,
// and the part boxes found on the photo follow the circuit in the live view
// (live-track.mjs measures the movement, no AI per frame).
//
// The photo's frame (the reference) is kept small and gray, per project, so a
// reload still tracks. The boxes are the camera's own (.bounding-box in
// #bbox-overlay, placed in % of the photo): only their place and size are
// changed, about ten times a second, and eased towards it on every frame.
import {TRACK_W, IDENTITY, gray, createTracker, moveBox, easeM} from './live-track.mjs';

const KEY = id => 'cp_track_' + id, SHAPE = kind => 'cp_live_shape_' + kind;
const TICK_MS = 100, LOST_TICKS = 6, OUT_TICKS = 4;
// A short name of a text (not a secret): tells one photo or set of boxes from another.
const stamp = text => { let h = 5381; for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0; return h.toString(36) + text.length.toString(36); };
const pack = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)); return btoa(s); };
const unpack = text => { const s = atob(text), out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i); return out; };

export function installLiveTrack(app, {stale = () => false, lostNote = ''} = {}) {
  const vf = document.getElementById('viewfinder-container'), overlay = document.getElementById('bbox-overlay'), video = app.camera?.video() || document.getElementById('webcam');
  if (!vf || !overlay || !video) return {prepare() {}, commit() {}, share() { return null; }, get on() { return false; }};
  const projectId = () => app.project()?.id;
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', {willReadFrequently: true});
  const home = new WeakMap();
  let ref = null, pending = null, m = IDENTITY, target = null, on = false, misses = 0, outs = 0, lastRender = 0, missing = null;
  // Shown in the middle of the live view while the boxes are lost (cp22-track-lost).
  if (lostNote && !vf.querySelector(':scope>.cp22-track-note')) {
    const note = document.createElement('p');
    note.className = 'cp22-track-note';
    note.setAttribute('role', 'status');
    note.textContent = lostNote;
    vf.append(note);
  }
  const grab = (src, w, h) => { canvas.width = w; canvas.height = h; ctx.drawImage(src, 0, 0, w, h); return gray(ctx.getImageData(0, 0, w, h).data, w, h); };
  // g: the photo's gray frame as text (what is stored, and what the phone gets).
  const build = (id, w, h, crop, pixels, g) => ({id, w, h, crop, g, stamp: stamp(g), tracker: createTracker(pixels, w, h)});
  function load(id) {
    if (missing === id) return null;
    try {
      const d = JSON.parse(localStorage.getItem(KEY(id)) || 'null');
      if (d?.g && d.w === TRACK_W && d.h > 0) { const px = unpack(d.g); if (px.length === d.w * d.h) return build(id, d.w, d.h, d.crop || {x: 0, y: 0, w: 1, h: 1}, px, d.g); }
    } catch {}
    missing = id;
    return null;
  }
  // The frame a scan is about to send (the whole camera frame) and where the
  // photo was cut from it ({x,y,w,h} as fractions). Kept only once the scan
  // found the parts (commit).
  function prepare(source, crop) {
    pending = null;
    const id = projectId();
    if (!id || !source?.width || !source.height) return;
    // Cut from the frame at a place that could not be worked out: the boxes cannot be followed.
    if (crop === null) { pending = {id, drop: true}; return; }
    try { const w = TRACK_W, h = Math.max(16, Math.round(w * source.height / source.width)); pending = {id, w, h, crop: crop || {x: 0, y: 0, w: 1, h: 1}, pixels: grab(source, w, h)}; } catch {}
  }
  function commit() {
    const p = pending;
    pending = null;
    if (!p || p.id !== projectId()) return;
    if (p.drop) { ref = null; missing = p.id; try { localStorage.removeItem(KEY(p.id)); } catch {} return; }
    const g = pack(p.pixels);
    ref = build(p.id, p.w, p.h, p.crop, p.pixels, g);
    m = IDENTITY;
    target = null;
    misses = 0;
    missing = null;
    try { localStorage.setItem(KEY(p.id), JSON.stringify({w: p.w, h: p.h, crop: p.crop, g})); } catch {}
  }
  const boxes = () => overlay.querySelectorAll(':scope>.bounding-box:not(.cp22-box-ghost)');
  const media = document.getElementById('media-wrapper');
  let lastFit = 0;
  // The live view is what shows now (the class alone lags a cancel by a moment).
  const liveNow = () => vf.classList.contains('cp22-live') && !video.classList.contains('hidden');
  const pct = x => (x * 100).toFixed(2) + '%';
  // Each box from its place on the photo to its place in the live frame.
  function place() {
    // Boxes drawn for the photo (취소) stay where the photo has them.
    if (!on || !ref || !liveNow()) return 1;
    let all = 0, inside = 0;
    for (const el of boxes()) {
      let b = home.get(el);
      if (!b) { b = ['left', 'top', 'width', 'height'].map(k => parseFloat(el.style[k]) / 100); if (b.some(x => !isFinite(x))) continue; home.set(el, b); }
      const [l, t, w, h] = moveBox(b, ref.crop, m, ref.w, ref.h);
      el.style.left = pct(l);
      el.style.top = pct(t);
      el.style.width = pct(w);
      el.style.height = pct(h);
      const cx = l + w / 2, cy = t + h / 2;
      all++;
      if (cx > 0 && cx < 1 && cy > 0 && cy < 1) inside++;
    }
    // The share of the boxes whose middle is in the picture.
    return all ? inside / all : 1;
  }
  function set(next) {
    // The class can be put back by a view change's motion: keep it in step.
    if (on === next) { if (vf.classList.contains('cp22-tracking') !== on) vf.classList.toggle('cp22-tracking', on); if (!on) vf.classList.remove('cp22-track-lost'); return; }
    on = next;
    vf.classList.toggle('cp22-tracking', on);
    if (!on) {
      vf.classList.remove('cp22-track-lost');
      misses = 0;
      outs = 0;
      // Back on the photo (취소), each box returns to its place on the photo.
      for (const el of boxes()) { const b = home.get(el); if (b) ['left', 'top', 'width', 'height'].forEach((k, i) => { el.style[k] = pct(b[i]); }); }
      // Still live with nothing to follow (the circuit changed): no boxes over the live view.
      if (vf.classList.contains('cp22-live')) overlay.replaceChildren();
    }
  }
  // The shape of each camera's picture as last seen live (the phone's is 4:3),
  // so a photo of another shape is known before the camera is live again
  // (cp22-shot-shape: 진단 실행 stays off).
  function shapeCheck(live) {
    const kind = vf.classList.contains('cp22-phone-linked') ? 'phone' : 'cam';
    let shape = null;
    if (live && video.videoWidth && video.videoHeight) {
      shape = video.videoWidth / video.videoHeight;
      try { if (localStorage.getItem(SHAPE(kind)) !== shape.toFixed(4)) localStorage.setItem(SHAPE(kind), shape.toFixed(4)); } catch {}
    } else {
      try { shape = +localStorage.getItem(SHAPE(kind)) || null; } catch {}
      if (!shape && kind === 'phone') shape = 4 / 3;
    }
    const bad = !!ref && !!shape && Math.abs(shape - ref.w / ref.h) >= .04 * ref.w / ref.h;
    if (vf.classList.contains('cp22-shot-shape') !== bad) vf.classList.toggle('cp22-shot-shape', bad);
  }
  function tick() {
    const id = projectId();
    if (ref && ref.id !== id) { ref = null; m = IDENTITY; target = null; }
    if (!ref && id) ref = load(id);
    shapeCheck(liveNow() && video.videoWidth > 0);
    const live = liveNow() && video.videoWidth > 0 && !!vf.offsetWidth;
    if (!ref || !live || stale()) { set(false); return; }
    // A photo of another shape than the camera's picture cannot be followed:
    // nothing to follow (no boxes); a new scan makes a photo of the right shape.
    if (Math.abs(video.videoWidth / video.videoHeight - ref.w / ref.h) >= .04 * ref.w / ref.h) { set(false); return; }
    // The live view starts with no boxes (the camera clears them): draw them again.
    if (!boxes().length) {
      const now = performance.now();
      if (now - lastRender < 1000) { if (!on) return; }
      else { lastRender = now; const was = on; on = true; try { app.boxes?.render(); } catch {} on = was; }
      if (!boxes().length) { set(false); return; }
    }
    set(true);
    if (document.visibilityState !== 'visible') return;
    // The boxes are placed in % of the picture's frame, so the frame has to
    // have the live picture's shape: laid out again when it does not.
    if (media?.offsetHeight) {
      const shape = media.offsetWidth / media.offsetHeight, want = video.videoWidth / video.videoHeight, now = performance.now();
      if (Math.abs(shape - want) > .03 * want && now - lastFit > 1000) { lastFit = now; try { app.camera?.fit(); } catch {} }
    }
    let ok = false;
    // Found again after being lost: straight to the new place, not eased from the old one.
    try { const r = ref.tracker.step(grab(video, ref.w, ref.h)); ok = r.ok; if (ok) { const to = r.show || r.m; if (misses >= LOST_TICKS || !target) m = to; target = to; } } catch {}
    misses = ok ? 0 : misses + 1;
    // Out of view: the circuit is not found, or fewer than half of the boxes
    // are in the picture. The boxes hide and the warning shows until it is back.
    outs = place() < .5 ? outs + 1 : 0;
    vf.classList.toggle('cp22-track-lost', misses >= LOST_TICKS || outs >= OUT_TICKS);
  }
  // A redraw while tracking (a box marked, a part registered) lands where the circuit is now.
  app.on('boxes-drawn', () => { place(); });
  setInterval(tick, TICK_MS);
  // The measurement comes ten times a second; the boxes move toward it on every screen frame.
  let lastFrame = 0;
  const frame = now => {
    requestAnimationFrame(frame);
    const dt = Math.min(100, now - lastFrame);
    lastFrame = now;
    if (!on || !ref || !target || m === target || document.visibilityState !== 'visible') return;
    const next = easeM(m, target, ref.w, dt);
    if (next !== m) { m = next; place(); }
  };
  requestAnimationFrame(frame);
  // What the phone needs to draw and follow the same boxes by itself: the
  // photo's gray frame and each box's place on the photo, its label, whether
  // its part passed, whether the camera is still observing it, and its value.
  // null when there is nothing to follow; key changes when any of it does.
  function share() {
    const id = projectId();
    if (!ref || ref.id !== id || stale()) return null;
    const moving = on && liveNow(), out = [];
    for (const el of boxes()) {
      let b = home.get(el);
      // Not yet placed for the live view: the box still stands where the photo has it.
      if (!b && !moving) { b = ['left', 'top', 'width', 'height'].map(k => parseFloat(el.style[k]) / 100); if (b.some(x => !isFinite(x))) b = null; }
      if (!b) continue;
      const value = el.querySelector(':scope>.cp22-box-value')?.textContent.trim();
      out.push({b: b.map(x => Math.round(x * 1e4) / 1e4), label: (el.querySelector('.box-label-text') || el.querySelector('.box-label'))?.textContent.trim() || '', kind: el.classList.contains('cp22-box-pass') ? 'pass' : el.classList.contains('box-registered') ? 'part' : '', ...(el.classList.contains('cp22-box-busy') ? {busy: true} : {}), ...(value ? {value} : {})});
    }
    return {key: ref.stamp + '.' + stamp(JSON.stringify(out)), ref: {w: ref.w, h: ref.h, crop: ref.crop, g: ref.g}, boxes: out};
  }
  return {prepare, commit, share, get on() { return on; }};
}
