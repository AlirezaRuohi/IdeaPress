import { readFileSync } from 'node:fs';
import { pluginFiles as files, pluginArchive as archive } from './plugin-content.js';
export { pluginVersion } from './plugin-content.js';
const license=()=>readFileSync(new URL('../LICENSE',import.meta.url),'utf8');
export const pluginFiles=(url,locale)=>files(url,license(),locale);
export const pluginArchive=(url,locale)=>archive(url,license(),locale);
