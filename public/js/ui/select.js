// Custom select: a hidden <select> stays the source of truth (value, options,
// change events) while a trigger button and a listbox menu draw it.
// The trigger is `#<id>-trigger` and the menu `#<id>-menu` unless the page
// already has them (options.triggerId / menuId).

const bindings = new WeakMap();
let dismissInstalled = false;

function fieldLabel(select) {
  const explicit = select.getAttribute('aria-label');
  if (explicit) return explicit;
  const label = select.id && document.querySelector(`label[for="${select.id}"]`);
  return label ? label.textContent.trim() : '선택';
}

function optionLabel(select, option, mode) {
  if (!option) return '';
  const binding = bindings.get(select);
  if (binding?.getLabel) return binding.getLabel(option, mode, select);
  return String(option.textContent || '').trim();
}

export function closeCustomSelectMenu(select) {
  const binding = bindings.get(select);
  if (!binding) return;
  binding.menu.classList.add('hidden');
  binding.trigger.setAttribute('aria-expanded', 'false');
}

export function closeAllCustomSelectMenus(except = null) {
  const keep = except ? bindings.get(except) : null;
  document.querySelectorAll('.custom-select-menu').forEach(menu => {
    if (keep?.menu === menu) return;
    menu.classList.add('hidden');
    menu.style.removeProperty('--custom-select-menu-left');
    menu.style.removeProperty('--custom-select-menu-right');
    menu.style.removeProperty('--custom-select-menu-width');
  });
  document.querySelectorAll('.custom-select-trigger[aria-expanded="true"]').forEach(trigger => {
    if (keep?.trigger === trigger) return;
    trigger.setAttribute('aria-expanded', 'false');
  });
}

// Redraw the trigger and rebuild the menu from the select's options.
export function syncCustomSelect(select) {
  const binding = bindings.get(select);
  if (!select || !binding) return;
  const {trigger, preview, menu} = binding;
  const selected = select.options[select.selectedIndex] || select.options[0] || null;
  const previewText = optionLabel(select, selected, 'preview');
  preview.textContent = previewText;
  trigger.title = optionLabel(select, selected, 'menu') || previewText;
  trigger.disabled = select.disabled;
  menu.innerHTML = '';

  // A title another feature may set on the menu (data-menu-title), shown first.
  if (menu.dataset.menuTitle) {
    const title = document.createElement('div');
    title.className = 'custom-select-menu-title';
    title.setAttribute('role', 'presentation');
    title.textContent = menu.dataset.menuTitle;
    menu.append(title);
  }
  if (binding.menuHeaderText) {
    const header = document.createElement('div');
    header.className = `custom-select-menu-header ${binding.menuHeaderClass}`.trim();
    header.setAttribute('role', 'presentation');
    header.textContent = binding.menuHeaderText;
    menu.append(header);
  }
  for (const option of select.options) {
    const item = document.createElement('button');
    const text = optionLabel(select, option, 'menu');
    item.type = 'button';
    item.className = `custom-select-menu-item ${binding.itemClass}`.trim();
    item.setAttribute('role', 'option');
    item.setAttribute('aria-selected', String(option.value === select.value));
    item.dataset.value = option.value;
    item.textContent = text;
    item.title = text;
    item.disabled = option.disabled || select.disabled;
    item.addEventListener('click', () => {
      if (item.disabled) return;
      const previous = select.value;
      select.value = option.value;
      if (select.value !== previous) select.dispatchEvent(new Event('change', {bubbles: true}));
      else syncCustomSelect(select);
      closeCustomSelectMenu(select);
    });
    menu.append(item);
  }
  binding.onSync?.(binding, select);
}

// Place the menu under the trigger, right-aligned to it and kept inside the window.
export function positionCustomSelectMenu(select) {
  const binding = bindings.get(select);
  if (!binding || binding.menu.classList.contains('hidden')) return;
  const {menu, trigger} = binding;
  const triggerRect = trigger.getBoundingClientRect();
  const parentRect = menu.offsetParent ? menu.offsetParent.getBoundingClientRect() : null;
  if (!parentRect) return;
  const margin = 12;
  const minWidth = Math.max(triggerRect.width, 120);
  const maxWidth = Math.max(minWidth, window.innerWidth - margin * 2);
  const width = Math.min(Math.max(menu.scrollWidth || 0, minWidth), maxWidth);
  const left = Math.max(margin, Math.min(triggerRect.right - width, window.innerWidth - margin - width));
  menu.style.setProperty('--custom-select-menu-left', `${left - parentRect.left}px`);
  menu.style.setProperty('--custom-select-menu-right', 'auto');
  menu.style.setProperty('--custom-select-menu-width', `${width}px`);
}

export function openCustomSelectMenu(select) {
  const binding = bindings.get(select);
  if (!select || !binding || select.disabled) return;
  closeAllCustomSelectMenus(select);
  syncCustomSelect(select);
  binding.menu.classList.remove('hidden');
  binding.trigger.setAttribute('aria-expanded', 'true');
  requestAnimationFrame(() => positionCustomSelectMenu(select));
}

// A click anywhere else, or Escape, closes every open menu.
function installDismiss() {
  if (dismissInstalled) return;
  dismissInstalled = true;
  document.addEventListener('click', () => closeAllCustomSelectMenus());
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') closeAllCustomSelectMenus();
  });
}

const addClasses = (el, names) => names && el.classList.add(...names.split(' ').filter(Boolean));

// options: triggerId, previewId, menuId (existing elements to use), triggerLabel
// (a prefix shown in the trigger), triggerClass, previewClass, menuClass,
// itemClass, menuHeaderText, menuHeaderClass, menuLabel, getLabel(option, mode)
// with mode 'preview' (trigger) or 'menu', and onSync(binding) run after each redraw.
export function bindCustomSelect(select, options = {}) {
  if (!select) return null;
  const existing = bindings.get(select);
  if (existing) {
    syncCustomSelect(select);
    return existing;
  }
  installDismiss();
  const baseId = select.id || `custom-select-${Math.random().toString(36).slice(2)}`;

  let trigger = options.triggerId ? document.getElementById(options.triggerId) : null;
  if (!trigger) {
    trigger = document.createElement('button');
    trigger.id = `${baseId}-trigger`;
    select.insertAdjacentElement('afterend', trigger);
  }
  trigger.type = 'button';
  trigger.classList.add('custom-select-trigger');
  addClasses(trigger, options.triggerClass);
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');
  if (options.triggerLabel) {
    const prefix = document.createElement('span');
    prefix.className = 'custom-select-prefix';
    prefix.textContent = options.triggerLabel;
    trigger.prepend(prefix);
  }

  let preview = options.previewId ? document.getElementById(options.previewId) : null;
  if (!preview) {
    preview = trigger.querySelector('.custom-select-preview') || document.createElement('span');
    trigger.append(preview);
  }
  preview.classList.add('custom-select-preview');
  addClasses(preview, options.previewClass);

  let menu = options.menuId ? document.getElementById(options.menuId) : null;
  if (!menu) {
    menu = document.createElement('div');
    menu.id = `${baseId}-menu`;
    trigger.insertAdjacentElement('afterend', menu);
  }
  menu.classList.add('custom-select-menu', 'hidden');
  addClasses(menu, options.menuClass);
  menu.setAttribute('role', 'listbox');
  menu.setAttribute('aria-label', options.menuLabel || fieldLabel(select));
  trigger.setAttribute('aria-controls', menu.id);
  select.classList.add('custom-select-source');

  const binding = {
    trigger, preview, menu,
    itemClass: options.itemClass || '',
    menuHeaderText: options.menuHeaderText || '',
    menuHeaderClass: options.menuHeaderClass || '',
    getLabel: options.getLabel || null,
    onSync: options.onSync || null,
  };
  bindings.set(select, binding);

  trigger.addEventListener('click', event => {
    event.stopPropagation();
    if (menu.classList.contains('hidden')) openCustomSelectMenu(select);
    else closeCustomSelectMenu(select);
  });
  trigger.addEventListener('keydown', event => {
    if (!['ArrowDown', 'Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    openCustomSelectMenu(select);
  });
  menu.addEventListener('click', event => event.stopPropagation());
  menu.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    closeCustomSelectMenu(select);
    trigger.focus();
  });
  select.addEventListener('change', () => syncCustomSelect(select));
  syncCustomSelect(select);
  return binding;
}

export const customSelectBinding = select => bindings.get(select) || null;
