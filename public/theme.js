// Theme preference: "system" (default), "light" or "dark". Stored in localStorage.
const key = 'ideapress_theme';
export const themes = ['system', 'light', 'dark'];
const labels = { system: 'themeSystem', light: 'themeLight', dark: 'themeDark' };
const icons = {
  system: '<path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 0v18"/>',
  light: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  dark: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z"/>'
};
let translate = value => value;

export function storedTheme() {
  try {
    const value = localStorage.getItem(key);
    if (value === 'light' || value === 'dark' || value === 'system') return value;
  } catch { /* Storage may be unavailable. */ }
  return 'system';
}

function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.65');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = icons[name];
  return svg;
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
