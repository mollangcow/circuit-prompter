// Tutorials: the tool flow opens on the first visit (before the empty start
// screen) and from 사용 순서 보기 in the project panel; assembly basics and
// diagnosis open from the assembly and camera features the first time a
// project reaches them.
import {TUTORIALS} from './pages.js';
import {showPages} from './dialog.js';

const FLOW_SEEN = 'cp_tutorial_flow_seen';

export const showTutorial = name => showPages(TUTORIALS[name].pages, {last: TUTORIALS[name].last});

export function installTutorials(app) {
  // 사용 순서 보기 in the project panel: the tool flow again, any time.
  document.getElementById('btn-show-tutorial')?.addEventListener('click', () => {
    app.projects?.closePanel?.();
    if (!document.querySelector('.cp-tutorial')) void showTutorial('flow');
  });
  app.on('ready', () => {
    if (localStorage.getItem(FLOW_SEEN)) return;
    localStorage.setItem(FLOW_SEEN, '1');
    void showTutorial('flow');
  });
}
