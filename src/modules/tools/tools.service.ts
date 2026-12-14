import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { Pool } from 'pg';
import { getConfig } from '../../common/config';
import { decryptSecret, encryptSecret } from '../../common/crypto';
import { paginated, parseList, qs } from '../../common/pagination';
import { InjectPool } from '../../db/db.module';
import { buildRequest, isPrivateIp, METHODS, PARAM_TYPES, pathPlaceholders, toOpenApi, ToolParam } from './http-call';

const NAME_RE = /^[a-z][a-z0-9_]{1,63}$/;
const HEADER_RE = /^[A-Za-z0-9-]{1,64}$/;
const FORBIDDEN_HEADERS = new Set(['host', 'content-length', 'connection', 'transfer-encoding']);
const MAX_RESPONSE_BYTES = 64 * 1024;
const MAX_PREVIEW = 2000;
const isStr = (v: unknown): v is string => typeof v === 'string';

export interface ToolInput {
  name?: string;
  description?: string;
  method?: string;
  url?: string;
  /** undefined = giữ nguyên; null hoặc {} = xóa; object = thay toàn bộ. */
  headers?: Record<string, string> | null;
  params?: Partial<ToolParam>[];
  timeoutMs?: number;
  enabled?: boolean;
  slugs?: string[];
}

interface ToolRow {
  id: string;
  name: string;
  description: string;
  method: string;
  url: string;
  headers_enc: string | null;
  params: ToolParam[];
  timeout_ms: number;
  enabled: boolean;
}

export interface CallResult {
  ok: boolean;
  status: number | null;
  data: unknown;
  error?: string;
  latencyMs: number;
}

@Injectable()
export class ToolsService {
  constructor(@InjectPool() private readonly pool: Pool) {}

  // ---------- khai báo công cụ ----------

  private clean(body: ToolInput, current?: ToolRow) {
    const name = body.name !== undefined ? String(body.name).trim() : current?.name;
    if (!name || !NAME_RE.test(name)) throw new BadRequestException('name: chữ thường, số, gạch dưới; bắt đầu bằng chữ cái (2–64 ký tự)');
    const description = (body.description !== undefined ? String(body.description) : current?.description ?? '').trim();
    if (description.length < 10 || description.length > 1000) throw new BadRequestException('description: 10–1000 ký tự, mô tả để model biết khi nào dùng công cụ');
    const method = (body.method !== undefined ? String(body.method) : current?.method ?? 'GET').toUpperCase();
    if (!METHODS.includes(method)) throw new BadRequestException(`method phải là một trong: ${METHODS.join(', ')}`);

    const url = (body.url !== undefined ? String(body.url) : current?.url ?? '').trim();
    let parsed: URL;
    try {
      parsed = new URL(url.replace(/\{[a-zA-Z0-9_]+\}/g, 'x'));
    } catch {
      throw new BadRequestException('url không hợp lệ');
    }
    if (!['http:', 'https:'].includes(parsed.protocol)) throw new BadRequestException('url phải bắt đầu bằng http:// hoặc https://');
    if (parsed.username || parsed.password) throw new BadRequestException('url không được chứa tài khoản/mật khẩu, hãy dùng headers');

    const rawParams = body.params !== undefined ? body.params : current?.params ?? [];
    if (!Array.isArray(rawParams) || rawParams.length > 20) throw new BadRequestException('params: tối đa 20 tham số');
    const params: ToolParam[] = rawParams.map((p) => {
      const pname = isStr(p?.name) ? p.name.trim() : '';
      if (!/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(pname)) throw new BadRequestException(`Tên tham số "${pname}" không hợp lệ`);
      const type = (p.type ?? 'string') as ToolParam['type'];
      if (!PARAM_TYPES.includes(type)) throw new BadRequestException(`Kiểu tham số "${pname}" phải là: ${PARAM_TYPES.join(', ')}`);
      const where = (p.in ?? (method === 'GET' || method === 'DELETE' ? 'query' : 'body')) as ToolParam['in'];
      if (!['path', 'query', 'body'].includes(where)) throw new BadRequestException(`"in" của "${pname}" phải là path, query hoặc body`);
      if ((method === 'GET' || method === 'DELETE') && where === 'body') throw new BadRequestException(`Phương thức ${method} không có body, tham số "${pname}" hãy để query hoặc path`);
      return { name: pname, type, description: isStr(p.description) ? p.description.trim().slice(0, 300) : '', required: p.required === true || where === 'path', in: where };
    });
    if (new Set(params.map((p) => p.name)).size !== params.length) throw new BadRequestException('Tên tham số bị trùng');
    const holders = pathPlaceholders(url);
    const pathParams = params.filter((p) => p.in === 'path').map((p) => p.name);
    for (const h of holders) if (!pathParams.includes(h)) throw new BadRequestException(`URL có {${h}} nhưng chưa khai báo tham số path "${h}"`);
    for (const n of pathParams) if (!holders.includes(n)) throw new BadRequestException(`Tham số path "${n}" không có {${n}} trong URL`);

    const timeoutMs = body.timeoutMs !== undefined ? Number(body.timeoutMs) : current?.timeout_ms ?? 10_000;
    if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 30_000) throw new BadRequestException('timeoutMs: 1000–30000');

    let headersEnc: string | null | undefined = undefined;
    if (body.headers !== undefined) {
      const h = body.headers ?? {};
      if (typeof h !== 'object' || Array.isArray(h)) throw new BadRequestException('headers phải là object');
      const entries = Object.entries(h);
      if (entries.length > 10) throw new BadRequestException('headers: tối đa 10');
      for (const [k, v] of entries) {
        if (!HEADER_RE.test(k) || FORBIDDEN_HEADERS.has(k.toLowerCase())) throw new BadRequestException(`Header "${k}" không hợp lệ`);
        if (!isStr(v) || v.length > 2000 || /[\r\n]/.test(v)) throw new BadRequestException(`Giá trị header "${k}" không hợp lệ`);
      }
      if (entries.length === 0) headersEnc = null;
      else {
        if (!getConfig().encryptionKey) throw new BadRequestException('ENCRYPTION_KEY chưa được cấu hình trên server');
        headersEnc = encryptSecret(JSON.stringify(h));
      }
    }
    return { name, description, method, url, params, timeoutMs, headersEnc, enabled: body.enabled };
  }

  private async cleanSlugs(slugs: unknown): Promise<string[]> {
    if (!Array.isArray(slugs)) throw new BadRequestException('slugs phải là danh sách');
    const list = [...new Set(slugs.filter(isStr).map((s) => s.trim()).filter(Boolean))];
    if (list.length > 100) throw new BadRequestException('Quá nhiều chatbot');
    if (!list.length) return [];
    const r = await this.pool.query(`SELECT slug FROM collections WHERE slug = ANY($1)`, [list]);
    const known = new Set(r.rows.map((x: { slug: string }) => x.slug));
    const bad = list.filter((s) => !known.has(s));
    if (bad.length) throw new BadRequestException(`Không có collection: ${bad.join(', ')}`);
    return list;
  }

  async list(q: Record<string, unknown>) {
    const p = parseList(q, { created: 't.created_at', name: 't.name' }, 'created.desc', 't.id DESC');
    const where = `($1::text IS NULL OR t.name ILIKE $1 OR t.description ILIKE $1)
                   AND ($2::text IS NULL OR EXISTS (SELECT 1 FROM tool_bindings b WHERE b.tool_id = t.id AND b.collection_slug = $2))`;
    const params = [p.like, qs(q.slug)];
    const [rows, total] = await Promise.all([
      this.pool.query(
        `SELECT t.id, t.name, t.description, t.method, t.url, t.params, t.timeout_ms AS "timeoutMs", t.enabled,
                t.headers_enc IS NOT NULL AS "hasHeaders", t.created_at AS "createdAt",
                COALESCE((SELECT array_agg(collection_slug ORDER BY collection_slug) FROM tool_bindings b WHERE b.tool_id = t.id), '{}') AS slugs,
                (SELECT count(*)::int FROM tool_calls c WHERE c.tool_id = t.id AND c.created_at > NOW() - INTERVAL '7 days') AS "calls7d",
                (SELECT count(*)::int FROM tool_calls c WHERE c.tool_id = t.id AND c.created_at > NOW() - INTERVAL '7 days' AND NOT c.ok) AS "errors7d"
           FROM tools t WHERE ${where} ORDER BY ${p.orderBy} LIMIT $3 OFFSET $4`,
        [...params, p.limit, p.offset],
      ),
      this.pool.query(`SELECT count(*)::int AS n FROM tools t WHERE ${where}`, params),
    ]);
    return paginated(rows.rows, total.rows[0].n, p);
  }

  private async load(id: string): Promise<ToolRow> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new NotFoundException('Không có công cụ này');
    const r = await this.pool.query(`SELECT * FROM tools WHERE id = $1`, [id]);
    if (!r.rows[0]) throw new NotFoundException('Không có công cụ này');
    return r.rows[0];
  }

  async create(body: ToolInput) {
    const c = this.clean(body);
    const slugs = body.slugs ? await this.cleanSlugs(body.slugs) : [];
    const id = randomUUID();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO tools (id, name, description, method, url, headers_enc, params, timeout_ms, enabled)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [id, c.name, c.description, c.method, c.url, c.headersEnc ?? null, JSON.stringify(c.params), c.timeoutMs, c.enabled !== false],
      );
      for (const s of slugs) await client.query(`INSERT INTO tool_bindings (tool_id, collection_slug) VALUES ($1,$2)`, [id, s]);
      await client.query('COMMIT');
    } catch (e: any) {
      await client.query('ROLLBACK').catch(() => undefined);
      if (e?.code === '23505') throw new ConflictException(`Đã có công cụ tên "${c.name}"`);
      throw e;
    } finally {
      client.release();
    }
    return { id };
  }

  async update(id: string, body: ToolInput) {
    const cur = await this.load(id);
    const c = this.clean(body, cur);
    const slugs = body.slugs !== undefined ? await this.cleanSlugs(body.slugs) : null;
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE tools SET name=$2, description=$3, method=$4, url=$5, params=$6, timeout_ms=$7, enabled=$8,
                headers_enc = CASE WHEN $9::boolean THEN $10 ELSE headers_enc END, updated_at = NOW()
          WHERE id=$1`,
        [id, c.name, c.description, c.method, c.url, JSON.stringify(c.params), c.timeoutMs, c.enabled ?? cur.enabled, c.headersEnc !== undefined, c.headersEnc ?? null],
      );
      if (slugs) {
        await client.query(`DELETE FROM tool_bindings WHERE tool_id = $1`, [id]);
        for (const s of slugs) await client.query(`INSERT INTO tool_bindings (tool_id, collection_slug) VALUES ($1,$2)`, [id, s]);
      }
      await client.query('COMMIT');
    } catch (e: any) {
      await client.query('ROLLBACK').catch(() => undefined);
      if (e?.code === '23505') throw new ConflictException(`Đã có công cụ tên "${c.name}"`);
      throw e;
    } finally {
      client.release();
    }
    return { id };
  }

  async remove(id: string) {
    await this.load(id);
    await this.pool.query(`DELETE FROM tools WHERE id = $1`, [id]);
    return { deleted: true };
  }

  // ---------- gọi công cụ ----------

  /** Thử công cụ trong trang quản trị (không cần gắn chatbot). */
  async test(id: string, args: Record<string, unknown>) {
    const tool = await this.load(id);
    return this.execute(tool, args ?? {}, null, 'test');
  }

  /** Dify gọi qua khóa của chatbot: chỉ chạy công cụ đang bật và đã gắn cho chatbot đó. */
  async invoke(slug: string, name: string, args: Record<string, unknown>) {
    const r = await this.pool.query(
      `SELECT t.* FROM tools t JOIN tool_bindings b ON b.tool_id = t.id AND b.collection_slug = $1 WHERE t.name = $2 AND t.enabled`,
      [slug, name],
    );
    if (!r.rows[0]) throw new NotFoundException('Công cụ không tồn tại hoặc chưa được bật cho chatbot này');
    return this.execute(r.rows[0], args ?? {}, slug, 'bot');
  }

  private async execute(tool: ToolRow, args: Record<string, unknown>, slug: string | null, source: 'bot' | 'test'): Promise<CallResult> {
    const started = Date.now();
    let status: number | null = null;
    let data: unknown = null;
    let error: string | undefined;
    try {
      const req = buildRequest({ method: tool.method, url: tool.url, params: tool.params }, args);
      await this.assertPublicHost(req.url);
      const headers: Record<string, string> = { accept: 'application/json, text/plain;q=0.8' };
      if (req.body) headers['content-type'] = 'application/json';
      if (tool.headers_enc) Object.assign(headers, JSON.parse(decryptSecret(tool.headers_enc)));
      const res = await fetch(req.url, {
        method: req.method,
        headers,
        body: req.body,
        redirect: 'manual',
        signal: AbortSignal.timeout(tool.timeout_ms),
      });
      status = res.status;
      const text = await readCapped(res, MAX_RESPONSE_BYTES);
      data = parseMaybeJson(text);
      if (status >= 300 && status < 400) error = `Máy chủ chuyển hướng (${status}); công cụ không theo chuyển hướng`;
      else if (status >= 400) error = `Máy chủ trả mã ${status}`;
    } catch (e: any) {
      error = e?.name === 'TimeoutError' ? `Quá thời gian chờ ${tool.timeout_ms}ms` : String(e?.message ?? e).slice(0, 300);
    }
    const out: CallResult = { ok: !error, status, data, ...(error ? { error } : {}), latencyMs: Date.now() - started };
    await this.pool
      .query(
        `INSERT INTO tool_calls (id, tool_id, tool_name, collection_slug, source, input, ok, http_status, output_preview, error_message, latency_ms)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [randomUUID(), tool.id, tool.name, slug, source, JSON.stringify(redactInput(args, tool.params)), out.ok, status,
         preview(data), error ?? null, out.latencyMs],
      )
      .catch(() => undefined);
    return out;
  }

  /** Chặn gọi vào mạng nội bộ (SSRF) trừ khi bật TOOL_ALLOW_PRIVATE. */
  private async assertPublicHost(url: string) {
    if (getConfig().toolAllowPrivate) return;
    const host = new URL(url).hostname.replace(/^\[|\]$/g, '');
    const addrs = await lookup(host, { all: true }).catch(() => {
      throw new Error(`Không phân giải được tên miền ${host}`);
    });
    if (addrs.some((a) => isPrivateIp(a.address))) {
      throw new Error('Địa chỉ nội bộ bị chặn (đặt TOOL_ALLOW_PRIVATE=true nếu thật sự cần gọi API nội bộ)');
    }
  }

  // ---------- Dify ----------

  /** Lược đồ OpenAPI của các công cụ đang bật cho một chatbot. */
  async openapi(slug: string, baseUrl?: string) {
    const r = await this.pool.query(
      `SELECT t.name, t.description, t.params FROM tools t JOIN tool_bindings b ON b.tool_id = t.id AND b.collection_slug = $1
        WHERE t.enabled ORDER BY t.name`,
      [slug],
    );
    const base = (baseUrl || getConfig().publicBaseUrl || '').replace(/\/+$/, '');
    return toOpenApi(`Công cụ của ${slug}`, `${base}/api/v1/tools/${slug}`, r.rows);
  }

  async listCalls(q: Record<string, unknown>) {
    const p = parseList(q, { created: 'created_at', latency: 'latency_ms' }, 'created.desc');
    const where = `($1::text IS NULL OR tool_name ILIKE $1) AND ($2::text IS NULL OR tool_id::text = $2) AND ($3::text IS NULL OR collection_slug = $3)
                   AND ($4::boolean IS NULL OR ok = $4)`;
    const okFilter = q.ok === 'true' ? true : q.ok === 'false' ? false : null;
    const params = [p.like, qs(q.toolId), qs(q.slug), okFilter];
    const [rows, total] = await Promise.all([
      this.pool.query(
        `SELECT id, tool_id AS "toolId", tool_name AS "toolName", collection_slug AS slug, source, input, ok, http_status AS "httpStatus",
                output_preview AS "outputPreview", error_message AS "errorMessage", latency_ms AS "latencyMs", created_at AS "createdAt"
           FROM tool_calls WHERE ${where} ORDER BY ${p.orderBy} LIMIT $5 OFFSET $6`,
        [...params, p.limit, p.offset],
      ),
      this.pool.query(`SELECT count(*)::int AS n FROM tool_calls WHERE ${where}`, params),
    ]);
    return paginated(rows.rows, total.rows[0].n, p);
  }
}

async function readCapped(res: Response, max: number): Promise<string> {
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    chunks.push(value);
    if (size > max) {
      await reader.cancel().catch(() => undefined);
      break;
    }
  }
  return Buffer.concat(chunks).subarray(0, max).toString('utf8');
}

function parseMaybeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function preview(data: unknown): string {
  const s = typeof data === 'string' ? data : JSON.stringify(data);
  return (s ?? '').slice(0, MAX_PREVIEW);
}

/** Không lưu giá trị quá dài vào nhật ký. */
function redactInput(args: Record<string, unknown>, params: ToolParam[]) {
  const out: Record<string, unknown> = {};
  for (const p of params) if (args[p.name] !== undefined) out[p.name] = typeof args[p.name] === 'string' ? String(args[p.name]).slice(0, 300) : args[p.name];
  return out;
}
