// The assembly guide (조립): the step board over the step panel, the step
// cards, the AI's step messages with their question chips, and the guide's
// page of the shared tool dock. It takes over the circuit surface
// (#cp2-guide-surface) while a current assembly is open.
import {stagesSignature} from '../domain/assembly-stages.mjs';
import {tipsPrompt, tipsSchema, normalizeTips, normalizeAsks, stepParts, partLabel, fallbackTips, TIPS_VERSION} from '../domain/step-tips.mjs';
import {applyActual} from '../domain/assembly-compare.mjs';
import {changedItems} from '../domain/review-changes.mjs';
import {diagnosisPassed} from '../domain/run-code.mjs';
import {assemblySteps as assemblyStages} from '../domain/assembly-stages.mjs';
import {ensureAssembly, assemblyCurrent, layoutKey, deviceStepGroups} from '../domain/assembly-state.mjs';
import {esc, reducedMotion} from '../ui/dom.js';
import {showTutorial} from '../tutorial/index.js';
import {stageBoard, placeBoardLabels, placeStep, liftStep} from './step-board.js';
import {wireColors, wireArt, USB_ART, partArt, typeOf, itemIcons, itemRows} from './step-art.js';
import {CAM_CHECK_LABEL, CAM_BACK_LABEL, RUNNING_LABEL, HELP_STEPS} from './copy.js';
import {SYMBOL} from './symbols.js';

const KEYS_TIP_KEY = 'cp_keys_tip_seen';
// How far a step card's side slides while the step changes.
const CARD_SHIFT = 28;
// A failed step-message request is tried again after this long.
const TIPS_RETRY_MS = 15000;
const CHEVRON = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const PEN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4Z"/></svg>';
const LEFT = CHEVRON('M15 6l-6 6 6 6'), RIGHT = CHEVRON('M9 6l6 6-6 6'), RETURN = CHEVRON('M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11');
const HELP_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9.4 9.4a2.7 2.7 0 1 1 3.9 2.4c-.8.45-1.3 1-1.3 1.9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="12" cy="16.9" r="1.2" fill="currentColor"/></svg>';
const lastCheck = (a, i) => a.stages[i]?.checks?.at(-1) || null;

export function installGuide(v) {
  const {app} = v;

  // The steps: one per input/output device (deviceStepGroups) after 공통
  // 연결, and a last step USB 연결 with no items of its own.
  function steps() {
    const s = v.state(), a = assemblyCurrent(s) ? s.assembly : null, groups = deviceStepGroups(s.plan), plan = applyActual(s.plan, a?.actual);
    const stages = assemblyStages(plan, {groups}).stages;
    stages.push({id: 'usb', kind: 'usb', title: 'USB 연결', description: '', lines: [], guides: [], captureHint: '아두이노 포함 촬영', items: [], sections: [], targetIds: [], index: stages.length});
    return {plan, order: groups.flatMap(g => g.ids), stages};
  }

  // The step position lives in a.devices (its steps are the device steps);
  // everything else (completion, results) is shared on the assembly.
  function assembly() {
    const s = v.state();
    if (!assemblyCurrent(s)) return null;
    const a = s.assembly, {stages} = v.steps(), key = stagesSignature(stages);
    if (a.devices?.key !== key) a.devices = {key, stageIndex: 0, stages: stages.map(st => ({id: st.id, checks: [], advances: []}))};
    const d = a.devices, own = k => k === 'stageIndex' || k === 'stages';
    return new Proxy(a, {get: (t, k) => own(k) ? d[k] : t[k], set: (t, k, value) => { if (own(k)) d[k] = value; else t[k] = value; return true; }});
  }

  // Once the last step has been reached the diagnosis may run, also after
  // going back to look at an earlier step.
  const reachedEnd = (a, stages) => {
    const last = a.stages.at(-1)?.id;
    return a.stageIndex === stages.length - 1 || !!a.reachedEnd || !!a.completedAt || a.stages.some(st => st.advances?.some(x => x.to === last));
  };

  function build() {
    const root = v.root = document.createElement('div');
    root.id = 'cp22-assembly-view';
    root.className = 'cp22-split';
    root.hidden = true;
    root.dataset.variant = 'v2';
    root.innerHTML = `<section class="cp22-top" aria-label="회로도와 조립 가이드"><section class="cp22-board-pane" aria-label="회로도"><div class="cp22-board"></div><button class="cp22-bb-help" type="button" data-act="bb-help" aria-label="도움말">${HELP_ICON}</button></section></section>
  <section class="cp22-guide-pane" aria-label="조립 가이드">
   <div class="cp22-guide-head"><strong>조립 가이드</strong></div><div class="cp22-progress-bar" aria-hidden="true"><b class="cp22-progress-marker"></b></div>
   <ol class="cp22-steplist" role="tablist" aria-orientation="vertical" aria-label="조립 단계"></ol><div class="cp22-step-side"><b class="cp22-step-title"></b><ul class="cp22-step-parts"></ul></div><div class="cp22-step-talk"><div class="cp22-tips" role="log" aria-live="polite" aria-label="단계 안내"></div><div class="cp22-asks" hidden></div></div>
   <div class="cp22-guide-nav"><div class="cp22-keys-tip" role="status" hidden>키보드 <kbd>←</kbd> <kbd>→</kbd> 로 조작 가능</div><div class="cp22-guide-row"><button class="btn" type="button" data-act="prev">${LEFT}<span>이전</span></button><button class="btn" type="button" data-act="forward"><span>다음</span>${RIGHT}</button></div></div>
  </section>
  <section class="cp22-test-pane" aria-label="동작 진단">
   <div class="cp22-test-head"><strong>동작 진단</strong></div>
   <div class="cp22-test-note"><span class="cp22-test-note-text" role="status"></span><button class="cp22-test-help" type="button" data-act="test-help" hidden>해결 방법</button></div>
   <ul class="cp22-test-list"></ul>
  </section>`;
    v.host().append(root);
    root.dataset.phase = v.phase;
    const $ = sel => root.querySelector(sel);
    v.el = {steplist: $('.cp22-steplist'), bar: $('.cp22-progress-bar'), board: $('.cp22-board')};
    bindSwipe();
    // ← → move between steps (like 이전 and 다음): not while typing, never
    // past the last step, not under a dialog.
    if (!v.keysBound) {
      v.keysBound = true;
      document.addEventListener('keydown', e => {
        if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
        if (e.target?.closest?.('input,textarea,select,[contenteditable=""],[contenteditable=true],[role=slider]')) return;
        if (!v.root?.isConnected || !v.root.offsetParent || v.phase !== 'steps' || v.busy || document.querySelector('[aria-modal=true]')) return;
        const a = v.assembly();
        if (!a) return;
        const btn = act => v.root.querySelector(`[data-act=${act}]`);
        if (e.key === 'ArrowLeft') { if (btn('prev').disabled) return; e.preventDefault(); hideKeysTip(); v.action('prev'); }
        else { const f = btn('forward'); if (f.disabled || f.hidden || a.stageIndex >= a.stages.length - 1) return; e.preventDefault(); hideKeysTip(); v.action('forward'); }
      });
    }
    root.addEventListener('click', e => {
      const hit = e.target.closest('[data-act]'), act = hit?.dataset.act;
      if (act) v.action(act, hit);
      const jump = e.target.closest('[data-stage]');
      if (jump && !v.busy) v.go(+jump.dataset.stage, 'jump');
    });
    // The board's margin follows the panel's width (--cp22-top-w).
    { const top = $('.cp22-top'); if (top) new ResizeObserver(() => syncTopWidth()).observe(top); }
    new ResizeObserver(() => placeBoardLabels(v.boardEl || v.el.board.lastElementChild)).observe(v.el.board);
  }

  // The panel's width for the board's margin; set again on every draw and
  // relayout, as a hidden panel measures 0.
  function syncTopWidth() {
    const top = v.root?.querySelector('.cp22-top'), w = top?.offsetWidth;
    if (w && top.style.getPropertyValue('--cp22-top-w') !== w + 'px') top.style.setProperty('--cp22-top-w', w + 'px');
  }

  // Moving to another step: the step side slides out towards where the user
  // came from (a copy laid over it) while the new one slides in (cardIn).
  function cardTurn(index) {
    const prev = v.cardIndex;
    v.cardIndex = index;
    if (prev === undefined || prev === index || v.phase !== 'steps' || reducedMotion()) return 0;
    const pane = v.root?.querySelector('.cp22-guide-pane');
    if (!pane?.offsetParent) return 0;
    for (const g of pane.querySelectorAll('.cp22-card-ghost')) g.remove();
    const dir = index > prev ? 1 : -1;
    // Only the left side slides: the messages keep their own rise-in.
    for (const el of pane.querySelectorAll(':scope>.cp22-step-side')) {
      const display = getComputedStyle(el).display;
      if (display === 'none') continue;
      const g = el.cloneNode(true);
      g.classList.add('cp22-card-ghost');
      g.inert = true;
      g.setAttribute('aria-hidden', 'true');
      Object.assign(g.style, {position: 'absolute', gridArea: 'auto', display, left: el.offsetLeft + 'px', top: el.offsetTop + 'px', width: el.offsetWidth + 'px', height: el.offsetHeight + 'px', margin: '0', pointerEvents: 'none'});
      pane.append(g);
      g.scrollTop = el.scrollTop;
      const out = g.animate([{opacity: 1, transform: 'none'}, {opacity: 0, transform: `translateX(${-dir * CARD_SHIFT}px)`}], {duration: 200, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards'});
      out.finished.then(() => g.remove(), () => g.remove());
      setTimeout(() => g.remove(), 400);
    }
    return dir;
  }
  function cardIn(dir) {
    if (!dir) return;
    const pane = v.root?.querySelector('.cp22-guide-pane');
    if (!pane) return;
    for (const el of pane.querySelectorAll(':scope>.cp22-step-side:not(.cp22-card-ghost)')) {
      if (getComputedStyle(el).display === 'none') continue;
      for (const an of el.getAnimations()) an.cancel();
      el.animate([{opacity: 0, transform: `translateX(${dir * CARD_SHIFT}px)`}, {opacity: 1, transform: 'none'}], {duration: 280, delay: 90, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards'});
    }
  }

  // "키보드 ← → 로 조작 가능" over the buttons, the first time the steps show
  // (once per browser), for a few seconds.
  function showKeysTip(ready) {
    const tip = v.root?.querySelector('.cp22-keys-tip');
    if (!tip || !ready || v.keysTipDone) return;
    let seen = false;
    try { seen = localStorage.getItem(KEYS_TIP_KEY) === '1'; } catch {}
    v.keysTipDone = true;
    if (seen) return;
    try { localStorage.setItem(KEYS_TIP_KEY, '1'); } catch {}
    tip.hidden = false;
    requestAnimationFrame(() => tip.classList.add('is-on'));
    v.keysTipTimer = setTimeout(() => hideKeysTip(), 5000);
  }
  function hideKeysTip() {
    const tip = v.root?.querySelector('.cp22-keys-tip');
    clearTimeout(v.keysTipTimer);
    if (!tip || tip.hidden) return;
    tip.classList.remove('is-on');
    setTimeout(() => { tip.hidden = true; }, 200);
  }

  // The AI's step messages: {stepId: [message]} once written, null while they
  // are being written (or after a failure, see tipsJob.failed). One call for
  // every step, kept in the project (s.stepTips) with the layout and steps they
  // were written for, so starting the guide again shows the same messages.
  const tipsKey = (plan, stages) => TIPS_VERSION + '|' + layoutKey(plan) + '|' + stagesSignature(stages);
  function tips(stages) {
    const s = v.state();
    if (!assemblyCurrent(s)) return null;
    const key = tipsKey(s.plan, stages);
    if (s.stepTips?.key === key) return s.stepTips.steps;
    const job = v.tipsJob;
    if (job?.key !== key || (job.failed && Date.now() - job.failed > TIPS_RETRY_MS)) void loadTips(key);
    return null;
  }
  // Written with low reasoning, and early (prefetchTips) while the circuit
  // diagram is on screen, before the assembly starts.
  async function loadTips(key, {early = false} = {}) {
    const job = v.tipsJob = {key, failed: 0, early}, projectId = app.project()?.id, {plan, stages} = v.steps();
    try {
      const raw = await v.ai(tipsPrompt(plan, stages), tipsSchema(stages), [], undefined, {quiet: true, thinking: 'low'}), found = normalizeTips(raw, stages);
      if (!Object.keys(found).length) throw Error('empty');
      const s = v.state();
      if (app.project()?.id !== projectId || !s?.plan || !(early || assemblyCurrent(s)) || v.tipsJob !== job) return;
      const asks = normalizeAsks(raw, stages);
      if (tipsKey(s.plan, v.steps().stages) !== key) return;
      s.stepTips = {key, steps: found, asks};
      v.save();
    } catch {
      if (v.tipsJob !== job) return;
      job.failed = Date.now();
    }
    if (v.isOpen) v.renderNow();
  }
  // The step messages for the circuit as drawn now, written ahead (the
  // planning side calls this once the diagram has stayed the same a moment).
  function prefetchTips() {
    const s = v.state();
    if (!s?.plan || v.isOpen) return;
    let stages;
    try { ({stages} = v.steps()); } catch { return; }
    const key = tipsKey(s.plan, stages);
    if (s.stepTips?.key === key) return;
    const job = v.tipsJob;
    if (job?.key === key && !(job.failed && Date.now() - job.failed > TIPS_RETRY_MS)) return;
    void loadTips(key, {early: true});
  }

  // The breadboard intro, once per project, the first time the steps show,
  // after the panels have settled.
  function introOnce() {
    const s = v.state();
    if (!s || s.breadboardIntroSeen || s.assembly?.completedAt || v.introShown) return;
    v.introShown = true;
    setTimeout(() => {
      const now = v.state();
      if (now !== s || !v.isOpen || v.phase !== 'steps' || document.querySelector('[aria-modal=true]')) { v.introShown = false; return; }
      void showTutorial('assembly').then(() => { v.introShown = false; s.breadboardIntroSeen = true; v.save(); });
    }, 650);
  }

  // A 추천 질문 chip sends its question to the chat with this step; 직접 질문
  // (no question) ties the next chat message to it.
  function askStep(question) {
    const a = v.assembly();
    if (!a || !v.onAskStep) return;
    const {stages} = v.steps(), stage = stages[a.stageIndex], s = v.state();
    v.onAskStep({question, stage: {id: stage.id, number: a.stageIndex + 1, title: stage.title, parts: stepParts(stage).map(partLabel), messages: (s?.stepTips?.steps?.[stage.id]) || fallbackTips(stage)}});
  }

  // After the stage change brings the board in: the step's items go in one by one.
  function enterBoard() {
    const box = v.boardEl || v.el?.board.lastElementChild, a = v.assembly();
    if (!box || !a || !v.isOpen) return;
    const {stages} = v.steps();
    placeStep(box, stages[a.stageIndex].items);
  }

  // The board shows the current step, or the whole circuit as the design
  // draws it (the USB step and a finished assembly).
  function setScope(id) { v.wholeBoard = id === 'whole'; }

  function open() {
    const s = v.state();
    if (!s?.plan) return;
    if (!v.root) v.build();
    const a = ensureAssembly(s);
    a.open = true;
    v.save();
    v.projectId = app.project()?.id;
    if (!a.actual) a.actual = {components: {}, wires: {}};
    setScope(a.completedAt ? 'whole' : 'step');
    v.phase = 'steps';
    v.stepsPlaced = false;
    v.root.dataset.phase = 'steps';
    v.root.hidden = false;
    v.host().classList.add('is-assembling');
    v.render();
    introOnce();
  }

  // Moving between 조립 and 프로그래밍 closes this view. A running program
  // goes on through such a move ('stage', 'view', 'completed'); a diagnosis
  // is stopped (it needs the camera), and so is everything when the view
  // closes for another reason (another project, a new circuit, a layout edit).
  function close(reason = 'user') {
    if (!v.isOpen) return;
    if (!(v.runActive && ['stage', 'view', 'completed'].includes(reason))) v.stopTest();
    v.root.hidden = true;
    v.hwPopup(false);
    v.host().classList.remove('is-assembling');
    const a = v.assembly();
    if (a && reason !== 'project') { a.open = false; v.save(); }
    v.onClose?.();
  }
  // Project switches hide the view but keep its open flag for restoration.
  function release() { if (v.isOpen) v.close('project'); }

  function action(act, button) {
    if (act === 'close') return v.close('user');
    if (act === 'forward') { const a = v.assembly(); if (a.stageIndex < a.stages.length - 1) v.go(a.stageIndex + 1, 'next'); return; }
    if (act === 'ask-step') return void askStep(button?.dataset.q || '');
    // The breadboard intro again, any time (the ? on the board).
    if (act === 'bb-help') { if (!document.querySelector('.cp22-bi')) void showTutorial('assembly'); return; }
    if (act === 'to-program') return void enterProgram();
    if (act === 'test-help' && v.testHelp === 'ai') {
      const s = v.state();
      return void v.onAskFailure?.({note: v.testNote, log: v.testRaw, board: s?.plan?.hardware?.board || '', port: v.test?.port || ''});
    }
    if (act === 'test-help') return void v.confirmDialog({anchor: true, title: '해결 방법', body: `<ol class="cp22-help-steps">${HELP_STEPS.map(x => `<li>${esc(x)}</li>`).join('')}</ol>`, cancel: '', accept: '확인'});
    if (act === 'prev' || act === 'dock-prev') return v.go(v.assembly().stageIndex - 1, 'prev');
    if (act === 'dock-next') return v.action('forward');
    if (act === 'dock-return') return void v.onBackToDesign?.();
  }

  function go(index) {
    const a = v.assembly();
    if (!a || v.busy || index < 0 || index >= a.stages.length || index === a.stageIndex) return;
    const from = a.stages[a.stageIndex], check = from.checks.at(-1);
    if (index > a.stageIndex) from.advances.push({at: Date.now(), to: a.stages[index].id, lastStatus: check?.status || 'unchecked'});
    setScope('step');
    a.stageIndex = index;
    if (index === a.stages.length - 1) a.reachedEnd = true;
    v.save();
    v.render();
  }

  // The camera button at the last step: the user confirms the assembly is
  // done, then the view moves to 프로그래밍 with the button growing into its camera.
  async function enterProgram() {
    const a = v.assembly();
    if (!a || v.busy || v.cameraMoving) return;
    if (!a.completedAt) {
      const ok = await v.confirmDialog({body: '<p>조립을 완료했습니까?<br>프로그래밍 탭으로 이동합니다.</p>', cancel: '취소', accept: '확인'});
      if (!ok || !v.isOpen || v.busy) return;
    }
    await v.openCamera(() => v.complete({direct: true}));
  }

  async function complete({direct = false} = {}) {
    const a = v.assembly();
    if (!a || v.busy) return;
    const lastIndex = a.stages.length - 1, check = lastCheck(a, lastIndex);
    // Back to 프로그래밍 after the assembly was already finished: only the view changes.
    const again = !!a.completedAt;
    a.stages[lastIndex].advances.push({at: Date.now(), to: 'complete', lastStatus: check?.status || 'unchecked', again});
    if (!again) a.completedAt = Date.now();
    setScope('whole');
    const leave = () => { v.close('completed'); v.onComplete?.(check, '', {again}); };
    if (v.transition && !direct) v.transition(leave); else leave();
  }

  // The split between the step side and the messages stands under the
  // breadboard's left edge in the drawing above.
  function alignSplit() {
    const pane = v.root?.querySelector('.cp22-guide-pane'), bb = v.boardEl?.querySelector('.cp2-board-surface');
    if (!pane?.offsetParent || !bb) return;
    const p = pane.getBoundingClientRect(), cs = getComputedStyle(pane), x = bb.getBoundingClientRect().left - p.left - parseFloat(cs.paddingLeft) - parseFloat(cs.columnGap) / 2;
    if (!(x > 0)) return;
    const w = Math.round(Math.max(200, Math.min(x, p.width * .5)));
    if (pane._split !== w) { pane._split = w; pane.style.setProperty('--cp22-side', w + 'px'); }
  }
  // The current step card in the middle of the list (the first placing after
  // opening is instant; moves between steps slide).
  function centerStep(smooth = v.stepsPlaced) {
    const list = v.el.steplist, li = list.querySelector('.cp22-li.is-current');
    if (!li || !list.clientWidth) return;
    v.stepsPlaced = true;
    const left = Math.max(0, Math.min(list.scrollWidth - list.clientWidth, li.offsetLeft - (list.clientWidth - li.offsetWidth) / 2));
    if (Math.abs(list.scrollLeft - left) < 1) return;
    // A smooth scroll that did not arrive (a background window) lands in place.
    v.autoScroll = true;
    clearTimeout(v.autoScrollTimer);
    v.autoScrollTimer = setTimeout(() => { if (Math.abs(list.scrollLeft - left) > 2) list.scrollLeft = left; setTimeout(() => { v.autoScroll = false; }, 60); }, 450);
    list.scrollTo({left, behavior: smooth && !reducedMotion() ? 'smooth' : 'auto'});
  }
  // A swipe that comes to rest on another card moves to that step.
  function bindSwipe() {
    const list = v.el.steplist;
    if (list._swipe) return;
    list._swipe = true;
    const settle = () => {
      if (v.phase !== 'steps' || v.autoScroll || v.busy) return;
      const mid = list.scrollLeft + list.clientWidth / 2, cards = [...list.querySelectorAll('.cp22-li')];
      if (!cards.length) return;
      const near = cards.reduce((b, c) => Math.abs(c.offsetLeft + c.offsetWidth / 2 - mid) < Math.abs(b.offsetLeft + b.offsetWidth / 2 - mid) ? c : b);
      const i = +near.dataset.li, a = v.assembly();
      if (a && i !== a.stageIndex) v.go(i, 'swipe');
    };
    list.addEventListener('scrollend', () => { if (v.autoScroll) { v.autoScroll = false; return; } settle(); });
    const ro = new ResizeObserver(() => { if (v.phase === 'steps') requestAnimationFrame(() => { alignSplit(); centerStep(false); }); });
    ro.observe(list);
    const bp = v.root.querySelector('.cp22-board-pane');
    if (bp) ro.observe(bp);
  }

  // The guide's page of the shared tool dock: 이전 (circle) and 다음 (capsule);
  // on the last step 다음 becomes the dark camera button, which grows into the
  // camera when pressed. On step 1 이전 turns into 조립 시작 전으로.
  function dockPage() {
    if (v._dockPage) return v._dockPage;
    const page = document.createElement('div');
    page.className = 'cp22-dock-page cp22-steps-page';
    page.innerHTML = `<button type="button" class="btn cp22-dock-prev" data-act="dock-prev" data-button-size="xl" data-button-variant="tertiary" aria-label="이전 단계" title="이전 단계">${LEFT}</button><button type="button" class="btn cp22-dock-return" data-act="dock-return" data-button-size="xl" data-button-variant="tertiary" aria-label="조립 시작 전으로" title="조립 시작 전으로" hidden>${RETURN}</button><button type="button" class="btn cp22-cam-drop-btn" data-act="to-program" data-button-size="xl" hidden>${SYMBOL.camera}<span>${CAM_CHECK_LABEL}</span></button><button type="button" class="btn btn-primary cp22-dock-next" data-act="dock-next" data-button-size="xl" aria-label="다음 단계" title="다음 단계">${RIGHT}</button>`;
    page.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) v.action(b.dataset.act); });
    return v._dockPage = page;
  }
  // The camera button's words follow the run and the diagnosis's results.
  function syncCamLabel() {
    const span = v._dockPage?.querySelector('.cp22-cam-drop-btn>span'), text = v.runActive || diagnosisPassed(v.state()) ? CAM_BACK_LABEL : CAM_CHECK_LABEL;
    if (span && span.textContent !== text) span.textContent = text;
    syncRunMark();
  }
  // 실행 중, last in the dock while the circuit's code runs on the board (not while it is still going up).
  function syncRunMark() {
    const page = v._dockPage;
    if (!page) return;
    const t = v.test, on = t?.mode === 'run' && t.status === 'running';
    let mark = page.querySelector(':scope>.cp22-dock-running');
    if (!on) { mark?.remove(); return; }
    if (!mark) {
      mark = document.createElement('span');
      mark.className = 'cp22-dock-running';
      mark.setAttribute('role', 'status');
      mark.innerHTML = `<i aria-hidden="true"></i><span>${RUNNING_LABEL}</span>`;
    }
    if (page.lastElementChild !== mark) page.append(mark);
  }
  // The dock's buttons for this step: the camera button in 다음's place on the
  // last step, the new button starting at the old one's width and growing to
  // its own while the old one, copied on top, fades out.
  function dockSteps(index, camera, blocked = false) {
    const page = v.dockPage(), dock = page.parentElement;
    const prev = page.querySelector('.cp22-dock-prev'), next = page.querySelector('.cp22-dock-next'), cam = page.querySelector('.cp22-cam-drop-btn');
    const back = page.querySelector('.cp22-dock-return'), first = index === 0;
    prev.hidden = first;
    back.hidden = !first;
    page.prepend(first ? back : prev);
    prev.disabled = v.busy;
    back.disabled = v.busy;
    next.disabled = v.busy || blocked;
    cam.disabled = v.busy;
    v.syncCamLabel();
    const was = page.classList.contains('is-cam');
    if (was === camera) return;
    const out = camera ? next : cam, inn = camera ? cam : next;
    const r0 = dock && !out.hidden ? out.getBoundingClientRect() : null, d0 = dock?.getBoundingClientRect(), look = r0 && getComputedStyle(out);
    // Read now: once the button is hidden its corners read as the plain ones.
    const radius = look && look.borderRadius, shape = look && ['top-left', 'top-right', 'bottom-right', 'bottom-left'].map(k => look.getPropertyValue(`corner-${k}-shape`) || 'round').join(' ');
    page.classList.toggle('is-cam', camera);
    next.hidden = camera;
    cam.hidden = !camera;
    page.append(inn);
    syncRunMark();
    if (!r0?.width || reducedMotion()) return;
    // The dock is drawn scaled: sizes and places inside it in its own px.
    const k = dock.offsetWidth ? d0.width / dock.offsetWidth : 1, w1 = inn.getBoundingClientRect().width / k, w0 = r0.width / k, ease = 'cubic-bezier(.2,.8,.2,1)', T = 280;
    const ghost = out.cloneNode(true);
    ghost.hidden = false;
    ghost.removeAttribute('data-act');
    ghost.inert = true;
    ghost.setAttribute('aria-hidden', 'true');
    ghost.classList.add('cp22-dock-ghost');
    Object.assign(ghost.style, {position: 'absolute', left: (r0.left - d0.left) / k + 'px', top: (r0.top - d0.top) / k + 'px', width: w0 + 'px', minWidth: '0', margin: '0', pointerEvents: 'none', zIndex: '3'});
    ghost.style.setProperty('--button-radius', radius);
    ghost.style.setProperty('--button-corner-shape', shape);
    dock.append(ghost);
    ghost.style.overflow = 'hidden';
    for (const c of ghost.children) c.animate([{opacity: 1}, {opacity: 0}], {duration: 90, easing: 'ease-out', fill: 'forwards'});
    ghost.animate([{width: w0 + 'px'}, {width: w1 + 'px'}], {duration: T, easing: ease, fill: 'forwards'});
    ghost.animate([{opacity: 1}, {opacity: 0}], {duration: 200, easing: 'ease-out', fill: 'forwards'}).onfinish = () => ghost.remove();
    setTimeout(() => ghost.remove(), 400);
    inn.style.overflow = 'hidden';
    inn.animate([{width: w0 + 'px', minWidth: w0 + 'px'}, {width: w1 + 'px', minWidth: w1 + 'px'}], {duration: T, easing: ease}).onfinish = () => { inn.style.overflow = ''; };
    for (const c of inn.children) c.animate([{opacity: 0}, {opacity: 1}], {duration: 200, delay: 90, easing: ease, fill: 'backwards'});
  }

  // USB 연결: a cable plugged into the Arduino's USB socket, coming in from
  // outside the drawing and sliding into place; pulled out again on leaving.
  function usbCable(on) {
    const el = v.boardEl, svg = el?.matches?.('svg.cp2-board-drawing') ? el : el?.querySelector?.('svg.cp2-board-drawing');
    if (!svg) return;
    const old = svg.querySelector('.cp22-usb-cable'), holder = svg.closest('.cp22-board');
    if (!on) {
      const cables = [...(holder || svg).querySelectorAll('.cp22-usb-cable')];
      if (!cables.length) { holder?.classList.remove('has-usb-cable'); return; }
      if (v.usbLeaving) return;
      const done = () => { v.usbLeaving = null; for (const c of cables) c.remove(); if (!holder?.querySelector('.cp22-usb-cable')) holder?.classList.remove('has-usb-cable'); };
      if (reducedMotion()) return done();
      v.usbLeaving = Promise.all(cables.map(c => { const down = c.dataset.down === '1'; return c.animate([{transform: 'none', opacity: 1}, {transform: `translateY(${down ? 6 : -6}px)`, opacity: 0}], {duration: 200, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards'}).finished.catch(() => {}); })).then(done);
      return;
    }
    if (old) return;
    const port = svg.querySelector('.cp22-uno-usb');
    if (!port) return;
    // The cable runs past the drawing's edge to the panel's (the panel clips it).
    svg.style.overflow = 'visible';
    holder?.classList.add('has-usb-cable');
    // The socket points up with the Arduino left of the breadboard, down with it on the right.
    const x = +port.getAttribute('x'), y = +port.getAttribute('y'), w = +port.getAttribute('width'), h = +port.getAttribute('height'), vb = svg.viewBox.baseVal, body = svg.querySelector('.cp22-uno-body')?.getBBox(), down = !!body && y + h / 2 > body.y + body.height / 2;
    const pw = w + 1.2, ph = Math.max(5, h * .9), cw = Math.min(3, w * .45), py = down ? y + h * .55 : y - ph + h * .45, edge = down ? vb.y + vb.height + 40 : vb.y - 40, band = down ? py : py + ph - 1.1;
    const cable = down ? `<rect x="${x + w / 2 - cw / 2}" y="${py + ph - .6}" width="${cw}" height="${edge - py - ph + .6}" fill="#2b313c"/>` : `<rect x="${x + w / 2 - cw / 2}" y="${edge}" width="${cw}" height="${py - edge + .6}" fill="#2b313c"/>`;
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.setAttribute('class', 'cp22-usb-cable');
    g.setAttribute('aria-hidden', 'true');
    g.dataset.down = down ? '1' : '0';
    g.innerHTML = `${cable}<rect x="${x - .6}" y="${py}" width="${pw}" height="${ph}" rx=".9" fill="#3a4250"/><rect x="${x - .6}" y="${band}" width="${pw}" height="1.1" fill="#9aa4b2"/>`;
    port.after(g);
    if (!reducedMotion()) g.animate([{transform: `translateY(${down ? 6 : -6}px)`, opacity: 0}, {transform: 'none', opacity: 1}], {duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)'});
  }

  const render = () => v.renderNow();
  function renderNow() {
    const a = v.assembly();
    if (!a || !v.root) return;
    const {plan, stages} = v.steps(), index = a.stageIndex, stage = stages[index], last = index === stages.length - 1;
    const turn = cardTurn(index);
    syncTopWidth();
    const statusOf = i => { const check = lastCheck(a, i); return check?.confirmed === false ? 'unchecked' : check?.status || 'unchecked'; };
    // The segments stay in place and only change class; one marker slides
    // along the bar to the current step.
    const marker = v.el.bar.querySelector('.cp22-progress-marker');
    if (v.el.bar.querySelectorAll('i').length !== stages.length) {
      for (const seg of v.el.bar.querySelectorAll('i')) seg.remove();
      marker.before(...stages.map(() => document.createElement('i')));
    }
    const segs = [...v.el.bar.querySelectorAll('i')];
    segs.forEach((seg, i) => { seg.className = `is-${statusOf(i)}`; });
    const placeMarker = () => { const seg = segs[index]; if (seg?.offsetWidth) { marker.style.width = seg.offsetWidth + 'px'; marker.style.transform = `translateX(${seg.offsetLeft}px)`; } };
    placeMarker();
    if (!v.markerWatch) {
      v.markerWatch = new ResizeObserver(() => { marker.classList.add('no-anim'); v.placeMarker?.(); requestAnimationFrame(() => marker.classList.remove('no-anim')); });
      v.markerWatch.observe(v.el.bar);
    }
    v.placeMarker = placeMarker;
    // The step list is built once per set of steps and then only updated.
    const key = stages.map(st => st.id).join('|');
    if (v.listKey !== key) {
      v.listKey = key;
      v.el.steplist.innerHTML = stages.map((st, i) => `<li class="cp22-li" role="presentation" data-li="${i}" data-stage="${i}"><button type="button" role="tab" data-stage="${i}"><span class="cp22-li-mark" aria-hidden="true"></span><span class="cp22-li-text"><span class="cp22-li-title"></span><span class="cp22-li-icons" aria-hidden="true"></span></span></button><div class="cp22-li-body"><div class="cp22-li-inner"><ul class="cp22-lines"></ul><div class="cp22-li-extra"></div></div></div></li>`).join('');
    }
    const colors = wireColors(plan), put = (el, html) => { if (el._html !== html) { el._html = html; el.innerHTML = html; } };
    // Steps holding a part or wire that was not in the circuit the user had built.
    const moved = changedItems(v.state()?.builtPlan, plan), modified = st => (st.items || []).some(it => moved.has((it.kind === 'wire' ? 'wire:' : 'part:') + it.id));
    // The segments fill or drain one after another; the first draw does not animate.
    const from = v.barIndex ?? index, first = v.barIndex === undefined;
    v.barIndex = index;
    if (first) { v.el.steplist.classList.add('is-still'); requestAnimationFrame(() => requestAnimationFrame(() => v.el.steplist.classList.remove('is-still'))); }
    for (const li of v.el.steplist.querySelectorAll('[data-li]')) {
      const i = +li.dataset.li, st = stages[i], status = statusOf(i), b = li.querySelector('button');
      const k = index > from ? i - from - 1 : from > index ? from - i : -1;
      li.style.setProperty('--fill-delay', k >= 0 && k < Math.abs(index - from) + 1 ? `${k * 110}ms` : '0ms');
      li.className = `cp22-li is-${status}${modified(st) ? ' is-modified' : ''}${i < index ? ' is-past' : ''}${i === index ? ' is-current' : i === index - 1 ? ' is-prev' : i === index + 1 ? ' is-next' : ''}`;
      li.querySelector('.cp22-li-mark').textContent = status === 'ready' ? '✓' : status === 'needs_fix' ? '!' : String(i + 1);
      li.querySelector('.cp22-li-title').textContent = st.title;
      put(li.querySelector('.cp22-li-icons'), itemIcons(st.items, colors));
      put(li.querySelector('.cp22-lines'), itemRows(st, colors));
      b.setAttribute('aria-selected', String(i === index));
      b.setAttribute('aria-label', `${i + 1}단계 ${st.title}${modified(st) ? ' 수정됨' : ''}`);
      b.disabled = v.busy;
      li.querySelector('.cp22-li-body').setAttribute('aria-hidden', String(i !== index));
    }
    // The camera button comes up at the last step and, once the assembly is
    // done, stays on every step.
    v.root.classList.toggle('has-cam-card', v.phase === 'steps' && (last || !!a.completedAt));
    dockSteps(index, last);
    v.onDock?.();
    v.root.querySelector('.cp22-step-title').innerHTML = `<span class="cp22-step-no">${index + 1}단계${modified(stage) ? '<i class="cp22-step-mod">수정됨</i>' : ''}</span><span>${esc(stage.title)}</span>`;
    v.root.querySelector('.cp22-step-parts').innerHTML = stepParts(stage).map(p => `<li><span class="cp22-step-part-art">${p.kind === 'part' ? partArt(typeOf(p.component)) : p.kind === 'usb' ? USB_ART : wireArt('#64748b')}</span><b>${esc(p.name)}</b>${p.count > 1 ? `<i>×${p.count}</i>` : ''}</li>`).join('');
    // The AI's messages for this step; a typing mark while they are being
    // written; the app's own lines for the step without an answer. Redrawn
    // (and animated in) only when they change.
    {
      const found = tips(stages), list = found ? (found[stage.id] || fallbackTips(stage)) : v.tipsJob?.failed ? fallbackTips(stage) : null, box = v.root.querySelector('.cp22-tips'), key = stage.id + '|' + (list ? list.join('\n') : '…');
      if (box.dataset.key !== key) {
        box.dataset.key = key;
        box.innerHTML = list ? list.map((m, i) => `<p class="cp22-say" style="--i:${i}">${esc(m)}</p>`).join('') : '<p class="cp22-say is-typing" aria-label="안내 작성 중"><i></i><i></i><i></i></p>';
        box.classList.toggle('is-empty', !!list && !list.length);
      }
      // 추천 질문 chips and 직접 질문 rise in after the last message (--n = message count).
      const asks = v.root.querySelector('.cp22-asks'), qs = list && v.onAskStep ? (v.state()?.stepTips?.asks?.[stage.id] || []) : null, akey = stage.id + '|' + (qs ? qs.join('\n') : '-');
      if (asks.dataset.key !== akey) {
        asks.dataset.key = akey;
        asks.hidden = !qs;
        asks.style.setProperty('--n', list ? list.length : 0);
        asks.innerHTML = qs ? qs.map(q => `<button class="cp22-ask-chip" type="button" data-act="ask-step" data-q="${esc(q)}">${esc(q)}</button>`).join('') + `<button class="cp22-ask-chip is-own" type="button" data-act="ask-step">${PEN}직접 질문</button>` : '';
      }
      for (const b of asks.querySelectorAll('button')) b.disabled = v.busy;
    }
    if (v.phase === 'steps') introOnce();
    alignSplit();
    centerStep();
    // USB 연결 (the last step) shows the whole circuit; every other step its own.
    if (v.phase === 'steps') { const usb = stage?.kind === 'usb'; if (!!v.wholeBoard !== usb) setScope(usb ? 'whole' : 'step'); }
    const design = v.phase === 'steps' && v.wholeBoard && v.designBoard;
    showKeysTip(v.phase === 'steps');
    cardIn(turn);
    if (design) {
      const lk = layoutKey(plan);
      if (v.boardIndex !== -1 || !v.boardEl?.isConnected || v.designKey !== lk) { v.designKey = lk; const box = v.designBoard(); if (box) showBoard(box, -1, [], []); }
    } else showBoard(stageBoard(plan, stages, index), index, stage.items, v.boardIndex > index ? stages.slice(index + 1, v.boardIndex + 1).flatMap(st => st.items) : []);
    usbCable(v.phase === 'steps' && stage?.kind === 'usb');
    // 이전 and 다음 move along the step list; on the last step 다음 stays,
    // disabled (the camera button takes over from there).
    const btn = act => v.root.querySelector(`[data-act=${act}]`);
    btn('prev').disabled = v.busy || index === 0;
    const forward = btn('forward');
    forward.disabled = v.busy || last;
    forward.classList.toggle('btn-primary', false);
    forward.hidden = false;
    v.renderTest();
  }

  // Moving to another step fades the new drawing in over the old one, so what
  // stays put stays still and only the changes dissolve; going forward the
  // step's items then land one by one (placeStep). Going back, the undone items
  // lift off a copy of the old drawing laid on top (liftStep). Other re-renders
  // swap the drawing at once.
  function showBoard(next, index, items, gone = []) {
    const board = v.el.board, old = v.boardEl?.isConnected ? v.boardEl : board.lastElementChild;
    const fade = old && v.boardIndex !== undefined && v.boardIndex !== index, forward = fade && index > v.boardIndex, whole = fade && v.phase === 'steps' && (index === -1 || v.boardIndex === -1);
    v.boardIndex = index;
    clearTimeout(v.boardFade);
    v.boardEl = next;
    if (!fade) { board.replaceChildren(next); placeBoardLabels(next); return; }
    for (const el of [...board.children]) if (el !== old) el.remove();
    // Step ↔ whole circuit: a plain cross-fade (nothing lands or lifts).
    if (whole) {
      board.append(next);
      placeBoardLabels(next);
      next.animate([{opacity: 0}, {opacity: 1}], {duration: 220, easing: 'ease-out'});
      old.animate([{opacity: 1}, {opacity: 0}], {duration: 220, easing: 'ease-in', fill: 'forwards'});
      v.boardFade = setTimeout(() => old.remove(), 240);
      return;
    }
    if (forward) {
      next.classList.add('cp22-board-entering');
      board.append(next);
      placeBoardLabels(next);
      const landed = placeStep(next, items);
      // Once every item has landed the labels are laid out again, in case the
      // panel changed size while parts were still animating in.
      clearTimeout(v.labelsAgain);
      v.labelsAgain = setTimeout(() => { if (v.boardEl === next && next.isConnected) placeBoardLabels(next); }, landed);
      old.animate([{opacity: 1}, {opacity: 0}], {duration: 260, delay: 80, easing: 'ease-in', fill: 'forwards'});
      v.boardFade = setTimeout(() => { old.remove(); next.classList.remove('cp22-board-entering'); }, 360);
      return;
    }
    next.classList.add('cp22-board-entering');
    board.append(next);
    placeBoardLabels(next);
    const layer = old.cloneNode(true);
    layer.classList.remove('cp22-board-entering');
    layer.classList.add('cp22-lift-layer');
    layer.setAttribute('aria-hidden', 'true');
    layer.inert = true;
    board.append(layer);
    const lift = liftStep(layer, gone);
    old.animate([{opacity: 1}, {opacity: 0}], {duration: 260, delay: 80, easing: 'ease-in', fill: 'forwards'});
    v.boardFade = setTimeout(() => { old.remove(); layer.remove(); next.classList.remove('cp22-board-entering'); }, Math.max(360, lift + 40));
  }

  // Everything placed in pixels by script, again (the window or the screen
  // changed; the planning side calls this once the layout has settled).
  function relayout() {
    if (!v.root || !v.isOpen) return;
    syncTopWidth();
    const board = v.boardEl?.isConnected ? v.boardEl : v.el?.board?.lastElementChild;
    if (board) placeBoardLabels(board);
    v.placeMarker?.();
    if (v.phase === 'steps') centerStep(false);
  }

  Object.assign(v, {
    steps, assembly, reachedEnd, build, open, close, release, action, go, enterBoard, prefetchTips, render, renderNow, relayout,
    syncCamLabel, complete, dockPage,
  });
}
