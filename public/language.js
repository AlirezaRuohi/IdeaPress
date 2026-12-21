import { locales, localeInfo, message, resolveLocale } from './locales.js';

const preferenceKey = 'ideapress_language';
let saved;
try { saved = localStorage.getItem(preferenceKey); } catch { /* Storage may be unavailable. */ }
export const language = resolveLocale(new URL(location.href).searchParams.get('lang'))
  || resolveLocale(saved)
  || 'fa';
export const t = key => message(language, key);
export const copy = (persian, english) => language === 'fa' ? persian : english;

export function translate(root = document) {
  for (const element of root.querySelectorAll('[data-i18n]')) {
    element.textContent = t(element.dataset.i18n);
  }
  for (const element of root.querySelectorAll('[data-i18n-label]')) {
    element.setAttribute('aria-label', t(element.dataset.i18nLabel));
    if (element.hasAttribute('title')) element.title = t(element.dataset.i18nLabel);
  }
}

export function setupLanguage() {
  document.documentElement.lang = language;
  document.documentElement.dir = localeInfo(language).dir;
  document.title = 'IdeaPress — ' + t('connect');
  translate(document);
  for (const select of document.querySelectorAll('[data-language-picker]')) {
    select.setAttribute('aria-label', t('language'));
    select.classList.add('native-choice');
    select.dataset.languagePicker = 'ready';
    if (select.options.length) continue;
    for (const code of locales) {
      const option = new Option(localeInfo(code).label, code, false, code === language);
      option.lang = code;
      select.add(option);
    }
    select.addEventListener('change', () => {
      const code = resolveLocale(select.value);
      if (!code || code === language) return;
      const url = new URL(location.href);
      try {
        localStorage.setItem(preferenceKey, code);
        url.searchParams.delete('lang');
      } catch {
        url.searchParams.set('lang', code);
      }
      history.replaceState(history.state, '', url);
      location.reload();
    });
  }
}
