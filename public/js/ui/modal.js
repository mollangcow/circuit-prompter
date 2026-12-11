// Modals are `.modal-backdrop` elements shown by removing `.hidden`.
// A click on the backdrop itself, or Escape, closes the top-most open modal.

const closers = new Map();

export function openModal(id) {
  document.getElementById(id)?.classList.remove('hidden');
}

export function closeModal(id) {
  const el = document.getElementById(id);
  if (!el || el.classList.contains('hidden')) return;
  el.classList.add('hidden');
  closers.get(id)?.();
}

// Run `fn` whenever the modal `id` closes (backdrop, Escape, or closeModal).
export const onModalClose = (id, fn) => closers.set(id, fn);

export const openModals = () => [...document.querySelectorAll('.modal-backdrop:not(.hidden)')];

export function installModals() {
  document.addEventListener('click', event => {
    const backdrop = event.target;
    if (backdrop instanceof Element && backdrop.classList.contains('modal-backdrop') && backdrop.id) closeModal(backdrop.id);
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    const top = openModals().at(-1);
    if (top?.id) { event.preventDefault(); closeModal(top.id); }
  });
  document.addEventListener('click', event => {
    const button = event.target instanceof Element && event.target.closest('[data-close-modal]');
    if (button) closeModal(button.dataset.closeModal);
  });
}
