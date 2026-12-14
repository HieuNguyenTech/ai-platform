import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { getConfig } from '../../common/config';
import { markEvalQuery } from '../../common/eval-context';
import { slugScope } from '../../common/tenant';
import { paginated, parseList, qs } from '../../common/pagination';
import { InjectPool } from '../../db/db.module';
import { cleanValue, extractionInput, extractionPrompt, formatMemoryBlock, MAX_FIELDS, MemoryField, parseExtraction, worthReading } from './extract';

/** Trích ghi nhớ sau lượt thứ 2, rồi cứ mỗi 4 lượt của một cuộc trò chuyện (mỗi lần trích là một lượt gọi model, có tốn token). */
const EXTRACT_EVERY = 4;
const RECENT_MESSAGES = 6;
const KEY_RE = /^[a-z][a-z0-9_]{0,39}$/;
const USER_RE = /^[A-Za-z0-9_.:@-]{1,200}$/;
const MAX_RULES = 500;

type Doc = Record<string, string>;

@Injectable()
export class MemoryService {
  private readonly log = new Logger('Memory');
  private readonly inflight = new Set<string>();

  constructor(@InjectPool() private readonly pool: Pool) {}

  // ---------- dùng trong lượt chat ----------

  /**
   * Khối ghi nhớ để đưa vào prompt; null nếu chatbot chưa bật bộ nhớ hoặc người dùng chưa có gì.
   * Người dùng không gửi `user` có userRef trùng tên kênh (dùng chung cho mọi người) nên tuyệt đối không có bộ nhớ.
   */
  async recall(slug: string, userRef: string, channel: string): Promise<string | null> {
    if (!userRef || userRef === channel) return null;
    try {
      const r = await this.pool.query(
        `SELECT d.data,
                COALESCE((SELECT jsonb_agg(jsonb_build_object('key', f.key, 'label', f.label) ORDER BY f.position, f.key)
                            FROM memory_fields f WHERE f.collection_slug = d.collection_slug), '[]') AS fields
           FROM memory_docs d JOIN collections c ON c.slug = d.collection_slug AND c.memory_enabled
          WHERE d.collection_slug = $1 AND d.user_ref = $2`,
        [slug, userRef],
      );
      if (!r.rows[0]) return null;
      return formatMemoryBlock(r.rows[0].fields, r.rows[0].data);
    } catch (e: any) {
      this.log.warn(`recall ${slug}: ${e?.message}`); // bộ nhớ lỗi thì bot vẫn trả lời bình thường
      return null;
    }
  }

  /** Chạy nền sau khi một lượt chat xong; không bao giờ ném lỗi. */
  learn(args: { slug: string; userRef: string; channel: string; conversationId: string; difyAppKey: string }): void {
    if (!args.userRef || args.userRef === args.channel) return;
    const key = `${args.slug}|${args.userRef}`;
    if (this.inflight.has(key)) return;
    this.inflight.add(key);
    this.doLearn(args)
      .catch((e) => this.log.warn(`learn ${args.slug}: ${e?.message ?? e}`))
      .finally(() => this.inflight.delete(key));
  }

  private async doLearn(a: { slug: string; userRef: string; conversationId: string; difyAppKey: string }) {
    const en = await this.pool.query(`SELECT memory_enabled FROM collections WHERE slug = $1`, [a.slug]);
    if (!en.rows[0]?.memory_enabled) return;
    const cnt = await this.pool.query(`SELECT count(*)::int AS n FROM chat_messages WHERE conversation_id = $1 AND status = 'done'`, [a.conversationId]);
    const n: number = cnt.rows[0].n;
    if (n !== 2 && n % EXTRACT_EVERY !== 0) return;

    const [ctx, msgs] = await Promise.all([
      this.pool.query(
        `SELECT c.memory_rules AS rules,
                COALESCE((SELECT jsonb_agg(jsonb_build_object('key', f.key, 'label', f.label, 'description', f.description) ORDER BY f.position, f.key)
                            FROM memory_fields f WHERE f.collection_slug = c.slug), '[]') AS fields,
                COALESCE((SELECT data FROM memory_docs WHERE collection_slug = c.slug AND user_ref = $2), '{}') AS data
           FROM collections c WHERE c.slug = $1`,
        [a.slug, a.userRef],
      ),
      // Chỉ đọc tin của khách: lời bot không phải thông tin về khách.
      this.pool.query(`SELECT query FROM chat_messages WHERE conversation_id = $1 AND status = 'done' ORDER BY created_at DESC LIMIT ${RECENT_MESSAGES}`, [a.conversationId]),
    ]);
    const fields: MemoryField[] = ctx.rows[0]?.fields ?? [];
    if (!fields.length) return; // chưa khai báo danh mục nào thì không ghi gì
    const texts = worthReading((msgs.rows as { query: string }[]).map((m) => m.query).reverse());
    if (!texts.length) return;

    const raw = await this.complete(a.slug, a.difyAppKey, extractionPrompt(fields, ctx.rows[0].rules), extractionInput(fields, ctx.rows[0].data, texts));
    const out = parseExtraction(raw, fields.map((f) => f.key));
    if (!Object.keys(out.set).length && !out.clear.length) return;
    // Một câu lệnh nguyên tử (không đọc rồi ghi) nên hai tiến trình cùng cập nhật một người không ghi đè nhau.
    await this.pool.query(
      `INSERT INTO memory_docs (collection_slug, user_ref, data) VALUES ($1, $2, $3::jsonb)
       ON CONFLICT (collection_slug, user_ref) DO UPDATE
         SET prev = memory_docs.data, data = (memory_docs.data || $3::jsonb) - $4::text[], updated_at = NOW()`,
      [a.slug, a.userRef, JSON.stringify(out.set), out.clear],
    );
  }

  /** Hỏi model: ưu tiên endpoint tương thích OpenAI riêng (MEMORY_LLM_*), không có thì dùng chính app Dify của chatbot. */
  private async complete(slug: string, difyAppKey: string, system: string, input: string): Promise<string> {
    const cfg = getConfig();
    const signal = AbortSignal.timeout(30_000);
    if (cfg.memoryLlmBaseUrl && cfg.memoryLlmModel) {
      const res = await fetch(`${cfg.memoryLlmBaseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(cfg.memoryLlmApiKey ? { authorization: `Bearer ${cfg.memoryLlmApiKey}` } : {}) },
        body: JSON.stringify({ model: cfg.memoryLlmModel, temperature: 0, messages: [{ role: 'system', content: system }, { role: 'user', content: input }] }),
        signal,
      });
      if (!res.ok) throw new Error(`LLM ${res.status}`);
      const j: any = await res.json();
      return String(j?.choices?.[0]?.message?.content ?? '');
    }
    if (!cfg.difyBaseUrl) throw new Error('Không có model để trích ghi nhớ (đặt MEMORY_LLM_* hoặc DIFY_BASE_URL)');
    // Dify tra cứu kiến thức khi trả lời: đánh dấu để lượt tra cứu này không bị tính là câu hỏi của khách.
    const release = markEvalQuery(slug, input);
    try {
      const res = await fetch(`${cfg.difyBaseUrl}/chat-messages`, {
        method: 'POST',
        headers: { authorization: `Bearer ${difyAppKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ inputs: { system_prompt: system }, query: input, response_mode: 'blocking', conversation_id: '', user: `memory:${slug}` }),
        signal,
      });
      if (!res.ok) throw new Error(`Dify ${res.status}`);
      const j: any = await res.json();
      return String(j?.answer ?? '');
    } finally {
      release();
    }
  }

  // ---------- quản trị: cấu hình theo chatbot ----------

  async settings() {
    const r = await this.pool.query(
      `SELECT c.slug, c.name, c.memory_enabled AS "memoryEnabled", COALESCE(c.memory_rules, '') AS rules,
              (SELECT count(*)::int FROM memory_fields f WHERE f.collection_slug = c.slug) AS "fieldCount",
              (SELECT count(*)::int FROM memory_docs d WHERE d.collection_slug = c.slug) AS users
         FROM collections c WHERE c.chat_enabled AND ${slugScope('c.slug')} ORDER BY c.name`,
    );
    const cfg = getConfig();
    return { data: r.rows, extractor: cfg.memoryLlmBaseUrl && cfg.memoryLlmModel ? 'llm' : 'dify' };
  }

  async setSettings(slug: string, body: { enabled?: unknown; rules?: unknown }) {
    const sets: string[] = [];
    const vals: unknown[] = [slug];
    if (body?.enabled !== undefined) {
      if (typeof body.enabled !== 'boolean') throw new BadRequestException('enabled phải là true/false');
      vals.push(body.enabled);
      sets.push(`memory_enabled = $${vals.length}`);
    }
    if (body?.rules !== undefined) {
      if (body.rules !== null && typeof body.rules !== 'string') throw new BadRequestException('rules phải là chuỗi');
      const rules = typeof body.rules === 'string' ? body.rules.trim() : '';
      if (rules.length > MAX_RULES) throw new BadRequestException(`rules dài quá ${MAX_RULES} ký tự`);
      vals.push(rules || null);
      sets.push(`memory_rules = $${vals.length}`);
    }
    if (!sets.length) throw new BadRequestException('Không có gì để cập nhật');
    const r = await this.pool.query(`UPDATE collections SET ${sets.join(', ')} WHERE slug = $1`, vals);
    if (!r.rowCount) throw new NotFoundException('Không có chatbot này');
    return { slug };
  }

  async getFields(slug: string) {
    const r = await this.pool.query(`SELECT key, label, description FROM memory_fields WHERE collection_slug = $1 ORDER BY position, key`, [slug]);
    return { data: r.rows as MemoryField[] };
  }

  /** Thay toàn bộ danh mục của chatbot. Mục bị bỏ thì giá trị tương ứng cũng bị xóa khỏi tài liệu mọi người dùng. */
  async putFields(slug: string, body: { fields?: Partial<MemoryField>[] }) {
    const list = body?.fields;
    if (!Array.isArray(list) || list.length > MAX_FIELDS) throw new BadRequestException(`fields: tối đa ${MAX_FIELDS} mục`);
    const fields: MemoryField[] = list.map((f) => {
      const key = typeof f?.key === 'string' ? f.key.trim() : '';
      const label = typeof f?.label === 'string' ? f.label.trim() : '';
      if (!KEY_RE.test(key)) throw new BadRequestException(`Tên mục "${key}" không hợp lệ: chữ thường, số, gạch dưới, bắt đầu bằng chữ cái`);
      if (!label || label.length > 60) throw new BadRequestException(`Mục "${key}": tên hiển thị 1–60 ký tự`);
      const description = typeof f.description === 'string' ? f.description.trim() : '';
      if (description.length > 200) throw new BadRequestException(`Mục "${key}": mô tả tối đa 200 ký tự`);
      return { key, label, description };
    });
    if (new Set(fields.map((f) => f.key)).size !== fields.length) throw new BadRequestException('Tên mục bị trùng');
    const c = await this.pool.query(`SELECT 1 FROM collections WHERE slug = $1`, [slug]);
    if (!c.rowCount) throw new NotFoundException('Không có chatbot này');

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const keys = fields.map((f) => f.key);
      const removed = await client.query(`DELETE FROM memory_fields WHERE collection_slug = $1 AND NOT (key = ANY($2)) RETURNING key`, [slug, keys]);
      if (removed.rowCount) {
        await client.query(`UPDATE memory_docs SET data = data - $2::text[] WHERE collection_slug = $1`, [slug, removed.rows.map((x: { key: string }) => x.key)]);
      }
      for (const [i, f] of fields.entries()) {
        await client.query(
          `INSERT INTO memory_fields (id, collection_slug, key, label, description, position) VALUES ($1,$2,$3,$4,$5,$6)
           ON CONFLICT (collection_slug, key) DO UPDATE SET label = EXCLUDED.label, description = EXCLUDED.description, position = EXCLUDED.position`,
          [randomUUID(), slug, f.key, f.label, f.description, i],
        );
      }
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw e;
    } finally {
      client.release();
    }
    return { count: fields.length };
  }

  // ---------- quản trị: tài liệu của từng người dùng ----------

  async listDocs(q: Record<string, unknown>) {
    const p = parseList(q, { updated: 'updated_at', user: 'user_ref' }, 'updated.desc', 'user_ref ASC');
    const where = `($1::text IS NULL OR user_ref ILIKE $1 OR data::text ILIKE $1) AND ($2::text IS NULL OR collection_slug = $2) AND ${slugScope('collection_slug')}`;
    const params = [p.like, qs(q.slug)];
    const [rows, total] = await Promise.all([
      this.pool.query(
        `SELECT collection_slug AS slug, user_ref AS "userRef", data, prev IS NOT NULL AS "hasPrev", updated_at AS "updatedAt"
           FROM memory_docs WHERE ${where} ORDER BY ${p.orderBy} LIMIT $3 OFFSET $4`,
        [...params, p.limit, p.offset],
      ),
      this.pool.query(`SELECT count(*)::int AS n FROM memory_docs WHERE ${where}`, params),
    ]);
    return paginated(rows.rows, total.rows[0].n, p);
  }

  /** Đặt tay toàn bộ tài liệu của một người: { slug, userRef, data }. Chỉ nhận các danh mục đã khai báo. */
  async putDoc(body: { slug?: string; userRef?: string; data?: Record<string, unknown> }) {
    const slug = qs(body?.slug);
    const userRef = qs(body?.userRef);
    if (!slug || !userRef) throw new BadRequestException('slug và userRef là bắt buộc');
    if (!USER_RE.test(userRef)) throw new BadRequestException('userRef không hợp lệ');
    if (!body.data || typeof body.data !== 'object' || Array.isArray(body.data)) throw new BadRequestException('data phải là object');
    const keys = new Set((await this.getFields(slug)).data.map((f) => f.key));
    if (!keys.size) throw new BadRequestException('Chatbot này chưa khai báo danh mục nào');
    const data: Doc = {};
    for (const [k, v] of Object.entries(body.data)) {
      if (v === '' || v === null || v === undefined) continue;
      if (!keys.has(k)) throw new BadRequestException(`Không có danh mục "${k}"`);
      const val = cleanValue(v);
      if (!val) throw new BadRequestException(`Giá trị của "${k}" phải dưới 150 ký tự và không chứa thông tin nhạy cảm (mật khẩu, OTP, số thẻ, dãy số dài)`);
      data[k] = val;
    }
    await this.pool.query(
      `INSERT INTO memory_docs (collection_slug, user_ref, data) VALUES ($1,$2,$3::jsonb)
       ON CONFLICT (collection_slug, user_ref) DO UPDATE SET prev = memory_docs.data, data = $3::jsonb, updated_at = NOW()`,
      [slug, userRef, JSON.stringify(data)],
    );
    return { ok: true };
  }

  /** Khôi phục bản trước khi model cập nhật (đảo hai bản, bấm lần nữa sẽ quay lại). */
  async restoreDoc(slug: string | null, userRef: string | null) {
    if (!slug || !userRef) throw new BadRequestException('slug và userRef là bắt buộc');
    const r = await this.pool.query(
      `UPDATE memory_docs SET data = prev, prev = data, updated_at = NOW() WHERE collection_slug = $1 AND user_ref = $2 AND prev IS NOT NULL`,
      [slug, userRef],
    );
    if (!r.rowCount) throw new NotFoundException('Không có bản trước để khôi phục');
    return { ok: true };
  }

  /** Quên toàn bộ về một người dùng (yêu cầu xóa dữ liệu). */
  async forget(slug: string | null, userRef: string | null) {
    if (!slug || !userRef) throw new BadRequestException('slug và userRef là bắt buộc');
    const r = await this.pool.query(`DELETE FROM memory_docs WHERE collection_slug = $1 AND user_ref = $2`, [slug, userRef]);
    return { deleted: r.rowCount ?? 0 };
  }
}
