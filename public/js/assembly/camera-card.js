// The camera card between 조립 and 프로그래밍: the camera grows out of its
// dock button (at the bottom centre of the board panel) to the whole panel,
// which has the camera's size and place, and shrinks back into it. It plays
// over 조립, so the board stays behind the camera the whole time: the step
// panel slides down while a copy of the diagnosis panel slides up in its
// place (and back the other way). Pure motion; no logic.
//
// The card's path is computed frame by frame: its centre travels from the
// button to the middle of the panel ahead of its size (position eases out,
// size eases in), so the card lifts off the bottom on its way up and opens
// out as it arrives. u runs from 0 (button) to 1 (panel).
import {layoutKey} from '../domain/assembly-state.mjs';
import {reducedMotion} from '../ui/dom.js';
import {viewfinderCorners} from '../camera/xray.js';

const T = 480;
const EASE = 'cubic-bezier(.22,.8,.28,1)';
const wait = ms => new Promise(r => setTimeout(r, ms));

export function installCameraCard(v) {
  const {app} = v;

  // The card at rest, in the board panel's box: measured when it shows, else
  // the camera button where the dock holds it now, else where the CSS puts it.
  function restCard(W, H) {
    const b = v.handleBox;
    if (b) return b;
    const top = v.root?.querySelector('.cp22-top'), btn = v._dockPage?.querySelector('.cp22-cam-drop-btn');
    if (top && btn && !btn.hidden && btn.isConnected) {
      const t = btn.getBoundingClientRect(), p = top.getBoundingClientRect();
      if (t.width && p.width) { const c = getComputedStyle(btn); return {x: t.left - p.left - top.clientLeft, y: t.top - p.top - top.clientTop, w: t.width, h: t.height, W, H, rl: parseFloat(c.borderTopLeftRadius), rr: parseFloat(c.borderTopRightRadius)}; }
    }
    const d = v.dockHandle;
    if (d) return d;
    const w = 262, h = 56;
    return {x: (W - w) / 2, y: H - 95, w, h, W, H};
  }
  function cardRect(u, W, H) {
    const c = restCard(W, H), p = 1 - Math.pow(1 - u, 2), g = Math.pow(u, 1.5), x0 = c.x + c.w / 2, y0 = c.y + c.h / 2;
    const cx = x0 + (W / 2 - x0) * p, cy = y0 + (H / 2 - y0) * p, cw = c.w + (W - c.w) * g, ch = c.h + (H - c.h) * g, cap = Math.min(28, c.h / 2), l0 = Math.min(cap, c.rl ?? cap), r0 = Math.min(cap, c.rr ?? cap);
    // The corners start as the camera button's own and end as the panel's 28px.
    return {top: cy - ch / 2, left: cx - cw / 2, cw, ch, rl: l0 + (28 - l0) * g, rr: r0 + (28 - r0) * g};
  }
  // Keyframes over time: the path walked with a strong ease-in-out, forwards
  // opening and backwards closing. The x-ray inside is shifted back so it
  // stays put on the panel.
  function cardFrames(W, H, open, move = null) {
    const N = 40, box = [], xray = [], label = [], io = t => t < .5 ? 8 * t ** 4 : 1 - Math.pow(-2 * t + 2, 4) / 2, px = n => n.toFixed(2) + 'px';
    for (let i = 0; i <= N; i++) {
      const t = i / N, k = io(t), u = open ? k : 1 - k, r = cardRect(u, W, H), g = Math.pow(u, 1.5);
      box.push({offset: t, top: px(r.top), left: px(r.left), width: px(r.cw), height: px(r.ch), borderRadius: `${px(r.rl)} ${px(r.rr)} ${px(r.rr)} ${px(r.rl)}`});
      const q = 1 - g;
      xray.push({offset: t, transform: move ? `translate(${px(-r.left + move.dx * q)},${px(-r.top + move.dy * q)}) scale(${(1 + (move.s - 1) * q).toFixed(4)})` : `translate(${px(-r.left)},${px(-r.top)})`});
      label.push({offset: t, opacity: open ? Math.max(0, 1 - t / .3) : Math.max(0, Math.min(1, (t - .55) / .35))});
    }
    return {box, xray, label};
  }
  // Where the 조립 board draws the circuit in the panel, from layout offsets
  // (the panel may still be moving or scaling while the camera closes).
  function boardInset(top) {
    const board = top.querySelector('.cp22-board'), fallback = '28px max(28px,calc((100% - (100cqw - 34px) * .76) / 2)) 120px';
    if (!board?.offsetWidth) return fallback;
    const pane = board.offsetParent;
    if (!pane || pane.offsetParent !== top) return fallback;
    const cs = getComputedStyle(board), n = x => parseFloat(x) || 0, px = x => Math.max(0, x).toFixed(2) + 'px';
    const t = pane.offsetTop + pane.clientTop + n(cs.top), l = pane.offsetLeft + pane.clientLeft + n(cs.left), r = top.clientWidth - pane.offsetLeft - pane.offsetWidth + pane.clientLeft + n(cs.right), b = top.clientHeight - pane.offsetTop - pane.offsetHeight + pane.clientTop + n(cs.bottom);
    return `${px(t)} ${px(r)} ${px(b)} ${px(l)}`;
  }
  function boardInsetNums(top) {
    const s = boardInset(top), n = s.split(' ').map(parseFloat);
    return n.length === 4 && n.every(Number.isFinite) && !/calc|max/.test(s) ? n : null;
  }
  // The camera's own size in 프로그래밍: the 2:1 strip with a panel under it,
  // the right column's rest on a wide window, otherwise the whole height.
  function camTarget() {
    const p = document.querySelector('.workspace-viewfinder-pane'), pr = p?.getBoundingClientRect(), R = v.root, cw = pr?.width || R.clientWidth, ch = pr?.height || R.clientHeight;
    if (v.panelView()) {
      const sec = document.querySelector('.workspace-section'), side = parseFloat(getComputedStyle(sec || document.body).getPropertyValue('--cp22-side-w')) || Math.min(560, cw * .34);
      if (matchMedia('(min-width: 1001px)').matches && sec?.classList.contains('cp2-workspace') && !sec.classList.contains('cp2-chat-only')) return {W: Math.max(0, cw - side - 16), H: ch};
      const w = Math.min(cw, (ch - 272) * 2);
      return {W: w, H: w / 2};
    }
    return {W: Math.min(cw, 2 * ch), H: ch};
  }
  // The camera's x-ray inset (diagnosis.css .cp22-xray) for a camera W wide, as [top,right,bottom,left].
  function camXrayInset(W) {
    const cq = document.querySelector('.workspace-viewfinder-pane')?.getBoundingClientRect().width || v.root.clientWidth, side = Math.max(28, (W - (cq - 34) * .76) / 2);
    return [28, side, 120, side];
  }

  // The circuit as an x-ray (the empty camera's picture), drawn once per
  // circuit and cloned, so a transition never waits for the drawing.
  function xray() {
    const s = v.state(), key = layoutKey(s?.plan);
    if (v.xrayKey !== key || !v.xrayBox) {
      v.xrayBox = v.designBoard?.() || null;
      if (v.xrayBox) viewfinderCorners(v.xrayBox);
      v.xrayKey = key;
    }
    if (!v.xrayBox) return null;
    const w = document.createElement('div');
    w.className = 'cp22-xray';
    w.append(v.xrayBox.cloneNode(true));
    return w;
  }

  // A still copy of the diagnosis panel in the step panel's place (no ids, not focusable).
  function testGhost() {
    if (!v.testPane) v.showTests(document.querySelector('.workspace-viewfinder-pane>.viewfinder-container'));
    const p = v.testPane;
    if (!p || !v.root) return null;
    const g = p.cloneNode(true);
    for (const el of g.querySelectorAll('[id]')) el.removeAttribute('id');
    g.classList.add('cp22-test-ghost');
    g.inert = true;
    for (const m of g.querySelectorAll('.custom-select-menu,select')) m.remove();
    g.setAttribute('aria-hidden', 'true');
    const top = v.root.querySelector('.cp22-top');
    // The top panel sits 1px out (margin -1px): 11 lands on the real pane.
    if (top) g.style.top = (top.offsetTop + top.offsetHeight + 11) + 'px';
    v.root.append(g);
    return g;
  }
  function clearCover() {
    v.root?.querySelector('.cp22-cam-cover')?.remove();
    for (const g of v.root?.querySelectorAll('.cp22-test-ghost') || []) g.remove();
    const gp = v.root?.querySelector('.cp22-guide-pane');
    for (const an of gp?.getAnimations() || []) an.cancel();
    v.root?.classList.remove('is-phasing', 'is-carding');
  }
  const endSlide = () => { for (const an of v.testPane?.getAnimations() || []) an.cancel(); };

  // The card: the x-ray, or once a photo was taken the photo with copies of
  // its scan boxes (laid like the camera lays the photo), the button's label
  // and the camera's bottom gradient.
  function coverPanel(measure = true) {
    const top = v.root?.querySelector('.cp22-top');
    if (!top) return null;
    clearCover();
    const photo = app.camera?.scanPhoto?.(), cover = document.createElement('div');
    cover.className = 'cp22-cam-cover';
    const x = photo ? Object.assign(document.createElement('div'), {className: 'cp22-xray cp22-xray-photo'}) : xray();
    if (photo) {
      const frame = document.createElement('div');
      frame.className = 'cp22-photo-frame';
      const img = new Image();
      img.src = photo;
      img.alt = '';
      frame.append(img);
      const live = document.getElementById('bbox-overlay'), boxes = document.createElement('div');
      boxes.className = 'bbox-overlay cp22-photo-boxes';
      boxes.setAttribute('aria-hidden', 'true');
      for (const b of live?.querySelectorAll(':scope>.bounding-box:not(.cp22-box-ghost)') || []) {
        const c = b.cloneNode(true);
        c.removeAttribute('id');
        for (const el of c.querySelectorAll('[id]')) el.removeAttribute('id');
        c.style.transition = 'none';
        c.style.opacity = '';
        boxes.append(c);
      }
      frame.append(boxes);
      x.append(frame);
      cover.photoBoxes = boxes.children.length ? boxes : null;
      cover.photoFrame = frame;
    }
    if (x) cover.append(x);
    const tab = document.getElementById('cp22-dock'), tabBtn = v._dockPage?.querySelector('.cp22-cam-drop-btn'), label = document.createElement('div');
    label.className = 'cp22-cover-label';
    label.setAttribute('aria-hidden', 'true');
    label.innerHTML = tabBtn?.innerHTML || '';
    const shade = document.createElement('div');
    shade.className = 'cp22-cover-shade';
    cover.append(shade, label);
    top.append(cover);
    if (!measure) v.handleBox = null;
    else if (tab && tabBtn && !tabBtn.hidden && v.root.classList.contains('has-cam-card') && getComputedStyle(tab).visibility === 'visible') {
      const t = tabBtn.getBoundingClientRect(), p = top.getBoundingClientRect();
      v.handleBox = {x: t.left - p.left - top.clientLeft, y: t.top - p.top - top.clientTop, w: t.width, h: t.height, W: top.clientWidth, H: top.clientHeight, rl: parseFloat(getComputedStyle(tabBtn).borderTopLeftRadius), rr: parseFloat(getComputedStyle(tabBtn).borderTopRightRadius)};
      v.dockHandle = v.handleBox;
    }
    const target = camTarget();
    Object.assign(cover, {W: target.W, H: target.H});
    const xr = cover.querySelector('.cp22-xray');
    // The x-ray is laid out once where the camera draws it, and moved there
    // from the board's place by a transform alone (easing its padding laid the
    // drawing out again every frame and the motion stuttered).
    const from = boardInsetNums(top), to = camXrayInset(cover.W), pad = n => n.map(x => x.toFixed(2) + 'px').join(' ');
    cover.xrayMove = null;
    if (xr) {
      Object.assign(xr.style, {width: cover.W + 'px', height: cover.H + 'px', padding: pad(to)});
      const svg = xr.querySelector('svg'), drawn = () => {
        const r = svg.getBoundingClientRect(), o = xr.getBoundingClientRect(), vb = svg.viewBox?.baseVal;
        if (!r.width || !vb?.width) return null;
        const k = Math.min(r.width / vb.width, r.height / vb.height), w = vb.width * k, h = vb.height * k;
        return {x: r.left - o.left + (r.width - w) / 2, y: r.top - o.top + (r.height - h) / 2, w};
      };
      if (svg && from) {
        from[2] += cover.H - top.clientHeight;
        const B = drawn();
        xr.style.padding = pad(from);
        const A = drawn();
        xr.style.padding = pad(to);
        if (A && B) { cover.xrayMove = {dx: A.x - B.x, dy: A.y - B.y, s: A.w / B.w}; xr.style.transformOrigin = `${B.x.toFixed(2)}px ${B.y.toFixed(2)}px`; }
      }
    }
    // The photo as the camera lays it: filling the panel, centred.
    if (cover.photoFrame) {
      const shot = document.getElementById('snapshot-preview'), iw = shot?.naturalWidth || 16, ih = shot?.naturalHeight || 9, k = Math.max(cover.W / iw, cover.H / ih), fw = iw * k, fh = ih * k;
      Object.assign(cover.photoFrame.style, {left: ((cover.W - fw) / 2) + 'px', top: ((cover.H - fh) / 2) + 'px', width: fw + 'px', height: fh + 'px'});
    }
    return cover;
  }

  async function openCamera(go) {
    const DOWN = 'translateY(calc(100% + 24px))', OUT = Math.round(T * .4), IN = {duration: T - OUT, delay: OUT, easing: EASE, fill: 'both'}, AWAY = {duration: OUT, easing: 'cubic-bezier(.4,0,1,1)', fill: 'both'};
    if (reducedMotion() || !v.isOpen) { await go(); clearCover(); return; }
    // One camera move at a time: a click while it opens or closes is ignored.
    if (v.cameraMoving) return;
    v.cameraMoving = ++v.cameraRun;
    let grow = null;
    try {
      const cover = coverPanel(), ghost = v.panelView() ? testGhost() : null, guide = v.root.querySelector('.cp22-guide-pane');
      v.root.classList.add('is-phasing', 'is-carding');
      // The rest of the dock fades out as the card leaves it (tagged cp22-ui:
      // when the dock turns into the camera's, its own sync clears it).
      { const a = document.getElementById('cp22-dock')?.animate([{opacity: 1}, {opacity: 0}], {duration: Math.round(T * .4), easing: 'ease-out', fill: 'forwards'}); if (a) a.id = 'cp22-ui'; }
      if (cover) {
        const f = cardFrames(cover.W, cover.H, true, cover.xrayMove), xr = cover.querySelector('.cp22-xray');
        grow = cover.animate(f.box, {duration: T, fill: 'both'});
        cover.querySelector('.cp22-cover-label').animate(f.label, {duration: T, fill: 'both'});
        xr?.animate(f.xray, {duration: T, fill: 'both'});
        xr?.firstElementChild?.animate([{opacity: 0}, {opacity: 1}], {duration: Math.round(T * .45), delay: Math.round(T * .15), easing: 'ease-out', fill: 'both'});
        // Scan boxes: drawn in, one after another, as the card settles.
        [...(cover.photoBoxes?.children || [])].forEach((b, i) => b.animate([{opacity: 0, transform: 'scale(1.08)'}, {opacity: 1, transform: 'none'}], {duration: Math.round(T * .5), delay: Math.round(T * .5) + i * 70, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both'}));
        cover.querySelector('.cp22-cover-shade')?.animate([{opacity: 0}, {opacity: 0, offset: .55}, {opacity: 1}], {duration: T, fill: 'both'});
      }
      // The bottom panels take turns (one leaves, then the other comes up) so they never cross.
      guide?.animate([{transform: 'none'}, {transform: DOWN}], AWAY);
      ghost?.animate([{transform: DOWN}, {transform: 'none'}], IN);
    } catch (e) { console.warn('camera transition', e); }
    await Promise.race([grow?.finished, wait(T + 800)].filter(Boolean)).catch(() => {});
    // 프로그래밍's buttons stay hidden through the switch, then rise; the copy
    // and the cover go even when the switch fails.
    const vf = document.getElementById('viewfinder-container');
    vf?.classList.add('cp22-ui-hold');
    try { await go(); } catch (e) { vf?.classList.remove('cp22-ui-hold'); throw e; } finally { clearCover(); endSlide(); v.cameraMoving = 0; }
    await Promise.race([new Promise(r => requestAnimationFrame(() => r())), wait(60)]);
    programUi(true);
    vf?.classList.remove('cp22-ui-hold');
  }

  // 프로그래밍's own buttons rise in once the camera is open and go before it closes.
  function programUi(show) {
    const vf = document.getElementById('viewfinder-container');
    if (!vf || reducedMotion()) return Promise.resolve();
    const low = [vf.querySelector('.cp22-cam-close'), vf.querySelector('.cp22-cam-actions'), document.querySelector('#scan-choice-panel:not(.hidden):not(.cp22-scan-popover) .scan-choice-card')].filter(Boolean);
    for (const el of low) for (const an of el.getAnimations()) if (an.id === 'cp22-ui') an.cancel();
    const E = show ? 'cubic-bezier(.2,.8,.2,1)' : 'cubic-bezier(.4,0,1,1)', D = show ? 300 : 180, anims = [];
    const add = (el, from, to, delay) => {
      if (!el) return;
      const a = el.animate(show ? [from, to] : [to, from], {duration: D, delay: show ? delay : 0, easing: E, fill: show ? 'backwards' : 'forwards'});
      a.id = 'cp22-ui';
      anims.push(a);
    };
    low.forEach((el, k) => add(el, {opacity: 0, transform: 'translateY(18px)'}, {opacity: 1, transform: 'none'}, 60 + k * 40));
    // The tool dock rises from the bottom with them (its centring uses transform, so it moves by translate).
    const dock = document.querySelector('#cp22-dock[data-mode=camera]');
    if (dock) {
      for (const an of dock.getAnimations()) if (an.id === 'cp22-ui') an.cancel();
      const a = dock.animate(show ? [{opacity: 0, translate: '0 18px'}, {opacity: 1, translate: '0 0'}] : [{opacity: 1, translate: '0 0'}, {opacity: 0, translate: '0 18px'}], {duration: D, delay: show ? 60 : 0, easing: E, fill: show ? 'backwards' : 'forwards'});
      a.id = 'cp22-ui';
      anims.push(a);
    }
    // The scan hint (made while the camera was hidden) comes down from the top with them.
    const hint = vf.querySelector(':scope>.cp22-scan-hint');
    if (hint) {
      for (const an of hint.getAnimations()) if (an.id === 'cp22-ui') an.cancel();
      add(hint, {opacity: 0, transform: 'translate(-50%,-8px)'}, {opacity: 1, transform: 'translateX(-50%)'}, 60);
    }
    return Promise.race([Promise.all(anims.map(a => a.finished)), wait(D + 300)]).catch(() => {});
  }
  function resetProgramUi() {
    for (const el of document.querySelectorAll('#viewfinder-container .cp22-cam-close,#viewfinder-container .cp22-cam-actions,#scan-choice-panel .scan-choice-card'))
      for (const an of el.getAnimations()) if (an.id === 'cp22-ui') an.cancel();
  }

  async function closeCamera(go) {
    const DOWN = 'translateY(calc(100% + 24px))', OUT = Math.round(T * .4), IN = {duration: T - OUT, delay: OUT, easing: EASE, fill: 'both'}, AWAY = {duration: OUT, easing: 'cubic-bezier(.4,0,1,1)', fill: 'both'};
    if (v.cameraMoving) return;
    const run = v.cameraMoving = ++v.cameraRun, settle = () => { if (v.cameraMoving === run) v.cameraMoving = 0; };
    try { await programUi(false); await go(); } catch (e) { settle(); throw e; }
    endSlide();
    resetProgramUi();
    if (!v.isOpen || reducedMotion()) return settle();
    try {
      const cover = coverPanel(false);
      if (!cover) return settle();
      const ghost = v.panelView() ? testGhost() : null, guide = v.root.querySelector('.cp22-guide-pane');
      v.root.classList.add('is-phasing', 'is-carding');
      // The dock fades back in as the card comes down to it.
      document.getElementById('cp22-dock')?.animate([{opacity: 0}, {opacity: 1}], {duration: Math.round(T * .45), delay: Math.round(T * .5), easing: 'ease-out', fill: 'backwards'});
      const f = cardFrames(cover.W, cover.H, false, cover.xrayMove), xr = cover.querySelector('.cp22-xray'), shrink = cover.animate(f.box, {duration: T, fill: 'both'});
      cover.querySelector('.cp22-cover-label').animate(f.label, {duration: T, fill: 'both'});
      xr?.animate(f.xray, {duration: T, fill: 'both'});
      xr?.firstElementChild?.animate([{opacity: 1}, {opacity: 0}], {duration: Math.round(T * .4), easing: 'ease-in', fill: 'both'});
      // Scan boxes: they go first, shrinking away, before the photo fades.
      [...(cover.photoBoxes?.children || [])].forEach((b, i) => b.animate([{opacity: 1, transform: 'none'}, {opacity: 0, transform: 'scale(.94)'}], {duration: Math.round(T * .3), delay: i * 40, easing: 'cubic-bezier(.4,0,1,1)', fill: 'both'}));
      cover.querySelector('.cp22-cover-shade')?.animate([{opacity: 1}, {opacity: 0, offset: .45}, {opacity: 0}], {duration: T, fill: 'both'});
      ghost?.animate([{transform: 'none'}, {transform: DOWN}], AWAY);
      guide?.animate([{transform: DOWN}, {transform: 'none'}], {...IN, fill: 'backwards'});
      // At the last step the real button takes over; otherwise the cover fades.
      const done = () => {
        ghost?.remove();
        if (v.cameraMoving !== run) return;
        settle();
        v.root.classList.remove('is-phasing', 'is-carding');
        if (!cover.isConnected) return;
        if (v.root.classList.contains('has-cam-card')) cover.remove();
        else cover.animate([{opacity: 1}, {opacity: 0}], {duration: 140, fill: 'both'}).finished.then(() => cover.remove(), () => cover.remove());
      };
      Promise.race([shrink.finished, wait(T + 800)]).then(done, done);
    } catch (e) { console.warn('camera transition', e); clearCover(); settle(); }
  }

  // The camera's picture fitted again while the camera eases between its two
  // heights and once it has settled.
  function refitCamera() {
    const fit = () => { try { app.camera?.fit(); } catch {} }, end = performance.now() + 520;
    const step = () => { fit(); if (performance.now() < end) requestAnimationFrame(step); };
    step();
    for (const ms of [200, 480, 700]) setTimeout(fit, ms);
  }

  v.cameraRun = 0;
  Object.assign(v, {openCamera, closeCamera, coverTo: go => openCamera(go), xray, refitCamera});
}
