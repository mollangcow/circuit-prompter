// LEDs judged from the camera during the diagnosis. Everything measures the
// LED's box at the place it has now in the live view (the boxes follow the
// circuit, camera/live-track-view.js); nothing is measured while the circuit
// is out of view.
// - ledWatch: about twenty times a second each unjudged LED's box brightness
//   is sampled; once it went up and down with the board's drive the LED passes
//   (led-blink.mjs). An RGB LED passes when all three colours did.
// - cameraCheck: for the focused plain LED, one frame at each brightness step,
//   close-ups sent to the vision model (led-vision.mjs); only a clear pass is
//   written, three tries at most, then 실패 and the failure popup.
// - scanLedPins: before an LED fails, each spare pin is driven alone while the
//   box is measured; the pin that lights it is where it is plugged in.
import {deviceTests, sparePins, ledCycleMs} from '../domain/device-test.mjs';
import {ledSteps, stepReport, mixed, ledVisionPrompt, ledVisionSchema, judgeLedVision} from '../domain/led-vision.mjs';
import {blinkLevel, judgeBlink, rgbPassed} from '../domain/led-blink.mjs';
import {litPin} from '../domain/pin-mixup.mjs';
import * as serial from './serial.js';

// A frame is taken this long into a brightness step (the phone's frames arrive late).
const LED_SETTLE_MS = 900;
// Measurements (about 22 a second while in view, so about 20 s) before an RGB
// LED not seen in all three colours fails.
const RGB_GIVE_UP = 450;
const N = 36;
const wait = ms => new Promise(r => setTimeout(r, ms));

export function installLedCheck(v) {
  const vf = () => document.getElementById('viewfinder-container');
  const overlay = () => document.getElementById('bbox-overlay');
  const tracked = () => { const c = vf()?.classList; return !!c?.contains('cp22-tracking') && !c.contains('cp22-track-lost'); };
  const boxOf = id => [...overlay()?.querySelectorAll(':scope>.bounding-box:not(.cp22-box-ghost)') || []].find(e => e.dataset.part === id);
  const fractions = el => ['left', 'top', 'width', 'height'].map(k => parseFloat(el.style[k]) / 100);
  // The square measured around an LED's box (its box, a little larger, is the
  // middle third); near the picture's edge a smaller square. null when too small.
  const square = (b, W, H) => {
    const size = Math.max(b[2] * W, b[3] * H), cx = (b[0] + b[2] / 2) * W, cy = (b[1] + b[3] / 2) * H, side = Math.min(3.6 * size, 2 * Math.min(cx, cy, W - cx, H - cy));
    return side < 6 || side < 1.8 * size ? null : {x: cx - side / 2, y: cy - side / 2, side};
  };

  // An LED's box brightness in the live view now (blinkLevel b), or null when it is not measurable.
  function ledLevel(dt) {
    const video = v.liveVideo();
    if (!video || !tracked()) return null;
    const el = boxOf(dt.id);
    if (!el) return null;
    const b = fractions(el);
    if (!b.every(Number.isFinite)) return null;
    const q = square(b, video.videoWidth, video.videoHeight);
    if (!q) return null;
    const c = v.pinCanvas ||= Object.assign(document.createElement('canvas'), {width: N, height: N}), ctx = c.getContext('2d', {willReadFrequently: true});
    try { ctx.drawImage(video, q.x, q.y, q.side, q.side, 0, 0, N, N); return blinkLevel(ctx.getImageData(0, 0, N, N).data, N).b; } catch { return null; }
  }

  async function scanLedPins(plan, ids) {
    const t = v.test, port = t?.port, spare = sparePins(plan).digital, leds = deviceTests(plan).filter(dt => dt.kind === 'led' && ids.includes(dt.id));
    if (!t || !port || !spare.length || !leds.length || leds.every(dt => v.ledLevel(dt) === null)) return;
    const send = message => serial.write(port, message, {signal: t.controller.signal});
    const sample = async n => {
      const out = Object.fromEntries(leds.map(dt => [dt.id, []]));
      for (let i = 0; i < n; i++) { for (const dt of leds) { const l = v.ledLevel(dt); if (l !== null) out[dt.id].push(l); } await wait(60); }
      return out;
    };
    try {
      await send('P.');
      await wait(300);
      const base = await sample(6), levels = Object.fromEntries(leds.map(dt => [dt.id, {}]));
      for (const p of spare) {
        if (v.test !== t || t.status !== 'running') return;
        await send('P' + p.slice(1) + '.');
        await wait(250);
        const got = await sample(5);
        for (const dt of leds) levels[dt.id][p] = got[dt.id];
      }
      for (const dt of leds) { const hit = litPin(levels[dt.id], base[dt.id]); if (hit) v.tellPin(plan, {id: dt.id, expected: 'D' + dt.pin, found: hit.pin, how: 'camera'}); }
    } finally { if (v.test === t) await send('P.').catch(() => {}); }
  }

  function ledWatch(plan) {
    const t = v.test, video = v.liveVideo(), record = v.testRecord();
    if (!t || t.status !== 'running' || !video || !record) return;
    const now = Date.now();
    if (now - (t.watchAt || 0) < 45) return;
    const step = Math.min(200, now - (t.watchAt || now));
    t.watchAt = now;
    t.watchFrom ||= now;
    // How long the circuit was in view while LEDs were left to judge (for the failure cause).
    const view = t.view ||= {seen: 0, tracked: 0, ms: 0}, open = v.ledPending()?.length > 0;
    if (open) view.seen++;
    if (!tracked()) return;
    t.inViewAt = now;
    if (open) { view.tracked++; view.ms += step; }
    const c = v.watchCanvas ||= Object.assign(document.createElement('canvas'), {width: N, height: N}), ctx = c.getContext('2d', {willReadFrequently: true});
    let changed = false;
    for (const dt of deviceTests(plan)) {
      if (!['led', 'rgb'].includes(dt.kind) || !t.outputs.includes(dt.id) || record.results[dt.id]) continue;
      const value = (t.values[dt.id] || []).at(-1), el = boxOf(dt.id);
      if (!el || !Number.isFinite(value)) continue;
      const b = fractions(el);
      if (!b.every(Number.isFinite)) continue;
      const q = square(b, video.videoWidth, video.videoHeight);
      if (!q) continue;
      // RGB: each colour judged on its own, as an LED (its own channel standing
      // out while it is lit); the RGB LED passes once all three have.
      if (dt.kind === 'rgb') {
        let px;
        try { ctx.drawImage(video, q.x, q.y, q.side, q.side, 0, 0, N, N); px = ctx.getImageData(0, 0, N, N).data; } catch { continue; }
        const best = ((t.rgbBest ||= {})[dt.id] ||= [null, null, null]), seen = (t.rgbSeen ||= {});
        seen[dt.id] = (seen[dt.id] || 0) + 1;
        for (let k = 0; k < 3; k++) {
          const list = ((t.watch ||= {})[dt.id + ':' + k] ||= []);
          list.push({at: now, drive: value === k + 1 ? 1 : value === 0 ? 0 : null, ...blinkLevel(px, N, k)});
          while (list.length && now - list[0].at > 20000) list.shift();
          if (list.length % 5 === 0) best[k] = judgeBlink(list);
        }
        if (rgbPassed(best)) { record.results[dt.id] = 'pass'; v.logLine(dt.id, '작동'); changed = true; }
        else if (seen[dt.id] >= RGB_GIVE_UP) { record.results[dt.id] = 'fail'; v.logLine(dt.id, '작동오류'); changed = true; v.failPopup(true, [dt.id]); }
        continue;
      }
      let level;
      try { ctx.drawImage(video, q.x, q.y, q.side, q.side, 0, 0, N, N); level = blinkLevel(ctx.getImageData(0, 0, N, N).data, N); } catch { continue; }
      const drive = value === stepReport(dt, 9) ? 1 : value === 0 ? 0 : null, list = ((t.watch ||= {})[dt.id] ||= []);
      list.push({at: now, drive, ...level});
      // A close-up of the LED driven on and off, every few seconds, for the failure popup's AI.
      if (drive !== null) {
        const snaps = (t.snaps ||= {})[dt.id] ||= {}, k = drive ? 'on' : 'off';
        if (!snaps[k] || now - snaps[k].at > 3000) {
          try {
            const sc = v.snapCanvas ||= Object.assign(document.createElement('canvas'), {width: 384, height: 384});
            sc.getContext('2d').drawImage(video, q.x, q.y, q.side, q.side, 0, 0, 384, 384);
            snaps[k] = {at: now, data: sc.toDataURL('image/jpeg', .82).split(',')[1]};
          } catch {}
        }
      }
      while (list.length && now - list[0].at > 20000) list.shift();
      if (list.length % 5) continue;
      const r = judgeBlink(list);
      if (!r.pass) continue;
      record.results[dt.id] = 'pass';
      v.logLine(dt.id, '작동');
      delete t.cam?.[dt.id];
      changed = true;
    }
    if (changed) v.save();
  }

  // The sketch drives the LEDs in slow steps, one LED at a time. A frame is
  // taken once the reports have shown the same step for LED_SETTLE_MS: one with
  // every LED off, and one of the LED at each of its lit steps, each kept with
  // where the LEDs' boxes were in it. The model gets close-ups of the LED in a
  // mixed order. The card shows how many frames are taken (밝기 확인 중 2/4).
  async function cameraCheck(plan) {
    const t = v.test;
    if (!t || t.status !== 'running' || t.vision || (t.visionTries || 0) >= 3 || !v.liveVideo()) return;
    const results = () => v.testRecord()?.results || {}, focus = v.focusDevice(plan)?.id, leds = deviceTests(plan).filter(x => x.kind === 'led' && !results()[x.id] && t.outputs.includes(x.id) && x.id === focus);
    if (!leds.length) return;
    const all = deviceTests(plan).filter(x => x.kind === 'led' && t.outputs.includes(x.id));
    t.vision = true;
    t.visionTries = (t.visionTries || 0) + 1;
    const signal = t.controller.signal;
    const boxNow = id => {
      if (!vf()?.classList.contains('cp22-tracking')) return null;
      const el = boxOf(id);
      if (!el) return null;
      const b = fractions(el), cx = b[0] + b[2] / 2, cy = b[1] + b[3] / 2;
      return b.every(Number.isFinite) && cx > 0 && cx < 1 && cy > 0 && cy < 1 ? b : null;
    };
    const grab = video => {
      const k = Math.min(1, 1600 / video.videoWidth), c = document.createElement('canvas');
      c.width = Math.round(video.videoWidth * k);
      c.height = Math.round(video.videoHeight * k);
      c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
      return {c, boxes: Object.fromEntries(all.map(x => [x.id, boxNow(x.id)]))};
    };
    const cut = (shot, id) => {
      const c = shot.c, b = shot.boxes[id], out = document.createElement('canvas');
      if (b) {
        const side = Math.min(c.width, c.height, Math.max(200, 3 * Math.max(b[2] * c.width, b[3] * c.height))), x = Math.max(0, Math.min(c.width - side, (b[0] + b[2] / 2) * c.width - side / 2)), y = Math.max(0, Math.min(c.height - side, (b[1] + b[3] / 2) * c.height - side / 2));
        out.width = out.height = 512;
        out.getContext('2d').drawImage(c, x, y, side, side, 0, 0, 512, 512);
      } else {
        const k = Math.min(1, 960 / c.width);
        out.width = Math.round(c.width * k);
        out.height = Math.round(c.height * k);
        out.getContext('2d').drawImage(c, 0, 0, out.width, out.height);
      }
      return out.toDataURL('image/jpeg', .85).split(',')[1];
    };
    const last = id => (t.values[id] || []).at(-1), lit = {}, sent = new Set(), jobs = [], verdicts = {};
    let off = null, sig = '', since = 0, taken = '';
    t.cam ||= {};
    for (const dt of leds) { lit[dt.id] = new Map(); t.cam[dt.id] = {got: 0, need: ledSteps(dt).length}; }
    const count = () => { for (const dt of leds) if (t.cam[dt.id]) t.cam[dt.id].got = Math.min(t.cam[dt.id].need, (off ? 1 : 0) + lit[dt.id].size); };
    const ask = dt => {
      const digits = ledSteps(dt), frames = digits.map(d => cut(d ? lit[dt.id].get(stepReport(dt, d)) : off, dt.id)), order = mixed(digits.length);
      sent.add(dt.id);
      jobs.push(v.ai(ledVisionPrompt(dt.type, digits.length), ledVisionSchema(digits.length), order.map(i => frames[i]), signal, {quiet: true}).then(raw => {
        const verdict = judgeLedVision(raw, order.map(i => digits[i]));
        verdicts[dt.id] = verdict;
        (t.verdicts ||= {})[dt.id] = verdict;
        const record = v.testRecord();
        if (verdict !== 'pass' || signal.aborted || !record || record.results[dt.id]) return;
        record.results[dt.id] = 'pass';
        v.logLine(dt.id, '작동');
        v.save();
        v.renderTest();
      }).catch(() => {}));
    };
    // Three rounds of every LED's turn at most.
    for (const end = Date.now() + 3 * ledCycleMs(all.length) + 2000; Date.now() < end && !signal.aborted && sent.size < leds.length; await wait(60)) {
      const values = all.map(x => last(x.id));
      if (values.some(x => !Number.isFinite(x))) continue;
      const now = Date.now(), key = values.join(',');
      if (key !== sig) { sig = key; since = now; continue; }
      if (now - since < LED_SETTLE_MS || taken === key + '@' + since) continue;
      const on = all.filter((x, i) => values[i] > 0);
      if (on.length > 1) continue;
      const video = v.liveVideo();
      if (!video) break;
      // The circuit is out of view: this step is taken on a later round.
      if (vf()?.classList.contains('cp22-track-lost')) continue;
      taken = key + '@' + since;
      if (!on.length) off = grab(video);
      else if (lit[on[0].id] && !results()[on[0].id]) lit[on[0].id].set(values[all.indexOf(on[0])], grab(video));
      count();
      for (const dt of leds) if (!sent.has(dt.id) && off && ledSteps(dt).every(d => !d || lit[dt.id].has(stepReport(dt, d)))) { if (results()[dt.id]) sent.add(dt.id); else ask(dt); }
    }
    await Promise.all(jobs);
    if (v.test !== t) return;
    // Not judged 정상 (the camera went away, the frames were not all taken, or
    // the answer was not clear): tried again, three times in all; after the
    // last try the LED is 실패 and the popup asks what it really did.
    const again = leds.some(dt => !results()[dt.id]) && t.visionTries < 3 && !signal.aborted;
    if (again) t.vision = false;
    else if (!signal.aborted) {
      const record = v.testRecord(), failed = [];
      for (const dt of leds) {
        delete t.cam[dt.id];
        if (!record || record.results[dt.id]) continue;
        record.results[dt.id] = 'fail';
        v.logLine(dt.id, '작동오류');
        failed.push(dt.id);
      }
      if (failed.length) { v.save(); v.failPopup(true, failed); }
    }
    for (const dt of leds) if (results()[dt.id]) delete t.cam[dt.id];
    v.renderTest();
  }

  Object.assign(v, {ledLevel, scanLedPins, ledWatch, cameraCheck});
}
