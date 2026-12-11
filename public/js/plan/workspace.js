// The workspace around the circuit: the state classes on .workspace-section,
// the circuit pane sliding in when the first circuit appears, the left
// column's width, the small-window notice, the right column (guide or panel)
// with the chat as a bottom sheet, the toast's place and the scrollbar fade.
import {chatOnlyProject} from '../domain/planning.mjs';
import {START_LOGO} from '../domain/start-examples.mjs';
import {openModals} from '../ui/modal.js';
import {reducedMotion} from '../ui/dom.js';
import {fillStartGuide} from './chat-decor.js';
import {pinChatDuring} from './chat-pin.js';
import {leftColumn, predictedTooSmall, SMALL_WINDOW_RATIO} from './layout-rules.js';

const REVEAL_MS = 560, REVEAL_EASE = 'cubic-bezier(.2,.8,.2,1)';
const WIDE = '(min-width: 1001px)';
const SIDE_ICON = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3a9 9 0 0 0-7.8 13.5l-1.1 3.9a.8.8 0 0 0 1 1l3.9-1.1A9 9 0 1 0 12 3z"/></svg>';
const SHEET_CLOSE = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5.3 8.6a1.2 1.2 0 0 1 1.7 0l5 5 5-5a1.2 1.2 0 1 1 1.7 1.7l-5.85 5.85a1.2 1.2 0 0 1-1.7 0L5.3 10.3a1.2 1.2 0 0 1 0-1.7z"/></svg>';
const SMALL_WINDOW_COPY = {
  title: '창이 작아 화면이 제대로 보이지 않습니다.',
  body: key => `창을 키우거나, <kbd>${key}</kbd>와 <kbd>−</kbd> 키를 함께 눌러 이 안내가 사라질 때까지 화면 배율을 낮춰 주세요.`,
};

export function createWorkspace(ctx) {
  const {app} = ctx;
  const $ = ctx.$;
  const section = () => document.querySelector('.workspace-section');
  let workspaceProject = null;

  // No project open (취소 on the new project screen, or a start with none):
  // only the logo, centred.
  function syncHome() {
    const el = section();
    if (!el) return;
    if (!$('cp22-home')) {
      const home = document.createElement('div');
      home.id = 'cp22-home';
      home.className = 'cp22-home';
      home.innerHTML = START_LOGO;
      el.append(home);
    }
    el.classList.toggle('cp22-no-project', !app.project());
  }

  function syncWorkspace() {
    const s = ctx.state(), el = section();
    if (!el) return;
    const onlyChat = chatOnlyProject(app.project()) && !s?.plan, projectId = ctx.projectId();
    // The circuit appearing in a project that was chat only so far (not
    // another project opening): the chat is measured now to slide from there.
    const reveal = el.classList.contains('cp2-chat-only') && !onlyChat && !!projectId && projectId === workspaceProject && !reducedMotion();
    const chat = document.querySelector('.workspace-body > .console-section'), from = reveal ? chat?.getBoundingClientRect() : null;
    el.classList.toggle('cp2-workspace', !!app.project());
    syncHome();
    el.classList.toggle('cp2-chat-only', onlyChat);
    if (onlyChat) fillStartGuide();
    const guide = ctx.nav.guideMode(s);
    el.classList.toggle('cp2-guide-mode', guide);
    if ($('cp2-guide-surface')) $('cp2-guide-surface').hidden = !guide;
    // Leaving the circuit area (the camera stage) ends the assembly view and its camera.
    if (!guide && ctx.assembly.isOpen) ctx.assembly.close('view');
    app.chat.refresh();
    workspaceProject = projectId;
    if (from?.width) revealCircuitPane(chat, from);
  }

  // Chat only → chat and circuit: the chat slides from the middle to its
  // column (narrowing as it goes) while the circuit pane comes in from the
  // left. Both end in the grid's own layout; nothing is left set.
  function revealCircuitPane(chat, from) {
    const pane = document.querySelector('.workspace-body > .workspace-viewfinder-pane'), to = chat.getBoundingClientRect();
    if (!pane || !to.width) return;
    chat.animate([{transform: `translateX(${from.left - to.left}px)`, width: from.width + 'px'}, {transform: 'translateX(0)', width: to.width + 'px'}], {duration: REVEAL_MS, easing: REVEAL_EASE});
    pane.animate([{transform: 'translateX(calc(-100% - 16px))', opacity: 0}, {transform: 'translateX(0)', opacity: 1}], {duration: REVEAL_MS, easing: REVEAL_EASE});
    pinChatDuring(REVEAL_MS);
  }

  // ---- Column width and the small-window notice ----

  // The circuit drawn too small for the guide beside it (a short window, or a
  // zoomed or scaled screen), or a window too narrow for the side-by-side
  // layout: a notice covers the app until the window is larger or zoomed out.
  function smallWindow() {
    const el = section();
    const wide = matchMedia(WIDE).matches;
    const svg = document.querySelector('#cp22-assembly-view .cp22-top svg.cp2-board-drawing'), guide = document.querySelector('#cp22-assembly-view .cp22-guide-pane');
    let small = !wide;
    // The camera stage keeps the panel's width at 2:1: only a narrow window counts there.
    const cam = document.querySelector('.workspace-viewfinder-pane>.viewfinder-container'), panel = document.querySelector('.workspace-viewfinder-pane>.cp22-test-pane[data-view]');
    if (!small && cam?.offsetWidth && panel?.offsetWidth && !el?.classList.contains('cp2-guide-mode')) { /* the camera: fine */ }
    else if (!small && svg?.getClientRects().length && guide?.offsetParent) {
      // 조립: the circuit as drawn in its card against the step guide under it.
      const r = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal, gw = guide.getBoundingClientRect().width;
      if (vb?.height && r.height && gw) small = Math.min(r.width, r.height * vb.width / vb.height) / gw < SMALL_WINDOW_RATIO;
    } else if (!small) small = predictedTooSmall(innerWidth, innerHeight);
    let note = $('cp22-small-window');
    if (!small) { note?.remove(); return; }
    if (note) return;
    const mac = /Mac|iPhone|iPad/i.test(navigator.userAgentData?.platform || navigator.platform || '');
    note = document.createElement('div');
    note.id = 'cp22-small-window';
    note.setAttribute('role', 'alertdialog');
    note.setAttribute('aria-modal', 'true');
    note.innerHTML = `<div class="cp22-small-card"><h3>${SMALL_WINDOW_COPY.title}</h3><p>${SMALL_WINDOW_COPY.body(mac ? '⌘' : 'Ctrl')}</p></div>`;
    document.body.append(note);
  }

  // On a wide window the left column is exactly the 16:9 panel's width (no
  // gap right of it) and the chat takes the rest (--cp22-left).
  function fitPaneColumn(pane) {
    const el = section(), body = document.querySelector('.workspace-body');
    if (!el || !body || !pane) return;
    let later = 0, camLater = 0, settle = 0, late = 0;
    const fit = () => {
      const wide = matchMedia(WIDE).matches && el.classList.contains('cp2-workspace') && !el.classList.contains('cp2-chat-only');
      requestAnimationFrame(smallWindow);
      // Again once a panel's own easing has settled.
      clearTimeout(later);
      later = setTimeout(smallWindow, 500);
      if (!wide) { el.style.removeProperty('--cp22-left'); return; }
      const height = pane.clientHeight || body.clientHeight, gap = parseFloat(getComputedStyle(body).columnGap) || 16;
      if (height) el.style.setProperty('--cp22-left', leftColumn(body.clientWidth - gap, height) + 'px');
      else el.style.removeProperty('--cp22-left');
    };
    fit();
    addEventListener('resize', smallWindow);
    if (window.ResizeObserver) {
      new ResizeObserver(fit).observe(body);
      // The camera changes size with the diagnosis panel coming up or going down.
      const cam = document.querySelector('.workspace-viewfinder-pane>.viewfinder-container');
      if (cam) new ResizeObserver(() => { clearTimeout(camLater); camLater = setTimeout(smallWindow, 500); }).observe(cam);
    }
    new MutationObserver(fit).observe(el, {attributes: true, attributeFilter: ['class']});
    // A new window size, another monitor's pixel density or the tab shown again:
    // the column at once, then, once the layout settled, everything placed in
    // pixels by script (the camera view, the assembly board's labels and list).
    const relayout = () => {
      fit();
      cancelAnimationFrame(settle);
      settle = requestAnimationFrame(() => requestAnimationFrame(() => { fit(); app.camera?.refit?.(); ctx.assembly.relayout(); }));
      clearTimeout(late);
      late = setTimeout(() => { fit(); app.camera?.refit?.(); ctx.assembly.relayout(); }, 250);
    };
    addEventListener('resize', relayout);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') relayout(); });
    const watchDensity = () => matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener('change', () => { relayout(); watchDensity(); }, {once: true});
    watchDensity();
  }

  // ---- The right column ----

  // Wide windows only: once 조립 has started, the guide stands in the chat's
  // place on the right, full height, and so do the diagnosis and monitoring
  // panels on the camera. The chat becomes a sheet that comes up from the
  // bottom of that column, opened by a button at its foot (or by chat-open).
  function sideMode(el = section()) {
    if (!el?.classList.contains('cp2-workspace') || el.classList.contains('cp2-chat-only') || !matchMedia(WIDE).matches) return '';
    const surface = $('cp2-guide-surface');
    if (el.classList.contains('cp2-guide-mode') && surface && !surface.hidden && surface.classList.contains('is-assembling')) return 'steps';
    if (!el.classList.contains('cp2-guide-mode') && document.querySelector('.workspace-viewfinder-pane>.cp22-test-pane[data-view]')) return 'test';
    return '';
  }

  // Returns sync(), which the assembly calls as soon as a panel opens or
  // closes so the column is set before anything is drawn.
  function initSideLayout() {
    const el = section(), body = document.querySelector('.workspace-body'), chat = document.querySelector('.workspace-body>.console-section'), history = $('chat-history');
    if (!el || !body || !chat) return () => {};
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'cp22-chat-open';
    btn.className = 'btn';
    btn.dataset.buttonVariant = 'primary';
    btn.hidden = true;
    btn.innerHTML = `${SIDE_ICON}<span>채팅</span>`;
    btn.setAttribute('aria-expanded', 'false');
    document.body.append(btn);
    const scrim = document.createElement('div');
    scrim.id = 'cp22-chat-scrim';
    scrim.hidden = true;
    document.body.append(scrim);
    const head = document.createElement('div');
    head.className = 'cp22-sheet-head';
    head.innerHTML = `<span class="cp22-sheet-grip" aria-hidden="true"></span><strong>채팅</strong><button type="button" class="cp22-sheet-close" aria-label="채팅 닫기">${SHEET_CLOSE}</button>`;
    chat.prepend(head);
    const open = on => {
      on = !!on && el.classList.contains('cp22-side');
      el.classList.toggle('cp22-chat-sheet', on);
      scrim.hidden = !on;
      btn.setAttribute('aria-expanded', String(on));
      if (!on) return;
      btn.classList.remove('has-new');
      requestAnimationFrame(() => $('chat-input')?.focus());
      // The newest message in view, kept at the bottom while the sheet slides
      // up and its cards lay out (a scroll set while it was hidden did not hold).
      if (history) {
        const end = performance.now() + 600;
        const down = () => { history.scrollTop = history.scrollHeight; if (performance.now() < end) requestAnimationFrame(down); };
        down();
      }
    };
    btn.onclick = () => open(true);
    scrim.onclick = () => open(false);
    head.querySelector('.cp22-sheet-close').onclick = () => open(false);
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && el.classList.contains('cp22-chat-sheet') && !openModals().length && !document.querySelector('.cp22-hw-pop')) { e.preventDefault(); open(false); }
    });
    app.on('chat-open', () => open(true));
    // A reply that comes while the sheet is closed: a dot on the button.
    if (history) new MutationObserver(records => {
      if (!el.classList.contains('cp22-side') || el.classList.contains('cp22-chat-sheet')) return;
      if (records.some(r => [...r.addedNodes].some(n => n.classList?.contains('chat-message') && n.classList.contains('assistant')))) btn.classList.add('has-new');
    }).observe(history, {childList: true});
    let last = '';
    const sync = () => {
      // A step question lets go once its step is no longer shown.
      if (ctx.chatStep && !ctx.attachedStep()) { ctx.chatStep = null; ctx.render(); }
      const mode = sideMode(el);
      // The right column keeps the chat's width (the body less the left column).
      if (!mode) {
        const w = chat.getBoundingClientRect().width;
        if (w > 200) {
          el.style.setProperty('--cp22-side-w', Math.round(w) + 'px');
          document.documentElement.style.setProperty('--cp22-side-w', Math.round(w) + 'px');
        }
      }
      if (mode !== last) {
        last = mode;
        el.classList.toggle('cp22-side', !!mode);
        if (mode) el.dataset.side = mode; else delete el.dataset.side;
        btn.hidden = !mode;
        if (!mode) open(false);
        requestAnimationFrame(() => { app.camera?.refit?.(); ctx.assembly.relayout?.(); });
      }
    };
    const later = () => { cancelAnimationFrame(later.frame); later.frame = requestAnimationFrame(sync); };
    new MutationObserver(later).observe(el, {attributes: true, attributeFilter: ['class']});
    new MutationObserver(later).observe(body, {subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden', 'data-view']});
    addEventListener('resize', later);
    sync();
    return sync;
  }

  // ---- Toast and scrollbars ----

  // The toast sits at the bottom centre of the left area (the circuit or the
  // camera, not the chat); its centre and width follow that area.
  function placeToast() {
    const area = [document.querySelector('.workspace-viewfinder-pane'), $('cp2-guide-surface')].find(a => a?.offsetWidth && a.getClientRects().length);
    const root = document.documentElement.style;
    if (!area) { root.removeProperty('--cp22-toast-x'); root.removeProperty('--cp22-toast-w'); return; }
    const r = area.getBoundingClientRect();
    root.setProperty('--cp22-toast-x', Math.round(r.left + r.width / 2) + 'px');
    root.setProperty('--cp22-toast-w', Math.round(r.width - 32) + 'px');
  }

  function installToastPlace() {
    placeToast();
    addEventListener('resize', placeToast);
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(placeToast);
      for (const el of [document.querySelector('.workspace-body'), document.querySelector('.workspace-viewfinder-pane'), $('cp2-guide-surface')]) if (el) ro.observe(el);
    }
    const toast = $('app-toast');
    if (toast) new MutationObserver(placeToast).observe(toast, {attributes: true, attributeFilter: ['class']});
  }

  // Scrollbars show only while something scrolls and fade out 0.8 s after it stops.
  function installScrollFade() {
    document.addEventListener('scroll', e => {
      const el = e.target === document ? document.scrollingElement : e.target;
      if (!el?.classList) return;
      el.classList.add('is-scrolling');
      clearTimeout(el._cpScrollTimer);
      el._cpScrollTimer = setTimeout(() => el.classList.remove('is-scrolling'), 800);
    }, {capture: true, passive: true});
  }

  // ---- The circuit surface in the left pane ----

  function install() {
    const pane = document.querySelector('.workspace-viewfinder-pane');
    // The board and port pickers' toolbar sits in the heading, beside the title cluster.
    const toolbar = pane?.querySelector('.viewfinder-pane-toolbar'), cluster = document.querySelector('.viewfinder-pane-heading .viewfinder-title-cluster');
    if (toolbar && cluster && !document.querySelector('.cp2-guide-topbar')) {
      const topbar = document.createElement('div');
      topbar.className = 'cp2-guide-topbar';
      topbar.append(toolbar);
      cluster.after(topbar);
    }
    if (pane && !$('cp2-guide-surface')) {
      const surface = document.createElement('section');
      surface.id = 'cp2-guide-surface';
      surface.hidden = true;
      surface.setAttribute('aria-label', '회로 작업 영역');
      surface.innerHTML = '<div class="cp2-guide-heading"><h2 id="cp2-guide-title">회로도</h2></div><div id="cp2-guide-body"></div><div id="cp2-actions" class="cp2-actions"></div>';
      pane.append(surface);
    }
    fitPaneColumn(pane);
    installToastPlace();
    installScrollFade();
    app.on('project-create-screen', () => syncHome());
    return initSideLayout();
  }

  return {install, syncWorkspace, syncHome};
}
