// Board and serial port pickers. The board and port are kept in localStorage
// (cp_board, cp_port) and copied into the open project (arduinoBoard,
// arduinoPort); opening a project restores its own board and port.
// Ports come from the server's GET /api/ports.
import {bindCustomSelect, syncCustomSelect} from '../ui/select.js';
import {boardOfFqbn} from '../domain/choices.mjs';
import {fqbnOf} from '../domain/device-test.mjs';

const BOARD_KEY = 'cp_board';
const PORT_KEY = 'cp_port';
const DEFAULT_BOARD = 'arduino:avr:uno';
const BOARDS = new Set([DEFAULT_BOARD, 'arduino:renesas_uno:unor4wifi']);
const CHEVRON_DOWN = '<svg class="cp22-chevron" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

export const normalizeBoard = value => {
  const board = String(value || '').trim();
  return BOARDS.has(board) ? board : DEFAULT_BOARD;
};

export function normalizePort(value = '') {
  const raw = String(value || '').trim();
  if (!raw || raw.startsWith('/dev/') || /^COM\d+$/i.test(raw)) return raw;
  return /^(cu|tty)\./i.test(raw) ? `/dev/${raw}` : raw;
}

const normalizePortMeta = (port = {}) => {
  const raw = String(port.address || '').trim();
  return {address: normalizePort(raw), label: String(port.label || raw), boardName: String(port.boardName || ''), fqbn: String(port.fqbn || '')};
};

// "Arduino UNO R4 WiFi (/dev/cu.usbmodem1)" is shown as "Arduino UNO R4 WiFi".
const shortPortLabel = full => String(full || '').trim().replace(/\s*\([^()]*\)\s*$/, '').trim() || String(full || '').trim();

function setPortOptionLabel(option, full, preview = shortPortLabel(full)) {
  option.dataset.fullLabel = String(full || '').trim();
  option.dataset.previewLabel = String(preview || '').trim() || option.dataset.fullLabel;
  option.title = option.dataset.fullLabel;
  option.textContent = option.dataset.previewLabel;
}

export function installHardware(app) {
  const boardSelect = document.getElementById('top-board-select');
  const portSelect = document.getElementById('top-port-select');
  const controlsEl = document.querySelector('.viewfinder-hardware-controls');
  let ports = [];
  let searching = false;
  let controlsHome = null;
  let refreshToken = 0;

  const board = () => normalizeBoard(boardSelect?.value || localStorage.getItem(BOARD_KEY));
  const port = () => normalizePort(portSelect?.value || localStorage.getItem(PORT_KEY) || '');

  function portMeta(value = port()) {
    const target = normalizePort(value);
    if (!target) return null;
    const known = ports.find(p => p.address === target);
    if (known) return known;
    const option = portSelect && [...portSelect.options].find(o => normalizePort(o.value) === target);
    return option ? normalizePortMeta({address: option.value, label: option.textContent, boardName: option.dataset.boardName, fqbn: option.dataset.fqbn}) : null;
  }

  const boardLabel = fqbn => {
    const value = normalizeBoard(fqbn);
    const option = boardSelect && [...boardSelect.options].find(o => o.value === value);
    return option ? option.textContent.trim() : value;
  };
  const detectedLabel = meta => !meta ? '알 수 없음'
    : meta.boardName || (meta.fqbn && BOARDS.has(meta.fqbn) ? boardLabel(meta.fqbn) : meta.fqbn || '알 수 없음');

  function mismatchIssue(value = port()) {
    const meta = portMeta(value);
    if (!meta?.fqbn) return '';
    const selected = normalizeBoard(localStorage.getItem(BOARD_KEY) || board());
    if (meta.fqbn === selected) return '';
    return `시리얼 포트에서 인식된 보드(${detectedLabel(meta)})와 선택된 보드 타입(${boardLabel(selected)})이 일치하지 않습니다.`;
  }

  function connectionIssue(value = port()) {
    const target = String(value || '').trim();
    if (!target) return '시리얼 포트를 먼저 선택해 주세요.';
    const meta = portMeta(target);
    if (!meta) return '시리얼 포트 정보를 새로고침해 주세요.';
    if (!meta.fqbn) return '선택한 시리얼 포트에서 인식된 Arduino 보드가 없습니다.';
    return mismatchIssue(target);
  }

  // The port picked in the list, only while the list is not being searched
  // and actually holds it (port() falls back to the last saved port).
  const selectedPort = () => (portSelect && !portSelect.disabled ? portSelect.value : '');
  // A port whose board was recognised (a board name or an FQBN).
  const portRecognised = () => {
    const option = portSelect?.selectedOptions?.[0];
    return !!(option?.value && (option.dataset.boardName || option.dataset.fqbn));
  };

  // Copy the stored board and port into the open project and save it.
  function persist() {
    const project = app.project();
    if (!project) return;
    project.arduinoBoard = normalizeBoard(localStorage.getItem(BOARD_KEY));
    project.arduinoPort = localStorage.getItem(PORT_KEY) || '';
    app.save();
  }

  const changed = ({notifyMismatch = false} = {}) => {
    if (notifyMismatch) {
      const issue = mismatchIssue();
      if (issue) app.toast(issue, 3200);
    }
    marks();
    app.emit('hardware-changed');
  };

  function setBoard(value) {
    const next = normalizeBoard(value);
    localStorage.setItem(BOARD_KEY, next);
    if (boardSelect) boardSelect.value = next;
    syncCustomSelect(boardSelect);
  }

  function markUnrecognised() {
    if (!portSelect) return;
    const option = portSelect.options[portSelect.selectedIndex] || null;
    const unrecognised = !!(normalizePort(portSelect.value) && option && !String(option.dataset.fqbn || '').trim());
    portSelect.classList.toggle('is-board-unrecognized', unrecognised);
    portSelect.closest('.top-port-wrap')?.classList.toggle('is-board-unrecognized', unrecognised);
  }

  function fillPorts(list, selected) {
    if (!portSelect) return;
    portSelect.innerHTML = '';
    if (!list.length) {
      const option = document.createElement('option');
      option.value = '';
      setPortOptionLabel(option, '연결된 포트 없음');
      portSelect.append(option);
      portSelect.value = '';
    } else {
      for (const p of list) {
        const option = document.createElement('option');
        option.value = p.address;
        option.dataset.boardName = p.boardName || '';
        option.dataset.fqbn = p.fqbn || '';
        const label = p.boardName || p.fqbn || '미인식';
        setPortOptionLabel(option, `${label} (${p.address})`, label);
        portSelect.append(option);
      }
      portSelect.value = list.some(p => p.address === selected) ? selected : list[0].address;
    }
    syncCustomSelect(portSelect);
    markUnrecognised();
  }

  function setPortMessage(text) {
    if (!portSelect) return;
    portSelect.innerHTML = '';
    const option = document.createElement('option');
    option.value = '';
    setPortOptionLabel(option, text);
    portSelect.append(option);
    portSelect.value = '';
    syncCustomSelect(portSelect);
  }

  // Ask the server for the ports. Picks `preferred` (or the saved port) when
  // present, else the first port with a recognised board, else the first one;
  // a recognised UNO board also becomes the selected board.
  async function refreshPorts(preferred = '') {
    const saved = normalizePort(preferred || localStorage.getItem(PORT_KEY) || '');
    // A newer refresh (for example on opening a project) supersedes this one.
    const token = ++refreshToken;
    searching = true;
    if (portSelect) portSelect.disabled = true;
    setPortMessage('검색 중...');
    app.emit('hardware-changed');
    try {
      const response = await fetch('/api/ports');
      const data = await response.json();
      if (token !== refreshToken) return ports;
      ports = data.ok && Array.isArray(data.ports) ? data.ports.map(normalizePortMeta).filter(p => p.address) : [];
      if (data.ok && ports.length) {
        const hasSaved = ports.some(p => p.address === saved);
        const next = hasSaved ? saved : (ports.find(p => p.fqbn) || ports[0]).address;
        fillPorts(ports, next);
        localStorage.setItem(PORT_KEY, next);
        const meta = portMeta(next);
        const autoBoard = !!(meta?.fqbn && BOARDS.has(meta.fqbn));
        if (autoBoard) setBoard(meta.fqbn);
        if (autoBoard || !hasSaved) persist();
      } else {
        ports = [];
        fillPorts([], '');
        localStorage.setItem(PORT_KEY, '');
        persist();
      }
    } catch {
      if (token !== refreshToken) return ports;
      ports = [];
      setPortMessage('오류: 서버 연결 실패');
      localStorage.setItem(PORT_KEY, '');
    } finally {
      if (token === refreshToken) {
        searching = false;
        if (portSelect) portSelect.disabled = false;
        syncCustomSelect(portSelect);
        changed({notifyMismatch: true});
      }
    }
    return ports;
  }

  // The chevron on both triggers; a red trigger while no recognised port is
  // picked, or while the board differs from the one the circuit was made for.
  // In the board menu that board comes first, under its own heading.
  function marks() {
    const boardTrigger = document.getElementById('top-board-select-trigger');
    const portTrigger = document.getElementById('top-port-trigger');
    const wanted = planBoard();
    for (const trigger of [boardTrigger, portTrigger]) {
      if (trigger && !trigger.querySelector('.cp22-chevron')) trigger.insertAdjacentHTML('beforeend', CHEVRON_DOWN);
    }
    boardTrigger?.classList.toggle('is-alert', !!wanted && board() !== wanted);
    portTrigger?.classList.toggle('is-alert', !searching && (!portSelect?.value || !portRecognised()));
  }

  function planBoard() {
    const plan = app.project() ? app.state()?.plan : null;
    return plan ? fqbnOf(plan) : '';
  }

  function orderBoardMenu({menu}) {
    const wanted = planBoard();
    const item = wanted && menu.querySelector(`[data-value="${CSS.escape(wanted)}"]`);
    const first = menu.querySelector('.custom-select-menu-item');
    if (!item || !first) return;
    const head = document.createElement('div');
    head.className = 'custom-select-menu-header cp22-board-own';
    head.setAttribute('role', 'presentation');
    head.textContent = '회로 구성 시 선택한 보드';
    const line = document.createElement('div');
    line.className = 'cp22-menu-divider';
    line.setAttribute('role', 'separator');
    first.before(head, item, line);
  }

  bindCustomSelect(boardSelect, {
    triggerClass: 'hardware-select-trigger board-select-trigger',
    triggerLabel: '보드',
    menuClass: 'hardware-select-menu board-select-menu',
    itemClass: 'hardware-select-menu-item',
    // The chosen board shows without the maker's name; the menu keeps the full names.
    getLabel: (option, mode) => {
      const text = String(option?.textContent || '').trim();
      return mode === 'preview' ? text.replace(/^Arduino\s+/, '') : text;
    },
    onSync: orderBoardMenu,
  });
  bindCustomSelect(portSelect, {
    triggerId: 'top-port-trigger',
    triggerLabel: '포트',
    previewId: 'top-port-preview',
    menuId: 'top-port-menu',
    triggerClass: 'serial-port-trigger',
    previewClass: 'serial-port-preview-label',
    menuClass: 'serial-port-menu',
    itemClass: 'serial-port-menu-item',
    menuHeaderText: '인식된 포트가 없을 경우 새로고침을 눌러 주세요.',
    menuHeaderClass: 'serial-port-menu-hint',
    menuLabel: '포트 선택',
    getLabel: (option, mode) => {
      const full = option.dataset.fullLabel || String(option.textContent || '').trim();
      return mode === 'menu' ? full : option.dataset.previewLabel || shortPortLabel(full);
    },
  });

  boardSelect?.addEventListener('change', () => {
    setBoard(boardSelect.value);
    persist();
    changed({notifyMismatch: true});
  });
  portSelect?.addEventListener('change', () => {
    localStorage.setItem(PORT_KEY, normalizePort(portSelect.value));
    syncCustomSelect(portSelect);
    markUnrecognised();
    persist();
    changed({notifyMismatch: true});
  });
  document.getElementById('btn-top-port-refresh')?.addEventListener('click', () => refreshPorts());

  // Opening a project restores its board and port, then looks for ports again.
  app.on('project-changed', project => {
    if (project) {
      localStorage.setItem(BOARD_KEY, normalizeBoard(project.arduinoBoard));
      localStorage.setItem(PORT_KEY, project.arduinoPort || '');
    }
    setBoard(localStorage.getItem(BOARD_KEY));
    if (project) refreshPorts(project.arduinoPort || '');
    else marks();
  });
  // The plan's board can change with any save.
  app.on('saved', marks);

  setBoard(localStorage.getItem(BOARD_KEY));
  refreshPorts(localStorage.getItem(PORT_KEY) || '');

  app.hardware = {
    board,
    port,
    ports: () => ports.map(p => ({...p})),
    refreshPorts,
    connectionIssue,
    boardOfFqbn,
    selectedPort,
    portRecognised,
    searching: () => searching,
    // The board/port picker for another feature's popup. The popup mounts the
    // node, and calls restoreControls() to put it back. Optional menu titles
    // are shown at the top of each menu while the controls are away.
    controls({boardTitle = '', portTitle = ''} = {}) {
      if (!controlsEl) return null;
      if (!controlsHome) controlsHome = {parent: controlsEl.parentElement, next: controlsEl.nextSibling};
      for (const [id, title] of [['top-board-select-menu', boardTitle], ['top-port-menu', portTitle]]) {
        const menu = document.getElementById(id);
        if (menu && title) menu.dataset.menuTitle = title;
      }
      return controlsEl;
    },
    restoreControls() {
      if (!controlsEl || !controlsHome) return;
      const {parent, next} = controlsHome;
      if (next && next.parentNode === parent) parent.insertBefore(controlsEl, next);
      else parent.append(controlsEl);
      controlsHome = null;
      for (const id of ['top-board-select-menu', 'top-port-menu']) {
        const menu = document.getElementById(id);
        if (menu) delete menu.dataset.menuTitle;
      }
      syncCustomSelect(boardSelect);
      syncCustomSelect(portSelect);
    },
  };
  return app.hardware;
}
