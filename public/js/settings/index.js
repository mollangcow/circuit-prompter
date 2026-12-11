// The settings modal (#modal-settings): the Gemini API key and model name.
// Every time the modal opens, the stored values are loaded again.
import {createApiPanel} from './api-panel.js';

export function installSettings(app) {
  const modal = document.getElementById('modal-settings');
  const body = document.getElementById('settings-body');
  if (!modal || !body) return;
  modal.classList.add('cp2-settings');
  const api = createApiPanel({close: () => app.modal.close('modal-settings')});
  body.replaceChildren(api.panel);
  api.load();

  // The modal is opened from several places (the header button, a missing
  // key): reload whenever it becomes visible.
  let hidden = modal.classList.contains('hidden');
  new MutationObserver(() => {
    const next = modal.classList.contains('hidden');
    if (hidden && !next) api.load();
    hidden = next;
  }).observe(modal, {attributes: true, attributeFilter: ['class']});

  document.getElementById('btn-settings')?.addEventListener('click', () => app.modal.open('modal-settings'));
}
