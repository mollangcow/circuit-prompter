// The user's Gemini API key and model name, kept in this browser only.
// The server forwards them to Gemini with each request and stores nothing.

const KEY = 'cp_gemini_key';
const MODEL = 'cp_gemini_model';
export const DEFAULT_MODEL = 'gemini-3.8-flash';
export const KEY_HELP_URL = 'https://aistudio.google.com/apikey';

export function getSettings() {
  return {
    apiKey: (localStorage.getItem(KEY) || '').trim(),
    model: (localStorage.getItem(MODEL) || '').trim() || DEFAULT_MODEL,
  };
}

export function saveSettings({apiKey, model}) {
  localStorage.setItem(KEY, String(apiKey || '').trim());
  localStorage.setItem(MODEL, String(model || '').trim() || DEFAULT_MODEL);
}

export const hasKey = () => !!getSettings().apiKey;
