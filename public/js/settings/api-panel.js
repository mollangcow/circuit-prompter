// The settings panel: the Gemini API key and the model name. 저장 works only when
// a value differs from what is stored.
import {getSettings, saveSettings, DEFAULT_MODEL, KEY_HELP_URL} from '../core/settings.js';

export function createApiPanel({close}) {
  const panel = document.createElement('form');
  panel.id = 'cp2-settings-api';
  panel.className = 'cp2-settings-panel';
  panel.noValidate = true;
  panel.innerHTML = `
    <div class="cp2-settings-content">
      <div class="form-group">
        <label for="set-gemini-key">API 키</label>
        <input type="password" id="set-gemini-key" placeholder="Gemini API 키" autocomplete="off" spellcheck="false">
      </div>
      <div class="form-group">
        <label for="set-model">모델명</label>
        <input type="text" id="set-model" placeholder="예: ${DEFAULT_MODEL}" autocomplete="off" spellcheck="false">
      </div>
      <p class="cp2-settings-help">API 키는 <a href="${KEY_HELP_URL}" target="_blank" rel="noopener noreferrer">Google AI Studio</a>에서 발급받을 수 있습니다.</p>
    </div>
    <div class="modal-footer">
      <button class="btn" type="button" data-cancel>취소</button>
      <button id="btn-save-settings" class="btn btn-primary" type="submit" disabled>저장</button>
    </div>`;
  const key = panel.querySelector('#set-gemini-key');
  const model = panel.querySelector('#set-model');
  const save = panel.querySelector('#btn-save-settings');
  let baseline = '';

  const values = () => ({apiKey: key.value, model: model.value});
  const refresh = () => { save.disabled = JSON.stringify(values()) === baseline; };

  function load() {
    const stored = getSettings();
    key.value = stored.apiKey;
    model.value = stored.model;
    baseline = JSON.stringify(values());
    refresh();
  }

  panel.addEventListener('input', refresh);
  panel.querySelector('[data-cancel]').addEventListener('click', close);
  panel.addEventListener('submit', event => {
    event.preventDefault();
    if (save.disabled) return;
    saveSettings(values());
    load();
    close();
  });

  load();
  return {panel, load};
}
