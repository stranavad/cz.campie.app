// The small-event filter of a guide is a checkbox and a CSS rule; this keeps the choice in localStorage, so
// it holds on the next guide too.

const STORAGE_KEY = 'campie.kit.small.v1';

const input = document.querySelector<HTMLInputElement>('[data-small-filter]');

if (input !== null) {
  try {
    input.checked = localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    // Storage blocked: the filter still works on this page.
  }
  input.addEventListener('change', () => {
    try {
      if (input.checked) {
        localStorage.setItem(STORAGE_KEY, '1');
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // As above.
    }
  });
}
