// The tool dock: one rounded bar for every stage, in the circuit pane, at the
// bottom centre of whichever panel shows the circuit (25 px above its edge).
//   design  조립 가이드 시작 and 위치 편집, a little narrower than the drawn breadboard
//   edit    the edit screen's 취소, 이전 and 적용, moved in
//   steps   the assembly guide's own page (이전, 다음, the camera button)
//   camera  the 프로그래밍 dock: the camera side's buttons, 진단 실행, 동작 코드 실행
// Between modes its width and place ease while the new buttons fade in; in
// the camera dock each change of its buttons moves (FLIP).
import {runReady} from '../domain/run-code.mjs';
import {assemblyDone} from '../domain/assembly-state.mjs';
import {reducedMotion} from '../ui/dom.js';
import {settled} from './run-code.js';

const DOCK_EASE = 'cubic-bezier(.2,.8,.2,1)';
const DOCK_MOVE = 440, DOCK_MOVE_EASE = 'cubic-bezier(.22,.8,.24,1)';
const MORPH_MS = 280;
const LABELS = {edit: '위치 편집 도구', steps: '조립 단계 이동', camera: '카메라 도구', design: '회로도 도구'};

// Layout offsets of `el` inside `host` (not on-screen boxes, which the stage
// motion's transforms distort while panels move).
function layoutIn(el, host) {
  let x = 0, y = 0, n = el;
  while (n && n !== host) {
    x += n.offsetLeft;
    y += n.offsetTop;
    n = n.offsetParent;
    if (n && n !== host) { x += n.clientLeft; y += n.clientTop; }
  }
  return n === host ? {x, y} : null;
}

// While the camera dock stays, each change of its buttons moves from the
// buttons as last seen. Buttons are matched by kind (cp22-dock-*); one that
// stays eases to its new width, a colour or label change fades. Removed and
// new ones are paired in order (the new takes the old one's place, width and
// colour and turns into itself); any left over grow in or shrink out.
function morphCameraDock(dock) {
  const keyOf = b => [...b.classList].find(c => c.startsWith('cp22-dock-') && c !== 'cp22-dock-page' && c !== 'cp22-dock-ghost') || '';
  const buttons = () => [...dock.querySelectorAll(':scope>.cp22-dock-page:not(.cp22-dock-leaving)>.btn:not(.cp22-dock-ghost):not([hidden])')];
  // Each button as it ends up: running morphs are set past their end while measured.
  const look = () => {
    const list = buttons(), runs = list.flatMap(b => b.getAnimations().filter(a => a.id === 'cp22-morph' && a.playState !== 'finished')), times = runs.map(a => a.currentTime);
    for (const a of runs) a.currentTime = MORPH_MS + 1;
    const items = new Map();
    for (const b of list) { const cs = getComputedStyle(b); items.set(keyOf(b), {el: b, w: b.offsetWidth, text: b.textContent.trim(), bg: cs.backgroundColor, fg: cs.color}); }
    runs.forEach((a, i) => { a.currentTime = times[i]; });
    return {mode: dock.dataset.mode, items};
  };
  const run = (el, frames, extra = {}) => { const a = el.animate(frames, {duration: MORPH_MS, easing: DOCK_EASE, ...extra}); a.id = 'cp22-morph'; return a; };
  const fadeText = el => { for (const c of el.children) if (c.tagName === 'SPAN') c.animate([{opacity: 0, transform: 'translateY(4px)'}, {opacity: 1, transform: 'none'}], {duration: 220, easing: DOCK_EASE}); };
  let last = null;
  const watch = new MutationObserver(() => {
    const now = look(), was = last;
    last = now;
    if (!was || was.mode !== 'camera' || now.mode !== 'camera' || reducedMotion() || !dock.isConnected) return;
    const gone = [...was.items.keys()].filter(k => !now.items.has(k)), added = [...now.items.keys()].filter(k => !was.items.has(k));
    const from = new Map();
    added.forEach((k, i) => { if (gone[i]) from.set(k, was.items.get(gone[i])); });
    for (const [key, n] of now.items) {
      const o = was.items.get(key) || from.get(key);
      if (!o) {
        // New with none to take over: grows in from no width (its gap closed with it).
        const side = n.el.previousElementSibling ? 'marginLeft' : 'marginRight';
        n.el.style.overflow = 'hidden';
        run(n.el, [{width: '0px', minWidth: '0px', [side]: '-8px', opacity: 0}, {width: n.w + 'px', minWidth: n.w + 'px', [side]: '0px', opacity: 1}]).finished.finally(() => { n.el.style.overflow = ''; });
        continue;
      }
      if (o.w !== n.w) run(n.el, [{width: o.w + 'px', minWidth: o.w + 'px'}, {width: n.w + 'px', minWidth: n.w + 'px'}]);
      if (o.el !== n.el && (o.bg !== n.bg || o.fg !== n.fg)) run(n.el, [{backgroundColor: o.bg, color: o.fg}, {backgroundColor: n.bg, color: n.fg}], {composite: 'replace'});
      if (o.text !== n.text || (o.el !== n.el && !was.items.has(key))) fadeText(n.el);
    }
    // Removed with nothing taking its place: a copy shrinks out where it was.
    const page = dock.querySelector(':scope>.cp22-dock-page:not(.cp22-dock-leaving)'), oldKeys = [...was.items.keys()];
    for (const key of gone.slice(added.length)) {
      const o = was.items.get(key);
      if (!page) break;
      const ghost = o.el.cloneNode(true);
      ghost.classList.add('cp22-dock-ghost');
      ghost.inert = true;
      ghost.setAttribute('aria-hidden', 'true');
      ghost.removeAttribute('id');
      Object.assign(ghost.style, {overflow: 'hidden', pointerEvents: 'none', backgroundColor: o.bg, color: o.fg});
      const next = oldKeys.slice(oldKeys.indexOf(key) + 1).map(k => now.items.get(k)?.el).find(Boolean);
      if (next) next.before(ghost); else page.append(ghost);
      const side = ghost.previousElementSibling ? 'marginLeft' : 'marginRight';
      const a = ghost.animate([{width: o.w + 'px', minWidth: o.w + 'px', [side]: '0px', opacity: 1}, {width: '0px', minWidth: '0px', [side]: '-8px', opacity: 0}], {duration: MORPH_MS, easing: DOCK_EASE, fill: 'forwards'});
      const drop = () => ghost.remove();
      a.onfinish = drop;
      setTimeout(drop, MORPH_MS + 200);
    }
    // The copies just put in are not a change of the dock.
    watch.takeRecords();
  });
  watch.observe(dock, {subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'disabled', 'hidden', 'data-button-variant', 'data-mode']});
}

export function createDock(ctx, {runCode, syncRun}) {
  const {app} = ctx;
  const $ = ctx.$;
  let dockMode = null, dockSub = '', dockWatch = null, dockHint = null;
  // A stage before 프로그래밍 was seen on this page (the camera intro shows only then).
  let camIntroArmed = false, tipsPrefetch = 0;

  const dockPanel = mode => mode === 'steps' ? document.querySelector('#cp22-assembly-view .cp22-top') : mode === 'camera' ? $('viewfinder-container') : $('cp2-guide-surface');

  // The breadboard's drawn width from layout sizes (the svg's box and viewBox).
  function dockWidth() {
    const surface = $('cp2-guide-surface'), svg = document.querySelector('#cp2-guide-body svg.cp2-board-drawing'), board = svg?.querySelector('.cp2-board-surface');
    const canvas = document.querySelector('#cp2-guide-body .cp2-circuit-canvas');
    const vb = svg?.viewBox?.baseVal, k = vb?.width && svg.clientWidth ? Math.min(svg.clientWidth / vb.width, svg.clientHeight / vb.height) : 0;
    let bb = 0;
    try { bb = board && k ? board.getBBox().width * k : 0; } catch { /* not rendered */ }
    const max = (canvas?.clientWidth || surface?.clientWidth || 360) - 16;
    // 290 px: 위치 편집 still fits at 17 px.
    return Math.round(Math.min(max, Math.max(290, bb * 0.9)));
  }

  function placeDock(dock = $('cp22-dock'), mode = dockMode) {
    const panel = dock && dockPanel(mode), host = dock?.parentElement;
    if (host && dock.offsetParent !== host) return;
    if (!panel || !host || !panel.offsetWidth) return;
    const at = layoutIn(panel, host);
    if (!at) return;
    dock.style.left = Math.round(at.x + panel.offsetWidth / 2) + 'px';
    dock.style.top = Math.round(at.y + panel.offsetHeight - 25 - dock.offsetHeight) + 'px';
  }

  // A camera row too wide for its panel is drawn compact (board.css .is-tight).
  function fitDock(dock = $('cp22-dock')) {
    if (!dock) return;
    const page = dock.querySelector(':scope>.cp22-dock-page:not(.cp22-dock-leaving)');
    if (dock.dataset.mode !== 'camera' || !page) { dock.classList.remove('is-tight'); return; }
    const was = dock.classList.contains('is-tight');
    dock.classList.remove('is-tight');
    const over = page.scrollWidth > page.clientWidth + 1;
    if (over) dock.classList.add('is-tight');
    if (was !== over) placeDock(dock);
  }

  // The camera dock's sub-state, from the camera side (live, a photo, idle).
  function cameraSub() {
    const sub = ctx.assembly.cameraDock?.sub?.();
    if (sub != null) return sub;
    const vf = $('viewfinder-container');
    return vf?.classList.contains('cp22-live') || vf?.classList.contains('cp22-relive') ? 'live' : vf?.classList.contains('cp22-has-shot') ? 'shot' : 'idle';
  }

  function mkButton(cls, label, fn, {variant, primary} = {}) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn cp22-dock-' + cls + (primary ? ' btn-primary' : '');
    b.dataset.buttonSize = 'xl';
    if (variant) b.dataset.buttonVariant = variant;
    b.textContent = label;
    b.onclick = fn;
    return b;
  }

  function syncDock() {
    const s = ctx.state(), surface = $('cp2-guide-surface'), pane = document.querySelector('.workspace-viewfinder-pane'), assembly = ctx.assembly;
    const stage = s?.plan ? ctx.nav.currentStage(s) : null;
    const mode = !s?.plan || !pane ? null
      : stage === 'design' ? (ctx.designEditing ? 'edit' : 'design')
      : stage === 'assembly' && assembly.isOpen && assembly.phase === 'steps' && assembly.dockPage ? 'steps'
      : stage === 'program' && !assembly.isOpen && $('viewfinder-container')?.offsetWidth ? 'camera' : null;
    const vf = $('viewfinder-container');
    const camSub = mode === 'camera' ? cameraSub() : '';
    if (vf && !vf._cpDockWatch) {
      vf._cpDockWatch = true;
      new MutationObserver(() => { if (dockMode === 'camera') syncDock(); }).observe(vf, {attributes: true, attributeFilter: ['class']});
    }
    const viaCamera = (mode === 'camera') !== (dockMode === 'camera');
    if (s?.plan && stage !== 'program') camIntroArmed = true;
    // The circuit unchanged for 3 s in 설계 (not 위치 편집): the step messages
    // are written then, so the guide has them when 조립 starts.
    if (mode === 'design') {
      clearTimeout(tipsPrefetch);
      tipsPrefetch = setTimeout(() => {
        try { const t = ctx.state(); if (!ctx.designEditing && t?.plan && ctx.nav.currentStage(t) === 'design') assembly.prefetchTips(); } catch { /* a background request */ }
      }, 3000);
    }
    // The diagnosis steps popup: only when the user comes into 프로그래밍 from an earlier stage on this page.
    if (mode === 'camera' && dockMode !== 'camera' && camIntroArmed) assembly.showCameraIntro?.();
    let dock = $('cp22-dock');
    surface?.classList.toggle('has-cp22-dock', !!s?.plan);
    const hint = document.querySelector('#cp2-guide-body .cp22-drag-hint:not(.cp22-scan-hint)');
    // Leaving 위치 편집: the hint as last seen fades out where it was.
    if (dockMode === 'edit' && mode !== 'edit') {
      if (dockHint && !reducedMotion()) {
        const ghost = dockHint.node;
        Object.assign(ghost.style, {position: 'fixed', left: dockHint.rect.left + 'px', top: dockHint.rect.top + 'px', width: dockHint.rect.width + 'px', transform: 'none', margin: '0', zIndex: 30, pointerEvents: 'none'});
        document.body.append(ghost);
        ghost.animate([{opacity: 1, transform: 'none'}, {opacity: 0, transform: 'translateY(-4px)'}], {duration: 180, easing: 'ease-in', fill: 'forwards'}).onfinish = () => ghost.remove();
        setTimeout(() => ghost.remove(), 300);
      }
      dockHint = null;
    }
    if (mode === 'edit' && hint) { const r = hint.getBoundingClientRect(); dockHint = r.width ? {node: hint.cloneNode(true), rect: r} : dockHint; }
    // Around the camera the camera card carries the dock button (no motion of the dock's own).
    if (!mode && dockMode === 'steps') { dock?.remove(); dockMode = null; return; }
    if (!mode) {
      if (dock && dockMode && !reducedMotion()) {
        dock.id = '';
        const d = dock;
        d.inert = true;
        d.animate([{opacity: 1}, {opacity: 0}], {duration: 160, easing: 'ease-in', fill: 'forwards'}).onfinish = () => d.remove();
        setTimeout(() => d.remove(), 260);
      } else dock?.remove();
      dockMode = null;
      return;
    }
    const fresh = !dock;
    if (fresh) {
      dock = document.createElement('div');
      dock.id = 'cp22-dock';
      dock.className = 'cp22-dock';
      dock.setAttribute('role', 'toolbar');
      morphCameraDock(dock);
    }
    if (dock.parentElement !== pane) pane.append(dock);
    const before = fresh ? null : dock.getBoundingClientRect();
    // The page is rebuilt only when the mode changes (an animation in it keeps running).
    let page = dock.querySelector(':scope>.cp22-dock-page:not(.cp22-dock-leaving)');
    const changed = mode !== dockMode || camSub !== dockSub || !page;
    const camToCam = mode === 'camera' && dockMode === 'camera';
    // The old buttons stay a moment as a fading copy, so the dock is never empty.
    let leaving = null;
    if (changed && page && !reducedMotion() && !viaCamera && !camToCam && before?.width) {
      leaving = page.cloneNode(true);
      leaving.inert = true;
      leaving.setAttribute('aria-hidden', 'true');
      leaving.classList.add('cp22-dock-leaving');
    }
    if (changed) {
      page = mode === 'steps' ? assembly.dockPage : Object.assign(document.createElement('div'), {className: 'cp22-dock-page'});
      dock.replaceChildren(page);
    }
    if (leaving) {
      dock.append(leaving);
      leaving.animate([{opacity: 1}, {opacity: 0}], {duration: 160, easing: 'ease-out', fill: 'forwards'}).onfinish = () => leaving.remove();
      setTimeout(() => leaving.remove(), 400);
    }
    if (mode === 'design') {
      if (changed) {
        page.append(mkButton('start', '조립 가이드 시작', () => ctx.nav.startGuide(), {primary: true}));
        if (s.approvedCircuit && s.plan.kind === 'starter-kit') page.append(mkButton('edit', '위치 편집', () => ctx.nav.editLayout(), {variant: 'tertiary'}));
      }
    } else if (mode === 'edit') {
      const moved = [...document.querySelectorAll('#cp2-guide-body .cp22-edit-actions>button')];
      if (moved.length) page.replaceChildren(...moved);
    } else if (mode === 'camera') {
      const live = camSub === 'live';
      if (changed) {
        // The camera side's buttons (되돌아가기, phone link, 활성화/스캔, or 취소 while live).
        assembly.cameraDock?.build?.(page, {live, back: () => ctx.nav.moveToStage('assembly')});
        // 진단 실행, rightmost: off until a photo is shown (syncDockTest).
        const test = mkButton('test', '진단 실행', () => assembly.runTest('dock'), {primary: true});
        test.innerHTML = '<span>진단 실행</span>';
        test.disabled = true;
        page.append(test);
      }
      assembly.syncDockTest();
      assembly.cameraDock?.sync?.(page, {live});
      // 동작 코드 실행 once every device passed the diagnosis.
      const ready = settled(s) && runReady(s, assemblyDone);
      let run = page.querySelector('.cp22-dock-run');
      if (ready && !run) {
        run = document.createElement('button');
        run.type = 'button';
        run.className = 'btn cp22-dock-run';
        run.dataset.buttonSize = 'xl';
        run.onclick = runCode;
        page.append(run);
      } else if (!ready && run) { run.remove(); run = null; }
      syncRun(run);
    }
    dock.dataset.mode = mode;
    dock.setAttribute('aria-label', LABELS[mode]);
    // A mode change takes the dock over from the camera's own rise and fall.
    if (changed) for (const an of dock.getAnimations()) if (an.id === 'cp22-ui') an.cancel();
    dock.style.width = mode === 'design' ? dockWidth() + 'px' : '';
    placeDock(dock, mode);
    if (mode === 'camera') fitDock(dock); else dock.classList.remove('is-tight');
    if (!dockWatch && window.ResizeObserver) {
      dockWatch = new ResizeObserver(() => {
        const d = $('cp22-dock');
        if (!d) return;
        if (dockMode === 'design') d.style.width = dockWidth() + 'px';
        placeDock(d);
        fitDock(d);
      });
      dockWatch.observe(pane);
      if (surface) dockWatch.observe(surface);
    }
    // The step panel and the camera change height: the dock stays at their bottom.
    const watched = (mode === 'steps' || mode === 'camera') && dockPanel(mode);
    if (watched && dockWatch && !watched._cpDockWatched) { watched._cpDockWatched = true; dockWatch.observe(watched); }
    // Into or out of the camera dock there is no morph of the dock's own: the
    // camera card carries the button and the camera's controls rise or fall.
    if (!reducedMotion() && !viaCamera && !camToCam && (mode !== dockMode || camSub !== dockSub)) {
      if (fresh || !dockMode) {
        if (mode !== 'steps' && mode !== 'camera') dock.animate([{opacity: 0, translate: '0 8px'}, {opacity: 1, translate: '0 0'}], {duration: 240, easing: DOCK_EASE});
      } else {
        const after = dock.getBoundingClientRect(), dx = (before.left + before.width / 2) - (after.left + after.width / 2), dy = before.top - after.top;
        const moving = Math.abs(dx) + Math.abs(dy) > 1;
        // The dock is drawn scaled (board.css): its widths back in layout px.
        const k = dock.offsetWidth ? after.width / dock.offsetWidth : 1;
        dock.animate([{width: before.width / k + 'px', translate: `${dx}px ${dy}px`}, {width: after.width / k + 'px', translate: '0 0'}], {duration: moving ? DOCK_MOVE : 280, easing: moving ? DOCK_MOVE_EASE : DOCK_EASE});
        page.animate([{opacity: 0, transform: 'translateY(4px)'}, {opacity: 1, transform: 'none'}], {duration: 220, delay: 60, easing: DOCK_EASE, fill: 'backwards'});
      }
    }
    dockMode = mode;
    dockSub = camSub;
  }

  return {syncDock, placeDock, fitDock, mode: () => dockMode};
}
