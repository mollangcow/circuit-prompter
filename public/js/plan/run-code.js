// The circuit's run code: made by the AI once the assembly is done (and again
// whenever what it depends on changes), told in the chat, and uploaded from the
// camera dock's 동작 코드 실행 button, whose look follows the run.
import {codeMessage, codeSignature, currentRunCode} from '../domain/run-code.mjs';
import {assemblyDone} from '../domain/assembly-state.mjs';
import {displayName} from '../domain/assembly-stages.mjs';
import {reducedMotion} from '../ui/dom.js';
import {runCodePrompt} from './prompts.js';
import {boardFqbn} from './labels.js';

// A failure is kept on this page only, and the code is asked for again after
// 5 s, 15 s and 30 s. After RUN_MAX_TRIES failures, or one the server calls
// final (a refused request, no key: retry false), the tries end on this page
// and the chat says so once per circuit; a reload or a changed circuit tries again.
const RUN_RETRY_MS = [5000, 15000, 30000], RUN_MAX_TRIES = 4;
const RUN_STUCK_MESSAGE = '동작 코드를 만들지 못했습니다. 설정의 API 키와 모델명을 확인한 뒤 화면을 새로고침해 주세요.';
const CODE_SCHEMA = {type: 'object', properties: {intentCode: {type: 'string'}}, required: ['intentCode']};

export const PLAY_ICON = '<svg class="cp22-play-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path d="M8 5.2v13.6a1 1 0 0 0 1.52.86l11.1-6.8a1 1 0 0 0 0-1.72L9.52 4.34A1 1 0 0 0 8 5.2z"/></svg>';
export const STOP_ICON = '<svg class="cp22-play-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>';

// Nothing about the circuit is waiting for an answer.
export const settled = s => !!s?.plan && !s.pendingIntent && !s.pendingCircuit && !s.proposal;

export function createRunCode(ctx, {ai}) {
  const {app} = ctx;
  let job = null, runTimer = 0, fail = {}, retryTimer = 0;

  // The diagnosis holds the board.
  const testBusy = () => !ctx.assembly?.runActive && ['running', 'uploading'].includes(ctx.assembly?.test?.status);

  function ensureRunCode() {
    const s = ctx.state();
    if (!settled(s) || !assemblyDone(s) || currentRunCode(s)) return;
    const signature = codeSignature(s.plan), projectId = ctx.projectId();
    if (job?.signature === signature && job.projectId === projectId) return;
    if ('runCodeFailed' in s) { delete s.runCodeFailed; ctx.save(); }
    const failed = fail.signature === signature && fail.projectId === projectId ? fail : null;
    if (failed?.stuck) return;
    if (failed) {
      const left = failed.at + RUN_RETRY_MS[Math.min(failed.tries, RUN_RETRY_MS.length) - 1] - Date.now();
      if (left > 0) {
        if (!retryTimer) retryTimer = setTimeout(() => { retryTimer = 0; ensureRunCode(); }, left + 50);
        return;
      }
    }
    const mine = job = {signature, projectId};
    const still = () => job === mine && ctx.projectId() === projectId && ctx.state() === s && codeSignature(s.plan) === signature;
    (async () => {
      const result = await ai(runCodePrompt(s.plan), CODE_SCHEMA, [], undefined, {quiet: !!failed, thinking: 'low'});
      const code = result?.intentCode;
      if (typeof code !== 'string' || !/void\s+setup\s*\(/.test(code) || !/void\s+loop\s*\(/.test(code)) throw new Error('생성한 코드의 형식을 확인하지 못했습니다.');
      if (!still()) return;
      s.runCode = {signature, code, planId: s.plan.id, revision: s.plan.revision, at: Date.now()};
      fail = {};
      delete s.runCodeStuck;
      ctx.save();
      app.chat.say('assistant', codeMessage(s.plan, s.approvedCircuit, displayName));
      updateRun();
    })().catch(e => {
      if (!still()) return;
      const tries = (failed?.tries || 0) + 1, stuck = e?.retry === false || tries >= RUN_MAX_TRIES;
      fail = {signature, projectId, tries, at: Date.now(), stuck};
      if (stuck) {
        // Told once per circuit, not again after a reload that fails the same way.
        if (s.runCodeStuck !== signature) { s.runCodeStuck = signature; ctx.save(); app.chat.say('assistant', RUN_STUCK_MESSAGE); }
      } else if (tries === 1) app.toast('코드를 생성하지 못해 다시 시도합니다.');
    }).finally(() => {
      if (job === mine) {
        job = null;
        if (fail.signature === signature && !currentRunCode(ctx.state())) ensureRunCode();
      }
    });
  }

  function updateRun() {
    clearTimeout(runTimer);
    runTimer = 0;
    ensureRunCode();
    // Only while the camera is the stage: leaving it, the dock must not turn
    // into the design dock while the closing camera card lands.
    const s = ctx.state();
    if (ctx.dock?.mode() === 'camera' && ctx.$('cp22-dock') && s?.plan && ctx.nav.currentStage(s) === 'program') ctx.views.syncDock?.();
  }

  // Every save (a diagnosis result too) brings the run button up to date.
  app.on('saved', () => { if (!runTimer) runTimer = setTimeout(updateRun, 0); });

  // 동작 코드 실행: the code goes up behind a progress bar and runs with the
  // monitoring panel (assembly.startRun); the button then stops it, or, after
  // a range slider moved, uploads again (동작 업데이트).
  async function runCode() {
    const assembly = ctx.assembly;
    if (assembly.test?.mode === 'run' && assembly.test.status === 'uploading') return;
    if (assembly.runActive && !assembly.test?.tuneDirty) return void assembly.stopRun('dock');
    const s = ctx.state(), code = currentRunCode(s)?.code;
    if (!code || testBusy()) return;
    // No port, an unrecognised one or another board: the board and port popup, whose button runs the code.
    if (!assembly.hwOk() || app.hardware.board() !== boardFqbn(s.plan)) {
      assembly.hwPopup(true, {label: '동작 코드 실행', go: runCode});
      return;
    }
    await assembly.startRun(code, {onUploaded: () => { if (ctx.state() !== s) return; s.intentUploaded = true; ctx.save(); }});
  }

  // The dock's run button as the run stands: off (동작 코드 실행), up (a
  // progress bar while the code goes up), on (동작 실행 취소) or update
  // (동작 업데이트, its border glowing for 2 s when it first turns so).
  function syncRun(run = document.querySelector('#cp22-dock .cp22-dock-run')) {
    if (!run) return;
    const t = ctx.assembly.test;
    const phase = t?.mode === 'run' && t.status === 'uploading' ? 'up' : ctx.assembly.runActive ? (t?.tuneDirty ? 'update' : 'on') : 'off';
    if (run.dataset.run !== phase) {
      const was = run.dataset.run;
      run.dataset.run = phase;
      clearTimeout(run._runSwap);
      if (phase === 'update' && was === 'on') {
        run.classList.remove('is-attention');
        void run.offsetWidth;
        run.classList.add('is-attention');
        clearTimeout(run._attention);
        run._attention = setTimeout(() => run.classList.remove('is-attention'), 2000);
      }
      const paint = () => {
        const on = phase === 'on';
        run.classList.toggle('btn-primary', !on);
        if (phase === 'update') {
          delete run.dataset.buttonVariant;
          run.classList.remove('is-uploading');
          run.removeAttribute('aria-busy');
          run.innerHTML = `${PLAY_ICON}<span>동작 업데이트</span>`;
          return;
        }
        if (on) run.dataset.buttonVariant = 'danger'; else delete run.dataset.buttonVariant;
        run.classList.toggle('is-uploading', phase === 'up');
        run.removeAttribute('aria-label');
        run.removeAttribute('aria-busy');
        if (phase === 'up') {
          // Spans, not <i>: the button icon rule makes every <i> in a button 24×24.
          run.setAttribute('aria-busy', 'true');
          run.innerHTML = '<span class="cp22-run-bar" role="progressbar" aria-label="동작 코드 업로드"><span class="cp22-run-fill"></span></span>';
          // A button built again meanwhile goes on from where the upload's bar is.
          const t0 = t.barStart ??= performance.now();
          run.querySelector('.cp22-run-fill').style.animationDelay = `${-Math.round(performance.now() - t0)}ms`;
        } else run.innerHTML = `${on ? STOP_ICON : PLAY_ICON}<span>${on ? '동작 실행 취소' : '동작 코드 실행'}</span>`;
      };
      // The bar fills when the upload went through, then the button turns.
      const fill = was === 'up' && phase === 'on' && !reducedMotion() && run.querySelector('.cp22-run-fill');
      if (fill) { fill.classList.add('is-full'); run._runSwap = setTimeout(() => { if (run.dataset.run === phase) paint(); }, 320); } else paint();
    }
    // Off while the camera is live; 동작 실행 취소 stays pressable.
    const vf = ctx.$('viewfinder-container'), live = !!vf && (vf.classList.contains('cp22-live') || vf.classList.contains('cp22-relive'));
    run.disabled = testBusy() || (phase === 'off' && live);
  }

  return {ensureRunCode, updateRun, runCode, syncRun, testBusy};
}
