import { localeData } from './locale-data.js';

export const locales = Object.keys(localeData);

export function resolveLocale(value) {
  if (typeof value !== 'string') return undefined;
  const tag = value.trim().replaceAll('_', '-').toLowerCase();
  if (tag === 'zh' || /^zh-(cn|sg)(-|$)/.test(tag)) return 'zh-Hans';
  if (/^zh-(tw|hk|mo)(-|$)/.test(tag)) return 'zh-Hant';
  if (tag === 'pt' || tag.startsWith('pt-')) return 'pt-BR';
  return locales.find(code => code.toLowerCase() === tag)
    || locales.find(code => tag.startsWith(code.toLowerCase() + '-'));
}

export function localeInfo(code) {
  return localeData[resolveLocale(code) || 'en'];
}

export function message(code, key) {
  return localeInfo(code).messages[key] ?? localeData.en.messages[key];
}
