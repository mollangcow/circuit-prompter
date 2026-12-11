// Boot: build the app core, install every feature, then open the last project.
// Order matters: the planning feature sets the hooks (project state, part names)
// that the project and camera modules call, so it is installed before projects open.
import {app, store} from './core/app.js';
import {installModals} from './ui/modal.js';
import {icons} from './ui/dom.js';
import {installSettings} from './settings/index.js';
import {installHardware} from './core/hardware.js';
import {installCamera} from './camera/index.js';
import {installChat} from './chat/index.js';
import {installPlan} from './plan/index.js';
import {installProjects} from './projects/index.js';
import {installTutorials} from './tutorial/index.js';

async function boot() {
  await store.load();
  installModals();
  installHardware(app);
  installProjects(app);
  installSettings(app);
  installCamera(app);
  installChat(app);
  installPlan(app);
  installTutorials(app);
  icons();
  await app.projects.restore();
  app.emit('ready');
}

boot().catch(error => {
  console.error(error);
  app.toast('앱을 시작하지 못했습니다. 페이지를 새로고침해 주세요.');
});
