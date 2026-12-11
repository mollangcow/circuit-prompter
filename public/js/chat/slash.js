// The "/" part menu (#chat-slash-popup): typing "/" and part of a name lists the
// plan's parts; Enter or a click turns "/query" into mention chips. Shift+↑/↓
// selects a range, Ctrl/Cmd+click several; clicking a chip in the input opens
// the menu to point that chip at another part.
import {esc} from '../ui/dom.js';
import {ioRole, IO_LABELS, pinSummary, matchParts, findPart} from './parts.js';

const HINT_DEFAULT = 'Shift ↑↓ 범위 선택, Ctrl/Cmd 클릭 복수 선택, Enter 삽입';
const HINT_EDIT = '부품 태그를 다른 부품으로 교체합니다.';
const CLOSE_MS = 180;

function itemHtml(part) {
  const role = ioRole(part);
  return `
    <span class="slash-item-main">
      <span class="slash-item-name">${esc(part.name || 'Unknown')}</span>
      <span class="slash-item-meta">
        <span class="slash-io-badge slash-io-${role}">${IO_LABELS[role]}</span>
        <span class="chip slash-type-chip">${esc(part.type || 'Other')}</span>
        <span class="slash-pin-chip">${esc(pinSummary(part) || '-')}</span>
      </span>
    </span>
  `;
}

// `focusParts(ids)` lets the camera view mark the parts under the cursor.
export function createSlashMenu({input, composer, parts, locked, onChange, focusParts}) {
  const popup = document.getElementById('chat-slash-popup');
  const list = document.getElementById('chat-slash-list');
  const hint = document.getElementById('chat-slash-multi-hint');
  let cursor = -1;
  let anchor = -1;
  let context = null;      // {start, end}: the "/query" being typed
  let editingChip = null;  // the chip being pointed at another part
  let closeTimer = 0;
  const selected = new Set();

  const items = () => [...list.querySelectorAll('li')];
  const itemId = item => item ? String(item.dataset.compId || '').trim() : '';
  const itemPart = item => findPart(parts(), itemId(item));
  const isOpen = () => !popup.classList.contains('hidden');
  // Shown and not fading out: only then do ↑/↓/Enter/Escape belong to the menu.
  const isShown = () => isOpen() && !popup.classList.contains('slash-popup-closing');

  function updateHint() {
    if (editingChip) { hint.textContent = HINT_EDIT; return; }
    hint.textContent = selected.size > 0 ? `${selected.size}개 선택됨, Enter로 한 번에 삽입` : HINT_DEFAULT;
  }

  function clearSelection() {
    selected.clear();
    anchor = -1;
    updateHint();
  }

  function updateItems() {
    const all = items();
    all.forEach((li, i) => {
      const on = selected.has(itemId(li));
      li.classList.toggle('active', i === cursor);
      li.classList.toggle('multi-selected', on);
      li.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    if (cursor >= 0 && all[cursor]) all[cursor].scrollIntoView({block: 'nearest'});
    const ids = new Set(selected);
    if (all[cursor]) ids.add(itemId(all[cursor]));
    focusParts([...ids].filter(Boolean));
    updateHint();
  }

  function show() {
    clearTimeout(closeTimer);
    closeTimer = 0;
    popup.classList.remove('hidden', 'slash-popup-closing');
    // Fade in from the closed state on the next frame, unless it was closed again meanwhile.
    requestAnimationFrame(() => {
      if (!popup.classList.contains('hidden') && !popup.classList.contains('slash-popup-closing')) popup.classList.add('slash-popup-visible');
    });
  }

  function close() {
    clearTimeout(closeTimer);
    popup.classList.remove('slash-popup-visible');
    popup.classList.add('slash-popup-closing');
    closeTimer = setTimeout(() => {
      popup.classList.add('hidden');
      popup.classList.remove('slash-popup-closing');
      list.innerHTML = '';
      closeTimer = 0;
    }, CLOSE_MS);
    cursor = -1;
    context = null;
    editingChip = null;
    clearSelection();
    focusParts([]);
  }

  function move(direction, extend) {
    const all = items();
    if (!all.length) return;
    const current = cursor >= 0 ? cursor : 0;
    if (extend) {
      if (anchor < 0) anchor = current;
      cursor = Math.max(0, Math.min(all.length - 1, current + direction));
      selected.clear();
      for (let i = Math.min(anchor, cursor); i <= Math.max(anchor, cursor); i++) {
        const id = itemId(all[i]);
        if (id) selected.add(id);
      }
    } else {
      cursor = (current + direction + all.length) % all.length;
      clearSelection();
      anchor = cursor;
    }
    updateItems();
  }

  function toggle(item, index) {
    const id = itemId(item);
    if (!id) return;
    cursor = index;
    anchor = cursor;
    if (selected.has(id)) selected.delete(id); else selected.add(id);
    updateItems();
  }

  // Inserts the selected parts (or `fallback`, or the cursor's part).
  function commit(fallback = null) {
    const all = items();
    const target = fallback || (cursor >= 0 ? all[cursor] : null);
    const chosen = all.filter(item => selected.has(itemId(item))).map(itemPart).filter(Boolean);
    const fallbackPart = itemPart(target);
    const toInsert = chosen.length ? chosen : fallbackPart ? [fallbackPart] : [];
    if (!toInsert.length) return false;
    if (editingChip) {
      composer.retarget(editingChip, toInsert[0]);
      onChange();
    } else if (context) {
      composer.replaceRangeWithChips(context.start, context.end, toInsert);
      onChange();
    }
    close();
    setTimeout(() => input.focus(), 0);
    return true;
  }

  function render(matched, focusId = '') {
    list.innerHTML = '';
    selected.clear();
    const focusIndex = focusId ? matched.findIndex(part => String(part?.id ?? '') === focusId) : -1;
    cursor = matched.length ? (focusId ? focusIndex : 0) : -1;
    if (cursor < 0 && matched.length) cursor = 0;
    anchor = cursor;
    matched.forEach((part, index) => {
      const li = document.createElement('li');
      const role = ioRole(part);
      li.className = `slash-item slash-item-${role}`;
      li.dataset.compId = String(part.id ?? '');
      li.dataset.ioRole = role;
      li.dataset.slashIndex = String(index);
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', 'false');
      li.innerHTML = itemHtml(part);
      li.addEventListener('mouseenter', () => { cursor = index; updateItems(); });
      li.addEventListener('focus', () => { cursor = index; updateItems(); });
      li.addEventListener('mousedown', event => event.preventDefault());
      li.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        if (!editingChip && context && (event.ctrlKey || event.metaKey)) { toggle(li, index); return; }
        if (!editingChip && selected.size > 0 && selected.has(itemId(li))) { commit(li); return; }
        selected.clear();
        cursor = index;
        commit(li);
      });
      list.append(li);
    });
    updateItems();
    show();
  }

  // On every input: open, update or close the menu for a "/query" before the caret.
  function onInput() {
    if (locked()) { close(); return; }
    if (editingChip) return;
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || !input.contains(selection.anchorNode)) { close(); return; }
    const caret = composer.caretOffset();
    const before = composer.plainText().slice(0, caret);
    const slash = before.lastIndexOf('/');
    if (slash === -1 || before.slice(slash).includes(' ')) { close(); return; }
    const matched = matchParts(parts(), before.slice(slash + 1));
    if (!matched.length) { close(); return; }
    context = {start: slash, end: caret};
    render(matched);
  }

  // A click on a chip in the input lists every part, the chip's own first in focus.
  function onInputClick(event) {
    const chip = event.target.closest('.mention-chip');
    if (!chip || !input.contains(chip)) return;
    event.preventDefault();
    editingChip = chip;
    context = null;
    const focusId = composer.chipPartId(chip);
    focusParts(focusId ? [focusId] : []);
    const all = [...parts()];
    if (!all.length) { close(); return; }
    render(all, focusId);
    setTimeout(() => input.focus(), 0);
  }

  // ↑/↓ (Shift: range), Enter and Escape while the menu is open. Returns true when handled.
  function onKeyDown(event) {
    if (!isShown() || !items().length) return false;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      move(event.key === 'ArrowDown' ? 1 : -1, event.shiftKey && !editingChip);
      return true;
    }
    if (event.key === 'Enter') { event.preventDefault(); commit(); return true; }
    if (event.key === 'Escape') { close(); return true; }
    return false;
  }

  document.addEventListener('click', event => {
    if (isOpen() && !popup.contains(event.target) && !input.contains(event.target)) close();
  });

  return {onInput, onInputClick, onKeyDown, close};
}
