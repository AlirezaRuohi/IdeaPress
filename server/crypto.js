import { createCipheriv, createDecipheriv, randomBytes, timingSafeEqual, createHash } from 'node:crypto';
export const token = () => randomBytes(32).toString('base64url');
export const digest = value => createHash('sha256').update(value).digest('hex');
export function equal(a = '', b = '') {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export function vault(key) {
  const bytes = Buffer.from(key || '', 'hex');
  if (bytes.length !== 32) throw new Error('ENCRYPTION_KEY must be 64 hexadecimal characters');
  return {
    encrypt(value) {
      const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', bytes, iv);
      const content = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
      return [iv, cipher.getAuthTag(), content].map(x => x.toString('base64')).join('.');
    },
    decrypt(value) {
      const [iv, tag, content] = value.split('.').map(x => Buffer.from(x, 'base64'));
      const cipher = createDecipheriv('aes-256-gcm', bytes, iv); cipher.setAuthTag(tag);
      return JSON.parse(Buffer.concat([cipher.update(content), cipher.final()]).toString());
    }
  };
}
