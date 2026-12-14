import { isIP } from 'node:net';

export type ParamType = 'string' | 'number' | 'integer' | 'boolean';
export type ParamIn = 'path' | 'query' | 'body';

export interface ToolParam {
  name: string;
  type: ParamType;
  description: string;
  required: boolean;
  in: ParamIn;
}

export const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
export const PARAM_TYPES: ParamType[] = ['string', 'number', 'integer', 'boolean'];

export interface BuiltRequest {
  url: string;
  method: string;
  body?: string;
}

/** Ép một giá trị Dify gửi lên (thường là chuỗi) về đúng kiểu đã khai báo; null nếu sai kiểu. */
export function coerce(type: ParamType, v: unknown): string | number | boolean | null {
  if (type === 'string') return typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? String(v) : null;
  if (type === 'boolean') {
    if (typeof v === 'boolean') return v;
    if (v === 'true') return true;
    if (v === 'false') return false;
    return null;
  }
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  if (!Number.isFinite(n)) return null;
  if (type === 'integer' && !Number.isInteger(n)) return null;
  return n;
}

/** Dựng request từ khai báo công cụ + tham số bot truyền vào. Ném Error(thông điệp tiếng Việt) khi tham số sai. */
export function buildRequest(tool: { method: string; url: string; params: ToolParam[] }, args: Record<string, unknown>): BuiltRequest {
  let url = tool.url;
  const query = new URLSearchParams();
  const body: Record<string, unknown> = {};
  for (const p of tool.params) {
    const raw = args[p.name];
    if (raw === undefined || raw === null || raw === '') {
      if (p.required) throw new Error(`Thiếu tham số bắt buộc "${p.name}"`);
      continue;
    }
    const v = coerce(p.type, raw);
    if (v === null) throw new Error(`Tham số "${p.name}" phải là ${p.type}`);
    if (p.in === 'path') url = url.split(`{${p.name}}`).join(encodeURIComponent(String(v)));
    else if (p.in === 'query') query.set(p.name, String(v));
    else body[p.name] = v;
  }
  const qstr = query.toString();
  if (qstr) url += (url.includes('?') ? '&' : '?') + qstr;
  const hasBody = Object.keys(body).length > 0;
  return { url, method: tool.method, body: hasBody ? JSON.stringify(body) : undefined };
}

/** Địa chỉ IP không được phép gọi tới (loopback, mạng nội bộ, link-local/metadata đám mây). */
export function isPrivateIp(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split('.').map(Number);
    return (
      a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224
    );
  }
  if (v === 6) {
    const s = ip.toLowerCase();
    if (s === '::1' || s === '::') return true;
    if (s.startsWith('::ffff:')) return isPrivateIp(s.slice(7));
    return /^f[cd]/.test(s) || /^fe[89ab]/.test(s);
  }
  return true;
}

/** Tên placeholder {x} trong URL. */
export function pathPlaceholders(url: string): string[] {
  return [...url.matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map((m) => m[1]);
}

/** Lược đồ OpenAPI 3 cho các công cụ gắn với một chatbot, để dán vào Dify (Tools → Custom → Import schema). */
export function toOpenApi(
  title: string,
  serverUrl: string,
  tools: { name: string; description: string; params: ToolParam[] }[],
) {
  const paths: Record<string, unknown> = {};
  for (const t of tools) {
    const props: Record<string, unknown> = {};
    const required: string[] = [];
    for (const p of t.params) {
      props[p.name] = { type: p.type, description: p.description };
      if (p.required) required.push(p.name);
    }
    paths[`/${t.name}`] = {
      post: {
        operationId: t.name,
        summary: t.description,
        description: t.description,
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { type: 'object', properties: props, ...(required.length ? { required } : {}) } } },
        },
        responses: { '200': { description: 'Kết quả công cụ', content: { 'application/json': { schema: { type: 'object' } } } } },
      },
    };
  }
  return { openapi: '3.0.1', info: { title, version: '1.0.0' }, servers: [{ url: serverUrl }], paths };
}
