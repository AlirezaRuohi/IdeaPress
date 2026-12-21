// Merge the new keys into public/locale-data.js for every one of the 21 locales.
// Run: node tools/apply-locale-keys.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import a from './locale-keys-a.mjs';
import b from './locale-keys-b.mjs';
import c from './locale-keys-c.mjs';
import d from './locale-keys-d.mjs';

const file = new URL('../public/locale-data.js', import.meta.url);
const source = readFileSync(file, 'utf8');
const match = source.match(/export const localeData = (\{[\s\S]*\});\s*$/);
if (!match) throw new Error('localeData block not found');
const data = JSON.parse(match[1]);

const all = { ...a, ...b, ...c, ...d };
const locales = Object.keys(data);
const missing = [];
for (const [key, values] of Object.entries(all)) {
  for (const loc of locales) {
    const value = values[loc] ?? values.en;
    if (value === undefined) {
      missing.push(`${key}:${loc}`);
      continue;
    }
    data[loc].messages[key] = value;
  }
}
if (missing.length) {
  console.error('Missing values for:', missing.join(', '));
  process.exit(1);
}

const out = `// Locale data for the 21 supported languages. Generated structure, edit by hand is fine.\nexport const localeData = ${JSON.stringify(data, null, 2)};\n`;
writeFileSync(file, out);

let total = 0;
for (const loc of locales) total += Object.keys(data[loc].messages).length;
console.log(`locales: ${locales.length}, keys per locale: ${Object.keys(data.fa.messages).length}, total strings: ${total}`);
