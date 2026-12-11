// The app core: one object every feature imports. It holds the open project,
// the UI services, and the members that the chat, camera, parts and hardware
// modules attach when they are installed (see docs/rewrite/ARCHITECTURE.md §2).
import {createEvents} from './events.js';
import * as store from './store.js';
import {getSettings} from './settings.js';
import {showToast} from '../ui/toast.js';
import {openModal, closeModal} from '../ui/modal.js';

const events = createEvents();

export const app = {
  on: events.on,
  emit: events.emit,
  restoring: false,

  // Set by features: functions the core calls but does not own.
  hooks: {
    // project.cp2 for the open project, created or migrated on first use (plan feature).
    projectState: null,
    // Slims a project's copy before it is written to storage.
    compactProject: null,
    // Sets up a new project record's planning state.
    initializeProject: null,
    // Runs before another project is opened (or the open one is closed).
    beforeProjectChange: null,
  },

  project: () => store.current(),
  state() {
    const project = store.current();
    return project && app.hooks.projectState ? app.hooks.projectState(project) : null;
  },
  save() {
    store.save();
    events.emit('saved');
  },

  settings: getSettings,
  // Throws (and opens the settings) when no API key is set.
  requireKey() {
    const settings = getSettings();
    if (settings.apiKey) return settings;
    openModal('modal-settings');
    throw Object.assign(new Error('설정에서 Gemini API 키와 모델명을 입력해 주세요.'), {retry: false});
  },

  toast: showToast,
  modal: {open: openModal, close: closeModal},

  // Filled in by their modules at boot.
  confirm: null,
  prompt: null,
  projects: null,
  chat: null,
  camera: null,
  parts: null,
  boxes: null,
  hardware: null,
};

store.setCompact(copy => (app.hooks.compactProject ? app.hooks.compactProject(copy) : copy));

export {store};
