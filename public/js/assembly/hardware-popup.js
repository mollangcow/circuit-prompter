// 연결 확인 필요: the board and port pickers in a popup above the tool dock.
// The diagnosis (or the circuit's code) starts only with a recognised port and
// the board the circuit was made for; otherwise this popup opens with the
// app's own pickers (app.hardware.controls()), each marked green or red, and
// gives them back (app.hardware.restoreControls()) when it closes.
import {fqbnOf} from '../domain/device-test.mjs';
import {reducedMotion} from '../ui/dom.js';
import {anchorToDock} from './dock-anchor.js';
import {TEST_LABELS} from './copy.js';

export function installHardwarePopup(v) {
  const {app} = v;
  const hw = () => app.hardware;
  const selectedPort = () => hw()?.selectedPort?.() || '';
  const portRecognised = () => !!hw()?.portRecognised?.();
  const boardMatches = () => { const plan = v.state()?.plan; return !hw() || !plan || hw().board() === fqbnOf(plan); };
  const hwOk = () => !!v.selectedPort() && v.portRecognised() && v.boardMatches();

  // What the user has to do next (the popup's note); nothing while ports are
  // being searched or once the run can start.
  function testHint(ready) {
    if (!ready) return '조립 완료 후 진단 실행 가능';
    if (!hw() || hw().searching?.()) return '';
    if (!hw().ports().length) return '포트 미인식, 새로고침 필요';
    if (!v.selectedPort()) return '포트 선택 후 진단 실행 가능';
    if (!v.portRecognised()) return '포트 미인식, 새로고침 필요';
    return v.boardMatches() ? '' : '보드 불일치, 보드 변경 필요';
  }

  // The diagnosis runs only with a camera to go live with: a connected phone,
  // or the computer's camera with its switch on.
  function cameraReady() {
    const c = document.getElementById('viewfinder-container')?.classList;
    return !!c && (c.contains('cp22-live') || c.contains('cp22-phone-linked') || (!c.contains('cp22-cam-off') && !c.contains('cp22-no-cam')));
  }

  // Once the camera's intro is closed, the popup opens by itself while no
  // port is picked or the picked one is not recognised; its button only
  // closes it (nothing is scanned yet, so no diagnosis starts from there).
  function hwCheck() {
    if (v.hwPop?.isConnected || (v.selectedPort() && v.portRecognised())) return false;
    v.hwPopup(true, {label: '확인', go: () => {}});
    return true;
  }

  // go: what the popup's button starts (진단 실행 by default).
  function hwPopup(on, {label = TEST_LABELS.run, go = null} = {}) {
    const still = reducedMotion();
    let pop = v.hwPop;
    if (on) {
      if (pop?.isConnected || !hw()) return;
      const controls = hw().controls({boardTitle: '보드 선택', portTitle: 'USB 포트 선택'});
      if (!controls) return;
      pop = v.hwPop = document.createElement('div');
      pop.className = 'cp22-hw-pop';
      pop.innerHTML = '<div class="cp22-hw-card" role="dialog" aria-modal="true" aria-labelledby="cp22-hw-title"><h2 id="cp22-hw-title">연결 확인 필요</h2><div class="cp22-test-hw"></div><p class="cp22-hw-note" role="status"></p><div class="cp22-hw-actions"><button class="btn" type="button" data-button-variant="tertiary" data-button-size="l" data-hw="cancel">취소</button><button class="btn btn-primary" type="button" data-button-size="l" data-hw="run"></button></div></div>';
      pop.querySelector('[data-hw="run"]').textContent = label;
      v.hwGo = go;
      v.hwLabel = label;
      v.hwControls = controls;
      pop.querySelector('.cp22-test-hw').append(controls);
      // 보드 and USB 포트 over their pickers, only while they sit here.
      for (const [sel, text] of [['.hardware-board-control', '보드'], ['.hardware-port-control', 'USB 포트']]) {
        const c = controls.querySelector(sel);
        if (!c) continue;
        const l = document.createElement('span');
        l.className = 'cp22-hw-sub';
        l.textContent = text;
        c.before(l);
      }
      pop.addEventListener('click', e => {
        const act = e.target.closest('[data-hw]')?.dataset.hw;
        if (act === 'run') {
          const run = v.hwGo;
          if (!v.hwOk() || (!run && !v.cameraReady())) return;
          v.hwPopup(false);
          if (run) void run(); else void v.startTest();
        } else if (act === 'cancel' || e.target === pop) { v.hwPopup(false); if (!v.test) v.restoreRetest(); }
      });
      // Esc closes an open menu first (the picker's own), then the popup.
      pop.addEventListener('keydown', e => {
        if (e.key === 'Escape' && !pop.querySelector('[aria-expanded="true"]')) { e.stopPropagation(); v.hwPopup(false); if (!v.test) v.restoreRetest(); }
      });
      document.body.append(pop);
      anchorToDock(pop, pop.firstElementChild);
      // Opens like the confirm dialog: the backdrop fades in, the card rises slightly.
      if (!still) {
        pop.animate([{opacity: 0}, {opacity: 1}], {duration: 200, easing: 'ease-out', fill: 'both'});
        pop.firstElementChild.animate([{opacity: 0, transform: 'translateY(10px) scale(.96)'}, {opacity: 1, transform: 'none'}], {duration: 240, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both'});
      }
      void hw().refreshPorts(hw().port() || '');
      v.syncHwPopup();
      pop.querySelector('[data-hw="cancel"]').focus();
    } else if (pop) {
      const controls = v.hwControls;
      controls?.querySelectorAll('.cp22-hw-sub').forEach(l => l.remove());
      controls?.querySelectorAll('.is-ok').forEach(t => t.classList.remove('is-ok'));
      hw()?.restoreControls();
      v.hwControls = null;
      v.hwPop = null;
      v.hwGo = null;
      v.hwLabel = null;
      const done = () => pop.remove();
      if (still || !pop.isConnected) done();
      else {
        pop.inert = true;
        pop.firstElementChild.animate([{opacity: 1, transform: 'none'}, {opacity: 0, transform: 'translateY(10px) scale(.96)'}], {duration: 160, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards'});
        pop.animate([{opacity: 1}, {opacity: 0}], {duration: 160, easing: 'ease-in', fill: 'forwards'}).finished.then(done, done);
        setTimeout(done, 300);
      }
    }
  }

  function syncHwPopup() {
    const pop = v.hwPop;
    if (!pop) return;
    // Green: picked right; red: not.
    pop.querySelector('.board-select-trigger')?.classList.toggle('is-ok', v.boardMatches());
    pop.querySelector('#top-port-trigger')?.classList.toggle('is-ok', !!v.selectedPort() && v.portRecognised());
    // The note names the popup's own button (진단 실행 or 동작 코드 실행).
    const label = v.hwLabel || TEST_LABELS.run;
    v.setNote(pop.querySelector('.cp22-hw-note'), v.testHint(true).replace(TEST_LABELS.run, label));
    pop.querySelector('[data-hw="run"]').disabled = !v.hwOk();
  }

  Object.assign(v, {selectedPort, portRecognised, boardMatches, hwOk, testHint, cameraReady, hwCheck, hwPopup, syncHwPopup});
}
