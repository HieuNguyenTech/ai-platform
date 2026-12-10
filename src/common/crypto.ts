import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { getConfig } from './config';

/** Khóa AES-256 suy ra từ ENCRYPTION_KEY (chuỗi bất kỳ, nên >= 32 ký tự ngẫu nhiên). */
function key(): Buffer {
  const secret = getConfig().encryptionKey;
  if (!secret) throw new Error('ENCRYPTION_KEY is not set');
  return createHash('sha256').update(secret).digest();
}

/** Mã hóa AES-256-GCM, kết quả dạng `v1:<iv>:<tag>:<data>` (base64url). */
export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return ['v1', iv, c.getAuthTag(), data].map((p) => (typeof p === 'string' ? p : p.toString('base64url'))).join(':');
}

export function decryptSecret(enc: string): string {
  const [v, iv, tag, data] = enc.split(':');
  if (v !== 'v1' || !iv || !tag || !data) throw new Error('bad secret format');
  const d = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64url'));
  d.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(data, 'base64url')), d.final()]).toString('utf8');
}
