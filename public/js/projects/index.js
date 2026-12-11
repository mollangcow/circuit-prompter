// Projects: the side panel, the new project screen, the current project chip,
// and `app.projects` = {list, open, create, rename, remove, close, startNew, restore}.
// Every switch of the open project runs with `app.restoring` set, calls
// `app.hooks.beforeProjectChange` first and emits 'project-changed' after.
import {store} from '../core/app.js';
import {installConfirm} from '../ui/confirm.js';
import {createProjectPanel} from './panel.js';
import {createCreateScreen} from './create.js';

export function installProjects(app) {
  if (!app.confirm || !app.prompt) installConfirm(app);
  const chip = document.getElementById('current-project-chip');

  const panel = createProjectPanel({
    list: store.list,
    current: store.current,
    open: id => projects.open(id),
    rename: id => askRename(id),
    remove: id => askRemove(id),
  });
  const screen = createCreateScreen({
    onSubmit: name => projects.create(name),
    onToggle: open => app.emit('project-create-screen', {open}),
  });

  function renderChip() {
    if (!chip) return;
    const name = String(app.project()?.name || '').trim();
    chip.textContent = name;
    chip.classList.toggle('hidden', !name);
    chip.title = name ? `현재 프로젝트: ${name}` : '';
  }

  const refresh = () => { renderChip(); panel.render(); };

  // `change()` makes the switch in the store and returns the project now open.
  function switchProject(change) {
    app.restoring = true;
    try {
      app.hooks.beforeProjectChange?.();
      const project = change() || null;
      refresh();
      app.emit('project-changed', project);
      return project;
    } finally {
      app.restoring = false;
    }
  }

  // With no project at all the new project screen is the first screen; an
  // open project always shows the workspace.
  function syncFirstScreen() {
    if (!store.list().length && !store.current()) screen.show({resetInput: true, focus: false, initial: true});
    else if (store.current()) screen.hide({resetInput: true});
  }

  const projects = {
    list: () => store.list(),

    // Resolves with the opened project once the screen has switched.
    open(id) {
      if (!store.get(id)) return Promise.resolve(null);
      return screen.transition(() => {
        screen.hide({resetInput: true});
        switchProject(() => store.setCurrent(id));
        syncFirstScreen();
      }).then(() => store.current());
    },

    // Resolves with the new project record once it is open.
    create(name) {
      const trimmed = String(name || '').trim();
      if (!trimmed) return Promise.resolve(null);
      const record = store.newRecord(trimmed);
      if (app.hardware) {
        record.arduinoBoard = app.hardware.board();
        record.arduinoPort = app.hardware.port();
      }
      app.hooks.initializeProject?.(record);
      return screen.transition(() => {
        screen.hide({resetInput: true});
        switchProject(() => store.add(record));
        syncFirstScreen();
      }).then(() => record);
    },

    rename(id, name) {
      const project = store.get(id);
      const trimmed = String(name || '').trim();
      if (!project || !trimmed) return false;
      project.name = trimmed;
      project.updatedAt = new Date().toISOString();
      app.save();
      refresh();
      return true;
    },

    // Deletes the record and its photo (no question asked; the panel asks first).
    remove(id) {
      if (!store.get(id)) return false;
      if (store.current()?.id === id) switchProject(() => { store.remove(id); return null; });
      else { store.remove(id); refresh(); }
      syncFirstScreen();
      return true;
    },

    // Saves and closes the open project; the workspace is left with none.
    close() {
      if (!store.current()) return;
      app.save();
      switchProject(() => store.setCurrent(null));
    },

    // 프로젝트 생성: close the open project and show the new project screen.
    startNew() {
      panel.close();
      return screen.transition(() => {
        projects.close();
        refresh();
        screen.show({resetInput: true, focus: true, initial: !store.list().length && !store.current()});
      });
    },

    // At boot, after store.load(): apply the project the store reopened (or none).
    restore() {
      const project = store.current();
      switchProject(() => project);
      syncFirstScreen();
      return project;
    },

    isCreating: () => screen.isOpen(),
    closePanel: () => panel.close(),
  };

  async function askRename(id) {
    const project = store.get(id);
    if (!project) return;
    const name = await app.prompt({title: '이름 바꾸기', label: '새 프로젝트 이름을 입력해 주세요.', value: project.name || '', ok: '저장', cancel: '취소'});
    if (name) projects.rename(id, name);
  }

  async function askRemove(id) {
    const project = store.get(id);
    if (!project) return;
    const ok = await app.confirm({text: `"${project.name}" 프로젝트를 삭제할까요?`, ok: '삭제', cancel: '취소', danger: true});
    if (ok) projects.remove(id);
  }

  document.getElementById('btn-open-project-create')?.addEventListener('click', () => projects.startNew());

  app.projects = projects;
  refresh();
  return projects;
}
