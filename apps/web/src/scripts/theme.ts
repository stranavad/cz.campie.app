// Light/dark theme switcher in the header. Default follows browser preference until toggled.
const STORAGE_KEY = 'campie-theme';
const media = window.matchMedia('(prefers-color-scheme: dark)');

type Theme = 'light' | 'dark';

function effectiveTheme(): Theme {
  const attr = document.documentElement.dataset.theme;
  if (attr === 'light' || attr === 'dark') {
    return attr;
  }
  return media.matches ? 'dark' : 'light';
}

function updateButton(button: HTMLButtonElement) {
  const dark = effectiveTheme() === 'dark';
  const label = dark ? (button.dataset.labelLight ?? '') : (button.dataset.labelDark ?? '');
  button.setAttribute('aria-label', label);
  button.title = label;
}

const button = document.querySelector<HTMLButtonElement>('[data-theme-toggle]');
if (button !== null) {
  button.hidden = false;
  updateButton(button);

  button.addEventListener('click', () => {
    const next: Theme = effectiveTheme() === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Private browsing / storage disabled; theme still applies for this session.
    }
    updateButton(button);
  });

  media.addEventListener('change', () => updateButton(button));
}
