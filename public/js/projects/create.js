// The new project screen (#project-create-workspace) and the short fade used
// when the workspace switches between screens.
import {icons, reducedMotion} from '../ui/dom.js';

const TRANSITION_OUT_MS = 120;
const TRANSITION_IN_MS = 280;
const CREATE_LOCK_MS = 450;

// onSubmit(name) creates the project; onCancel() runs after 취소 hid the screen;
// onToggle(open) runs whenever the screen opens or closes.
export function createCreateScreen({onSubmit, onCancel, onToggle}) {
  const section = document.querySelector('.workspace-section');
  const screen = document.getElementById('project-create-workspace');
  const body = document.querySelector('.workspace-body');
  const input = document.getElementById('new-project-name');
  const submit = document.getElementById('btn-create-project');
  const cancel = document.getElementById('cp22-create-cancel');
  let open = false;
  let composing = false;
  let lockUntil = 0;
  let transitionToken = 0;
  let transitionTimer = 0;

  const refreshButton = () => { if (submit && input) submit.disabled = !input.value.trim(); };

  function show({resetInput = true, focus = true, initial = false} = {}) {
    if (!screen || !body) return;
    open = true;
    screen.classList.remove('hidden');
    screen.classList.toggle('is-first-run', !!initial);
    body.classList.add('hidden');
    section?.classList.add('is-project-create-mode');
    if (resetInput && input) input.value = '';
    refreshButton();
    if (focus && input) setTimeout(() => input.focus(), 0);
    icons(screen);
    onToggle(true);
  }

  function hide({resetInput = false} = {}) {
    if (!screen || !body) return;
    const wasOpen = open;
    open = false;
    screen.classList.add('hidden');
    screen.classList.remove('is-first-run');
    body.classList.remove('hidden');
    section?.classList.remove('is-project-create-mode');
    if (resetInput && input) input.value = '';
    refreshButton();
    if (wasOpen) onToggle(false);
  }

  function clearTransition() {
    clearTimeout(transitionTimer);
    transitionTimer = 0;
    section?.classList.remove('is-project-screen-transitioning', 'is-project-screen-leaving', 'is-project-screen-entering');
  }

  // Fade the current screen out (120 ms), run `update`, fade the next one in
  // (280 ms). Resolves right after `update` ran. A newer transition cancels an older one.
  function transition(update) {
    if (!section || reducedMotion()) {
      update();
      return Promise.resolve();
    }
    const token = ++transitionToken;
    clearTransition();
    section.classList.add('is-project-screen-transitioning', 'is-project-screen-leaving');
    return new Promise(resolve => {
      transitionTimer = setTimeout(() => {
        if (token !== transitionToken) return resolve();
        update();
        section.classList.remove('is-project-screen-leaving');
        void section.offsetHeight;
        section.classList.add('is-project-screen-entering');
        transitionTimer = setTimeout(() => { if (token === transitionToken) clearTransition(); }, TRANSITION_IN_MS);
        resolve();
      }, TRANSITION_OUT_MS);
    });
  }

  // A short lock so a double click or Enter + click creates one project.
  function handleSubmit() {
    const now = Date.now();
    if (now < lockUntil) return;
    lockUntil = now + CREATE_LOCK_MS;
    const name = input ? input.value.trim() : '';
    refreshButton();
    if (!name) {
      lockUntil = 0;
      input?.focus();
      return;
    }
    if (input) input.value = '';
    refreshButton();
    onSubmit(name);
  }

  input?.addEventListener('compositionstart', () => { composing = true; });
  input?.addEventListener('compositionend', () => { composing = false; refreshButton(); });
  input?.addEventListener('input', refreshButton);
  // Enter submits, but not while an IME (Korean input) is composing a syllable.
  input?.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    if (event.isComposing || event.keyCode === 229 || composing) return;
    refreshButton();
    if (!submit?.disabled) handleSubmit();
  });
  submit?.addEventListener('click', handleSubmit);
  cancel?.addEventListener('click', () => {
    hide({resetInput: true});
    onCancel?.();
  });

  return {show, hide, transition, isOpen: () => open};
}
