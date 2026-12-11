// The project side panel: a slide-in list of saved projects with a "…" menu
// per row (이름 바꾸기, 삭제). The panel starts closed (body.project-panel-collapsed).
import {esc, icons} from '../ui/dom.js';

const MAX_ROWS = 24;

// "26.12.11. 09:05"
export function formatListTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  const two = n => String(n).padStart(2, '0');
  return `${String(d.getFullYear()).slice(-2)}.${two(d.getMonth() + 1)}.${two(d.getDate())}. ${two(d.getHours())}:${two(d.getMinutes())}`;
}

const within = (event, el) => !!el && (event.composedPath?.().includes(el) || el.contains(event.target));

// actions: {list(), current(), open(id), rename(id), remove(id)}
export function createProjectPanel(actions) {
  const main = document.querySelector('.main-container');
  const panel = document.getElementById('project-side-panel');
  const listEl = document.getElementById('project-side-list');
  const toggle = document.getElementById('btn-project-panel-toggle');
  let collapsed = true;
  let menuEl = null;
  let menuCleanup = null;

  function applyCollapsed() {
    document.body.classList.toggle('project-panel-collapsed', collapsed);
    main?.classList.toggle('project-panel-collapsed', collapsed);
    panel?.setAttribute('aria-hidden', String(collapsed));
    if (toggle) {
      const label = collapsed ? '프로젝트 패널 열기' : '프로젝트 패널 닫기';
      toggle.setAttribute('aria-expanded', String(!collapsed));
      toggle.setAttribute('aria-label', label);
      toggle.title = label;
    }
  }

  function closeMenu() {
    menuCleanup?.();
    menuCleanup = null;
    menuEl?.remove();
    menuEl = null;
  }

  function close() {
    if (collapsed) return;
    collapsed = true;
    applyCollapsed();
    closeMenu();
  }

  // The panel starts where the workspace's panels start (below its heading).
  function measureTop() {
    const body = document.querySelector('.main-container > .workspace-section .workspace-body:not(.hidden)')
      || document.querySelector('.project-create-workspace');
    if (!main || !body) return;
    const top = body.getBoundingClientRect().top - main.getBoundingClientRect().top;
    if (top > 0) main.style.setProperty('--cp22-panel-top', `${Math.round(top)}px`);
  }

  function showMenu(projectId, anchor) {
    closeMenu();
    const menu = document.createElement('div');
    menu.className = 'project-context-menu';
    menu.setAttribute('role', 'menu');
    menu.innerHTML = `
      <button type="button" class="project-context-menu-item" data-action="rename" role="menuitem">
        <i data-feather="edit-2"></i><span>이름 바꾸기</span>
      </button>
      <button type="button" class="project-context-menu-item danger" data-action="delete" role="menuitem">
        <i data-feather="trash-2"></i><span>삭제</span>
      </button>`;
    document.body.append(menu);
    menuEl = menu;
    icons(menu);

    const rect = anchor.getBoundingClientRect();
    const box = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(innerWidth - box.width - 8, rect.right - box.width))}px`;
    menu.style.top = `${Math.max(8, Math.min(innerHeight - box.height - 8, rect.bottom + 8))}px`;

    menu.addEventListener('click', event => {
      const button = event.target.closest('[data-action]');
      if (!button) return;
      event.preventDefault();
      event.stopPropagation();
      closeMenu();
      if (button.dataset.action === 'rename') actions.rename(projectId);
      else actions.remove(projectId);
    });
    const onOutside = event => {
      if (menu.contains(event.target) || anchor.contains(event.target)) return;
      closeMenu();
    };
    const onEscape = event => { if (event.key === 'Escape') closeMenu(); };
    menuCleanup = () => {
      document.removeEventListener('click', onOutside, true);
      document.removeEventListener('keydown', onEscape, true);
    };
    setTimeout(() => { if (menuEl === menu) document.addEventListener('click', onOutside, true); }, 0);
    document.addEventListener('keydown', onEscape, true);
  }

  function row(project, currentId) {
    const item = document.createElement('div');
    const isCurrent = project.id === currentId;
    item.className = `project-item${isCurrent ? ' active' : ''}`;
    item.innerHTML = `
      <div class="project-item-main">
        <div class="project-item-name">${esc(project.name || 'Untitled')}</div>
        <div class="project-item-meta">${esc(formatListTime(project.createdAt || project.updatedAt))}</div>
      </div>
      <div class="project-item-actions"></div>`;
    item.setAttribute('role', 'button');
    item.tabIndex = 0;
    item.title = isCurrent ? '현재 열려 있는 프로젝트입니다.' : '프로젝트 열기';
    const openThis = () => { if (!isCurrent) actions.open(project.id); };
    item.addEventListener('click', event => {
      if (!event.target.closest('button')) openThis();
    });
    item.addEventListener('keydown', event => {
      if (event.target.closest('button') || (event.key !== 'Enter' && event.key !== ' ')) return;
      event.preventDefault();
      openThis();
    });

    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'btn project-more-btn compact';
    more.innerHTML = '<i data-feather="more-horizontal"></i>';
    more.setAttribute('aria-label', `${project.name || '프로젝트'} 옵션`);
    more.setAttribute('aria-haspopup', 'menu');
    more.title = '프로젝트 옵션';
    more.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      showMenu(project.id, more);
    });
    item.querySelector('.project-item-actions').append(more);
    return item;
  }

  // Newest-created first, at most MAX_ROWS rows.
  function render() {
    if (!listEl) return;
    const projects = actions.list();
    if (!projects.length) {
      listEl.innerHTML = `
        <div class="empty-state" style="height:auto; padding:0.8rem;">
          <i data-feather="folder"></i>
          <p>저장된 프로젝트가 없습니다.</p>
        </div>`;
      icons(listEl);
      return;
    }
    const currentId = actions.current()?.id;
    listEl.replaceChildren(...projects.slice(0, MAX_ROWS).map(p => row(p, currentId)));
    const hidden = projects.length - MAX_ROWS;
    if (hidden > 0) {
      const note = document.createElement('div');
      note.className = 'project-side-more';
      note.textContent = `최근 생성 ${MAX_ROWS}개만 표시 중 · 나머지 ${hidden}개는 숨겨져 있습니다`;
      listEl.append(note);
    }
    icons(listEl);
  }

  toggle?.addEventListener('click', measureTop, true);
  toggle?.addEventListener('click', () => {
    collapsed = !collapsed;
    applyCollapsed();
    if (collapsed) closeMenu();
  });
  addEventListener('resize', measureTop);
  // A click anywhere outside the open panel (the dimmed workspace) closes it;
  // clicks in a dialog the panel opened (rename, delete) do not.
  document.addEventListener('click', event => {
    if (collapsed || within(event, panel) || within(event, toggle) || within(event, menuEl)) return;
    if (event.target instanceof Element && event.target.closest('.modal-backdrop')) return;
    close();
  }, true);
  applyCollapsed();
  measureTop();

  return {render, close, closeMenu, measureTop};
}
