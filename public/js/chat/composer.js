// The chat input (#chat-input, contenteditable): plain-text paste, caret
// helpers, mention chips for plan parts, and the plain text the AI receives
// (a chip becomes its part's current name).
import {findPart} from './parts.js';

const isChip = node => node?.nodeType === Node.ELEMENT_NODE && node.classList?.contains('mention-chip');

function chipOf(node) {
  const el = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
  return el ? (isChip(el) ? el : el.closest?.('.mention-chip')) : null;
}

function deepest(node, direction) {
  let current = node;
  while (current?.nodeType === Node.ELEMENT_NODE) {
    const next = direction === 'previous' ? current.lastChild : current.firstChild;
    if (!next) break;
    current = next;
  }
  return current;
}

function adjacent(node, root, direction) {
  for (let current = node; current && current !== root; current = current.parentNode) {
    const sibling = direction === 'previous' ? current.previousSibling : current.nextSibling;
    if (sibling) return deepest(sibling, direction);
  }
  return null;
}

// Whitespace-only text (or an element holding only that), which shows as a gap.
function isSpacer(node) {
  if (!node) return false;
  if (node.nodeType === Node.TEXT_NODE) return !String(node.nodeValue || '').replace(/[\s ​‌‍]/g, '');
  if (node.nodeType !== Node.ELEMENT_NODE || isChip(node) || node.tagName === 'BR') return false;
  return [...node.childNodes].every(isSpacer);
}

function meaningfulAdjacent(node, root, direction) {
  let current = adjacent(node, root, direction);
  while (current && isSpacer(current)) current = adjacent(current, root, direction);
  return current;
}

// The text position `offset` characters into `root` (text nodes only).
function textPosition(root, offset) {
  let remaining = Math.max(0, offset);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
  let node = walker.nextNode();
  if (!node) {
    const empty = document.createTextNode('');
    root.append(empty);
    return {node: empty, offset: 0};
  }
  while (node) {
    const length = (node.nodeValue || '').length;
    if (remaining <= length) return {node, offset: remaining};
    remaining -= length;
    const next = walker.nextNode();
    if (!next) return {node, offset: length};
    node = next;
  }
  return null;
}

export function createComposer({input, parts, locked}) {
  const container = input.closest('.chat-input-container');
  const changed = () => input.dispatchEvent(new Event('input', {bubbles: true}));

  // A chip shows its part's current name; the stored name is the fallback for a part that is gone.
  function chipName(chip) {
    const part = findPart(parts(), chip.dataset.compId);
    return part?.name ? String(part.name).trim() : String(chip.dataset.name || chip.textContent || '').trim();
  }

  function serialize(node) {
    if (!node) return '';
    if (node.nodeType === Node.TEXT_NODE) return node.nodeValue || '';
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    if (isChip(node)) {
      const name = chipName(node);
      if (name) {
        node.dataset.name = name;
        if (node.textContent !== name) node.textContent = name;
      }
      return name || '';
    }
    if (node.tagName === 'BR') return '\n';
    let out = '';
    node.childNodes.forEach(child => { out += serialize(child); });
    return out;
  }

  const plainText = () => serialize(input).replace(/ /g, ' ');

  const isEmpty = () => !plainText().replace(/​/g, '').trim() && !input.querySelector('.mention-chip');

  // Marks the input (and its container) empty; with `clean`, an empty input loses stray <br>s.
  function syncEmpty({clean = false} = {}) {
    const empty = isEmpty();
    if (empty && clean && input.innerHTML !== '') input.innerHTML = '';
    input.classList.toggle('is-empty', empty);
    container?.classList.toggle('is-chat-input-empty', empty);
    return empty;
  }

  function clear() {
    input.innerHTML = '';
    syncEmpty();
  }

  // Part ids of the chips in the input, in order.
  function chipIds() {
    const list = parts();
    return [...input.querySelectorAll('.mention-chip')].map(chip => {
      const part = findPart(list, chip.dataset.compId);
      return part ? part.id : chip.dataset.compId || '';
    }).filter(id => id !== '');
  }

  function selectionRange() {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return null;
    const range = selection.getRangeAt(0);
    return input.contains(range.startContainer) && input.contains(range.endContainer) ? range : null;
  }

  function caretToEnd() {
    const range = document.createRange();
    range.selectNodeContents(input);
    range.collapse(false);
    const selection = window.getSelection();
    if (!selection) return false;
    selection.removeAllRanges();
    selection.addRange(range);
    input.focus();
    return true;
  }

  function caretAfter(node) {
    if (!node) return;
    const range = document.createRange();
    range.setStartAfter(node);
    range.collapse(true);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    input.focus();
  }

  // Characters before the caret, as plainText counts them (falls back to the end).
  function caretOffset() {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return plainText().length;
    const range = selection.getRangeAt(0);
    if (!input.contains(range.endContainer)) return plainText().length;
    const before = range.cloneRange();
    before.selectNodeContents(input);
    before.setEnd(range.endContainer, range.endOffset);
    return before.toString().length;
  }

  // Two chips side by side touch: the whitespace between them goes.
  function removeGapsBetweenChips() {
    const walker = document.createTreeWalker(input, NodeFilter.SHOW_ALL, {
      acceptNode: node => node !== input && isSpacer(node) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP,
    });
    const removable = [];
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (chipOf(meaningfulAdjacent(node, input, 'previous')) && chipOf(meaningfulAdjacent(node, input, 'next'))) removable.push(node);
    }
    removable
      .filter(node => !removable.some(parent => parent !== node && parent.contains(node)))
      .forEach(node => node.remove());
  }

  function createChip(part) {
    const chip = document.createElement('span');
    chip.className = 'mention-chip';
    chip.contentEditable = 'false';
    chip.draggable = true;
    const id = part.id === undefined || part.id === null ? '' : String(part.id);
    const name = String(part.name || '').trim() || 'Unknown';
    chip.dataset.name = name;
    if (id) chip.dataset.compId = id;
    chip.textContent = name;
    chip.title = '클릭해서 다른 부품으로 변경';
    chip.addEventListener('dragstart', event => {
      chip.classList.add('is-dragging');
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'copyMove';
        event.dataTransfer.setData('text/plain', chip.dataset.name || chip.textContent || '');
      }
    });
    chip.addEventListener('dragend', () => chip.classList.remove('is-dragging'));
    return chip;
  }

  function insertChipsAt(range, list) {
    range.deleteContents();
    const frag = document.createDocumentFragment();
    let last = null;
    for (const part of list) { last = createChip(part); frag.append(last); }
    range.insertNode(frag);
    removeGapsBetweenChips();
    input.normalize();
    return last;
  }

  // Replaces plainText characters [start, end) (the "/query") with chips.
  function replaceRangeWithChips(start, end, list) {
    const safe = list.filter(Boolean);
    if (!safe.length) return false;
    const from = textPosition(input, start), to = textPosition(input, end);
    if (!from || !to) return false;
    const range = document.createRange();
    range.setStart(from.node, from.offset);
    range.setEnd(to.node, to.offset);
    const last = insertChipsAt(range, safe);
    if (last) caretAfter(last);
    return true;
  }

  // Inserts chips for `list` at the caret (or at the end). Returns false when nothing was inserted.
  function insertParts(list) {
    if (locked()) return false;
    const seen = new Set();
    const safe = list.filter(part => {
      if (!part || part.id === undefined || part.id === null || !part.name || seen.has(String(part.id))) return false;
      seen.add(String(part.id));
      return true;
    });
    if (!safe.length) return false;
    if (!input.contains(document.activeElement)) caretToEnd();
    let range = selectionRange();
    if (!range) { caretToEnd(); range = selectionRange(); }
    if (!range) return false;
    const last = insertChipsAt(range, safe);
    removeGapsBetweenChips();
    if (last) caretAfter(last);
    changed();
    return true;
  }

  // Points a chip at another part.
  function retarget(chip, part) {
    chip.dataset.name = part.name;
    chip.dataset.compId = String(part.id);
    chip.textContent = part.name;
  }

  // The part a chip refers to: its id, or else a part with its name.
  function chipPartId(chip) {
    const list = parts();
    const id = String(chip.dataset.compId || '').trim();
    if (id && findPart(list, id)) return id;
    const names = [chip.dataset.name, chip.textContent].map(v => String(v || '').trim().toLowerCase()).filter(Boolean);
    const match = names.length ? list.find(part => names.includes(String(part.name || '').trim().toLowerCase())) : null;
    return match ? String(match.id) : id;
  }

  // Pasted content goes in as plain text, line breaks as <br>.
  function pastePlain(event) {
    event.preventDefault();
    if (locked()) return;
    const text = String(event.clipboardData?.getData('text/plain') || '').replace(/\r\n?/g, '\n');
    if (!text) return;
    let range = selectionRange();
    if (!range) { caretToEnd(); range = selectionRange(); }
    if (!range) return;
    range.deleteContents();
    const frag = document.createDocumentFragment();
    let last = null;
    text.split('\n').forEach((line, i) => {
      if (i > 0) { last = document.createElement('br'); frag.append(last); }
      if (line) { last = document.createTextNode(line); frag.append(last); }
    });
    if (!last) return;
    range.insertNode(frag);
    caretAfter(last);
    changed();
  }

  // Chips inside a text selection get a highlight (they cannot show the selection themselves).
  function highlightSelectedChips() {
    const chips = [...input.querySelectorAll('.mention-chip')];
    if (!chips.length) return;
    const selection = window.getSelection();
    const intersects = (range, node) => { try { return range.intersectsNode(node); } catch { return false; } };
    const ranges = [];
    if (selection && !selection.isCollapsed) {
      for (let i = 0; i < selection.rangeCount; i++) {
        const range = selection.getRangeAt(i);
        if (intersects(range, input)) ranges.push(range);
      }
    }
    chips.forEach(chip => chip.classList.toggle('is-selection-highlighted', ranges.some(range => intersects(range, chip))));
  }

  return {
    plainText, isEmpty, syncEmpty, clear, chipIds, caretOffset, removeGapsBetweenChips,
    replaceRangeWithChips, insertParts, retarget, chipPartId, pastePlain, highlightSelectedChips,
  };
}
