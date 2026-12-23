import { icon as lucide } from './icons.js';

// Theme preference: "system" (default), "light" or "dark". Stored in localStorage.
const key = 'ideapress_theme';
export const themes = ['system', 'light', 'dark'];
const labels = { system: 'themeSystem', light: 'themeLight', dark: 'themeDark' };
const icons = { system: 'monitor', light: 'sun', dark: 'moon' };
let translate = value => value;

export function storedTheme() {
  try {
    const value = localStorage.getItem(key);
    if (value === 'light' || value === 'dark' || value === 'system') return value;
  } catch { /* Storage may be unavailable. */ }
  return 'system';
}

function icon(name) {
  return lucide(icons[name] || 'monitor');
}

export function applyTheme(value = storedTheme()) {
  const root = document.documentElement;
  if (value === 'light' || value === 'dark') root.dataset.theme = value;
  else delete root.dataset.theme;
  for (const button of document.querySelectorAll('[data-theme-toggle]')) {
    const label = translate(labels[value] || labels.system);
    button.replaceChildren(icon(value));
    if (button.dataset.themeToggle !== 'icon') {
      const text = document.createElement('span');
      text.textContent = label;
      button.append(text);
    }
    button.setAttribute('aria-label', label);
    button.title = label;
    button.dataset.current = value;
  }
}

export function setupTheme(t = value => value) {
  translate = t;
  applyTheme();
  for (const button of document.querySelectorAll('[data-theme-toggle]')) {
    button.addEventListener('click', () => {
      const order = themes;
      const next = order[(order.indexOf(storedTheme()) + 1) % order.length];
      try { localStorage.setItem(key, next); } catch { /* Ignore. */ }
      applyTheme(next);
    });
  }
}
