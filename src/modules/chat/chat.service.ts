import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { paginated, parseList, qs } from '../../common/pagination';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { budgetCache } from '../../common/cache';
import { Citation, sourcesText, takeHits, toCitations } from '../../common/citations';
import { getConfig } from '../../common/config';
import { slugScope } from '../../common/tenant';
import { InjectPool } from '../../db/db.module';
import { mergePrompt } from '../memory/extract';
import { MemoryService } from '../memory/memory.service';
import { QuestionsService } from '../questions/questions.service';
import { AnswerJudgeService } from '../training/answer-judge.service';

export type ChatEvent =
  | { type: 'start'; conversationId: string; messageId: string }
  | { type: 'delta'; text: string }
  | { type: 'replace'; text: string }
  | { type: 'done'; conversationId: string; messageId: string; usage?: Usage; citations: Citation[]; suggestions: string[] }
  | { type: 'error'; message: string };

interface Usage {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
}

export interface ChatArgs {
  slug: string;
  difyAppKey: string;
  query: string;
  conversationId?: string;
  userRef: string;
  channel: 'widget' | 'api' | 'facebook' | 'zalo';
  /** Prompt hệ thống của chatbot; có thì gửi sang Dify qua biến system_prompt. */
  systemPrompt?: string | null;
  /** Độ khớp tối thiểu để gắn dòng "Nguồn"; bỏ trống = mặc định. */
  citationMinSimilarity?: number | null;
  /** Khối ghi nhớ về người dùng (Memory), gửi sang Dify qua biến memory và ghép vào system_prompt. */
  memory?: string | null;
  /** Chatbot bật gợi ý câu hỏi sau mỗi câu trả lời. */
  followUps?: boolean;
  origin?: string;
  ip?: string;
}

/** Độ giống cao nhất dưới mức này coi như chưa có nội dung trả lời. */
const UNANSWERED_BELOW = 0.5;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Lấy object JSON từ các dòng `data:` của một khối SSE; null nếu không có hoặc không phải JSON. */
function parseSseBlock(block: string): any | null {
  const data = block
    .split(/\r?\n/)
    .filter((l) => l.startsWith('data:'))
    .map((l) => l.slice(5).trimStart())
    .join('\n');
  if (!data) return null;
  try {
    return JSON.parse(data);
  } catch {
    return null; // bỏ qua dòng không phải JSON
  }
}

/** Đọc luồng SSE, trả từng object JSON trong các dòng `data:`. Khối cuối không có dòng trống kết thúc vẫn được xử lý. */
export async function* readSse(body: ReadableStream<Uint8Array>): AsyncGenerator<any> {
  const decoder = new TextDecoder();
  let buf = '';
  for await (const chunk of body as any as AsyncIterable<Uint8Array>) {
    buf += decoder.decode(chunk, { stream: true });
    let i: number;
    while ((i = buf.search(/\r?\n\r?\n/)) >= 0) {
      const block = buf.slice(0, i);
      buf = buf.slice(i).replace(/^\r?\n\r?\n/, '');
      const ev = parseSseBlock(block);
      if (ev) yield ev;
    }
  }
  buf += decoder.decode();
  const last = parseSseBlock(buf);
  if (last) yield last;
}

/** Trạng thái của một lượt trả lời, dùng chung giữa các lần gọi Dify (kể cả lần thử lại). */
interface Turn {
  answer: string;
  usage?: Usage;
  difyConversationId: string | null;
  /** Đã nhận message_end của Dify = câu trả lời đầy đủ. */
  ended: boolean;
}

class DifyError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

@Injectable()
export class ChatService {
  private readonly log = new Logger(ChatService.name);

  constructor(
    @InjectPool() private readonly pool: Pool,
    private readonly memory: MemoryService,
    private readonly judge: AnswerJudgeService,
    private readonly questions: QuestionsService,
  ) {}

  /** Một lượt hỏi đáp: ghi log, gọi Dify streaming, phát lại sự kiện đã chuẩn hóa. */
  async *chat(args: ChatArgs, signal: AbortSignal): AsyncGenerator<ChatEvent> {
    const started = Date.now();
    const conv = await this.resolveConversation(args);
    await this.ensureContact(conv.id, args);
    let pendingMessageId: string | undefined;
    const handover = await this.pool.query(`SELECT handover_mode FROM chat_conversations WHERE id=$1`, [conv.id]);
    if (handover.rows[0]?.handover_mode === 'human') {
      // Khi nhân viên tiếp quản, khách vẫn phải gửi được tin nhắn. Không gọi Dify,
      // chỉ lưu câu hỏi để nhân viên trả lời trong màn hình Engagement.
      const messageId = randomUUID();
      pendingMessageId = messageId;
      await this.pool.query(
        `INSERT INTO chat_messages (id, conversation_id, collection_slug, query, status, sender_type, ip)
         VALUES ($1, $2, $3, $4, 'done', 'customer', $5)`,
        [messageId, conv.id, args.slug, args.query, args.ip ?? null],
      );
      await this.pool.query(`UPDATE chat_conversations SET updated_at=NOW() WHERE id=$1`, [conv.id]);
      const currentMode = await this.pool.query(`SELECT handover_mode FROM chat_conversations WHERE id=$1`, [conv.id]);
      if (currentMode.rows[0]?.handover_mode !== 'human') {
        // Chế độ vừa chuyển về bot trong lúc khách gửi tin: tiếp tục xử lý
        // chính message đã ghi nhận, không để rơi mất câu hỏi.
      } else {
        yield { type: 'start', conversationId: conv.id, messageId };
        yield { type: 'done', conversationId: conv.id, messageId, citations: [], suggestions: [] };
        return;
      }
    }
    const messageId = pendingMessageId ?? randomUUID();
    await this.pool.query(
      `INSERT INTO chat_messages (id, conversation_id, collection_slug, query, ip) VALUES ($1,$2,$3,$4,$5)`,
      [messageId, conv.id, args.slug, args.query, args.ip ?? null],
    );
    yield { type: 'start', conversationId: conv.id, messageId };

    const turn: Turn = { answer: '', difyConversationId: conv.difyConversationId, ended: false };
    const mem = await this.memory.recall(args.slug, args.userRef, args.channel);
    const callArgs: ChatArgs = mem ? { ...args, systemPrompt: mergePrompt(args.systemPrompt, mem), memory: mem } : args;
    try {
      // Dify đôi khi đóng luồng giữa chừng mà không báo lỗi (thiếu message_end): thử lại một lần, thay bằng câu trả lời mới.
      for (let attempt = 0; attempt < 2 && !turn.ended; attempt++) {
        if (attempt > 0) {
          this.log.warn(`chat ${args.slug}: Dify ngắt luồng sau ${turn.answer.length} ký tự, thử lại`);
          turn.answer = '';
          yield { type: 'replace', text: '' };
        }
        yield* this.difyStream(callArgs, turn, signal);
      }
      if (!turn.ended) {
        throw new DifyError(`Dify ngắt luồng trả lời giữa chừng (không nhận được message_end, đã nhận ${turn.answer.length} ký tự)`, 502);
      }
      // Bài mà Dify vừa lấy qua endpoint retrieval cho lượt hỏi này (kể cả khi Dify viết lại câu hỏi) = dẫn chứng của câu trả lời.
      const hits = takeHits(args.slug, args.query, started);
      const citations = toCitations(hits, args.citationMinSimilarity ?? undefined);
      // Lấy câu hỏi gợi ý song song với các thao tác ghi log bên dưới. Trước đây
      // truy vấn này chạy tuần tự sau các lần UPDATE nên làm chậm sự kiện done.
      const suggestionsPromise = args.followUps ? this.questions.suggest(args.slug, conv.id, hits) : Promise.resolve([] as string[]);
      // Nối dòng "Nguồn" vào câu trả lời để mọi kênh (widget, Zalo, API…) đều có link. Đặt CHAT_APPEND_SOURCES=0 để tắt.
      const extra = process.env.CHAT_APPEND_SOURCES === '0' ? '' : sourcesText(citations);
      if (extra) {
        turn.answer += extra;
        yield { type: 'delta', text: extra };
      }
      await this.pool.query(
        `UPDATE chat_messages SET answer=$2, status='done', prompt_tokens=$3, completion_tokens=$4, total_tokens=$5, latency_ms=$6, citations=$7::jsonb WHERE id=$1`,
        [messageId, turn.answer, turn.usage?.promptTokens ?? null, turn.usage?.completionTokens ?? null, turn.usage?.totalTokens ?? null, Date.now() - started, JSON.stringify(citations)],
      );
      await this.pool.query(`UPDATE chat_conversations SET dify_conversation_id=$2, updated_at=NOW() WHERE id=$1`, [
        conv.id,
        turn.difyConversationId,
      ]);
      this.memory.learn({ slug: args.slug, userRef: args.userRef, channel: args.channel, conversationId: conv.id, difyAppKey: args.difyAppKey });
      this.judge.schedule(messageId);
      const suggestions = await suggestionsPromise;
      yield { type: 'done', conversationId: conv.id, messageId, usage: turn.usage, citations, suggestions };
    } catch (e: any) {
      const aborted = signal.aborted;
      const detail = aborted ? 'client disconnected' : String(e?.message ?? e);
      this.log.warn(`chat ${args.slug} failed: ${detail}`);
      await this.pool.query(
        `UPDATE chat_messages SET answer=$2, status='error', error_message=$3, latency_ms=$4 WHERE id=$1`,
        [messageId, turn.answer, detail.slice(0, 2000), Date.now() - started],
      );
      if (!aborted) yield { type: 'error', message: 'Chatbot đang bận, vui lòng thử lại sau.' };
    }
  }

  /**
   * Hỏi bot một lần để kiểm thử (Evaluation): không ghi nhật ký hội thoại, không tính hạn mức, không giữ hội thoại bên Dify
   * giữa các lần hỏi. Cùng cơ chế thử lại một lần khi Dify ngắt luồng như `chat`.
   */
  async askOnce(
    args: { difyAppKey: string; query: string; systemPrompt?: string | null; userRef: string },
    signal: AbortSignal,
  ): Promise<{ answer: string; usage?: Usage; latencyMs: number }> {
    const started = Date.now();
    const full: ChatArgs = { slug: '', channel: 'api', ...args };
    const turn: Turn = { answer: '', difyConversationId: null, ended: false };
    for (let attempt = 0; attempt < 2 && !turn.ended; attempt++) {
      turn.answer = '';
      for await (const _ of this.difyStream(full, turn, signal)) {
        /* chỉ cần turn được cập nhật */
      }
    }
    if (!turn.ended) throw new DifyError(`Dify ngắt luồng trả lời giữa chừng (đã nhận ${turn.answer.length} ký tự)`, 502);
    return { answer: turn.answer, usage: turn.usage, latencyMs: Date.now() - started };
  }

  /** Một lần gọi Dify và phát lại các sự kiện; cập nhật `turn`. Đặt turn.ended khi nhận message_end. */
  private async *difyStream(args: ChatArgs, turn: Turn, signal: AbortSignal): AsyncGenerator<ChatEvent> {
    let res = await this.callDify(args, turn.difyConversationId, signal);
    // Hội thoại phía Dify đã bị xóa: bắt đầu hội thoại mới thay vì báo lỗi.
    if (res.status === 404 && turn.difyConversationId) {
      turn.difyConversationId = null;
      res = await this.callDify(args, null, signal);
    }
    if (!res.ok || !res.body) throw new DifyError(await this.errorText(res), res.status);
    for await (const ev of readSse(res.body)) {
      if (ev.conversation_id) turn.difyConversationId = ev.conversation_id;
      if (ev.event === 'message' || ev.event === 'agent_message') {
        if (ev.answer) {
          turn.answer += ev.answer;
          yield { type: 'delta', text: ev.answer };
        }
      } else if (ev.event === 'message_replace') {
        turn.answer = ev.answer ?? '';
        yield { type: 'replace', text: turn.answer };
      } else if (ev.event === 'message_end') {
        const u = ev.metadata?.usage;
        if (u) turn.usage = { promptTokens: u.prompt_tokens, completionTokens: u.completion_tokens, totalTokens: u.total_tokens };
        turn.ended = true;
      } else if (ev.event === 'error') {
        throw new DifyError(ev.message ?? 'Dify error', ev.status ?? 500);
      }
    }
  }

  /** Lý do chatbot hết hạn mức hôm nay/tháng này; null = còn được chat. */
  async budgetBlock(slug: string, dailyMessages: number | null, monthlyTokens: number | null): Promise<string | null> {
    if (dailyMessages == null && monthlyTokens == null) return null;
    // Đếm có cache 10 giây; mỗi lượt được nhận thì cộng thêm 1 ngay để không vượt hạn mức trong lúc chờ làm mới.
    const c = await budgetCache.wrap(slug, async () => {
      const { rows } = await this.pool.query(
        `SELECT count(*) FILTER (WHERE created_at >= date_trunc('day', NOW()))::int AS today,
                COALESCE(sum(total_tokens) FILTER (WHERE created_at >= date_trunc('month', NOW())), 0)::float8 AS tokens
           FROM chat_messages WHERE collection_slug=$1 AND created_at >= date_trunc('month', NOW())`,
        [slug],
      );
      return { today: rows[0].today as number, tokens: rows[0].tokens as number };
    });
    const rows = [c];
    if (dailyMessages != null && rows[0].today >= dailyMessages) return 'Chatbot đã hết lượt trả lời hôm nay, vui lòng quay lại vào ngày mai.';
    if (monthlyTokens != null && rows[0].tokens >= monthlyTokens) return 'Chatbot đã hết hạn mức trong tháng này.';
    c.today++;
    return null;
  }

  /** Người dùng chấm câu trả lời: 1 hữu ích, -1 không hữu ích, 0 bỏ chấm. */
  async setFeedback(slug: string, messageId: string, value: number): Promise<boolean> {
    if (!UUID_RE.test(messageId) || ![1, -1, 0].includes(value)) return false;
    const { rowCount } = await this.pool.query(`UPDATE chat_messages SET feedback=$3 WHERE id=$1 AND collection_slug=$2`, [
      messageId,
      slug,
      value === 0 ? null : value,
    ]);
    return !!rowCount;
  }

  /** Câu hỏi chatbot không tìm thấy nội dung phù hợp (không có kết quả hoặc độ giống thấp), gom theo câu hỏi. */
  async unanswered(q: Record<string, unknown>) {
    const p = parseList(q, { count: 'count', last: '"lastAt"', top: '"bestSimilarity"' }, 'count.desc', 'min(query)');
    const where = `created_at > NOW() - INTERVAL '30 days' AND ($1::text IS NULL OR collection_slug=$1)
       AND ($2::text IS NULL OR query ILIKE $2) AND (hits = 0 OR top_similarity < $3) AND ${slugScope('collection_slug')}`;
    const params = [qs(q.slug), p.like, UNANSWERED_BELOW];
    const [rows, total] = await Promise.all([
      this.pool.query(
        `SELECT min(query) AS query, collection_slug AS slug, count(*)::int AS count, max(top_similarity)::float8 AS "bestSimilarity", max(created_at) AS "lastAt"
           FROM retrieval_logs WHERE ${where} GROUP BY collection_slug, lower(trim(query))
          ORDER BY ${p.orderBy} LIMIT $4 OFFSET $5`,
        [...params, p.limit, p.offset],
      ),
      this.pool.query(`SELECT count(*)::int AS n FROM (SELECT 1 FROM retrieval_logs WHERE ${where} GROUP BY collection_slug, lower(trim(query))) x`, params),
    ]);
    return paginated(rows.rows, total.rows[0].n, p);
  }

  private async resolveConversation(args: ChatArgs) {
    if (args.conversationId && UUID_RE.test(args.conversationId)) {
      const { rows } = await this.pool.query(
        `SELECT id, dify_conversation_id, status FROM chat_conversations WHERE id=$1 AND collection_slug=$2 AND user_ref=$3`,
        [args.conversationId, args.slug, args.userRef],
      );
      if (rows[0] && rows[0].status !== 'closed') return { id: rows[0].id as string, difyConversationId: rows[0].dify_conversation_id as string | null };
      const previousId = rows[0]?.id ?? null;
      const id = randomUUID();
      await this.pool.query(
        `INSERT INTO chat_conversations (id, collection_slug, user_ref, channel, origin, previous_conversation_id) VALUES ($1,$2,$3,$4,$5,$6)`,
        [id, args.slug, args.userRef, args.channel, args.origin ?? null, previousId],
      );
      return { id, difyConversationId: null as string | null };
    }
    const existing = await this.pool.query(
      `SELECT id, dify_conversation_id FROM chat_conversations
       WHERE collection_slug=$1 AND user_ref=$2 AND channel=$3 AND status <> 'closed'
       ORDER BY updated_at DESC LIMIT 1`,
      [args.slug, args.userRef, args.channel],
    );
    if (existing.rows[0]) {
      return {
        id: existing.rows[0].id as string,
        difyConversationId: existing.rows[0].dify_conversation_id as string | null,
      };
    }
    const id = randomUUID();
    await this.pool.query(
      `INSERT INTO chat_conversations (id, collection_slug, user_ref, channel, origin) VALUES ($1,$2,$3,$4,$5)`,
      [id, args.slug, args.userRef, args.channel, args.origin ?? null],
    );
    return { id, difyConversationId: null as string | null };
  }

  async endPublicConversation(slug: string, id: string, userRef: string) {
    const result = await this.pool.query(
      `UPDATE chat_conversations
       SET status='closed', closed_at=NOW(), updated_at=NOW()
       WHERE id=$1 AND collection_slug=$2 AND user_ref=$3 AND status <> 'closed'
       RETURNING id, status, closed_at`,
      [id, slug, userRef],
    );
    if (!result.rowCount) {
      const existing = await this.pool.query(
        `SELECT id, status, closed_at FROM chat_conversations
         WHERE id=$1 AND collection_slug=$2 AND user_ref=$3 AND status='closed'`,
        [id, slug, userRef],
      );
      if (existing.rowCount) return existing.rows[0];
      throw new NotFoundException('Conversation không tồn tại');
    }
    await this.pool.query(
      `INSERT INTO conversation_events(conversation_id,event_type,data)
       VALUES($1,'customer_ended',$2::jsonb)`,
      [id, JSON.stringify({ source: 'widget', userRef })],
    );
    return result.rows[0];
  }

  private async ensureContact(conversationId: string, args: ChatArgs) {
    const key = `${args.channel}:${args.userRef}`.slice(0, 200);
    const tenant = await this.pool.query(`SELECT k.tenant_id FROM chat_conversations x JOIN collections k ON k.slug=x.collection_slug WHERE x.id=$1`, [conversationId]);
    const tenantId = tenant.rows[0]?.tenant_id ?? null;
    const found = await this.pool.query(`SELECT c.id FROM contact_identities i JOIN contacts c ON c.id=i.contact_id WHERE i.channel=$1 AND i.external_id=$2`, [args.channel, key]);
    let contactId = found.rows[0]?.id as string | undefined;
    if (!contactId) {
      contactId = randomUUID();
      await this.pool.query(`INSERT INTO contacts(id,tenant_id,anonymous,metadata) VALUES($1,$2,TRUE,$3)`, [contactId, tenantId, JSON.stringify({ source: args.channel })]);
      await this.pool.query(`INSERT INTO contact_identities(id,contact_id,channel,external_id) VALUES($1,$2,$3,$4)`, [randomUUID(), contactId, args.channel, key]);
    } else {
      await this.pool.query(`UPDATE contacts SET updated_at=NOW() WHERE id=$1`, [contactId]);
    }
    await this.pool.query(`UPDATE chat_conversations SET contact_id=$2 WHERE id=$1 AND contact_id IS NULL`, [conversationId, contactId]);
  }

  private callDify(args: ChatArgs, difyConversationId: string | null, signal: AbortSignal) {
    return fetch(`${getConfig().difyBaseUrl}/chat-messages`, {
      method: 'POST',
      headers: { authorization: `Bearer ${args.difyAppKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        inputs: { ...(args.systemPrompt ? { system_prompt: args.systemPrompt } : {}), ...(args.memory ? { memory: args.memory } : {}) },
        query: args.query,
        response_mode: 'streaming',
        conversation_id: difyConversationId ?? '',
        user: `${args.channel}:${args.userRef}`,
      }),
      signal,
    });
  }

  private async errorText(res: Response) {
    const text = await res.text().catch(() => '');
    try {
      const j = JSON.parse(text);
      return `Dify ${res.status}: ${j.message ?? j.code ?? text}`;
    } catch {
      return `Dify ${res.status}: ${text.slice(0, 300)}`;
    }
  }

  async listMessages(q: Record<string, unknown>) {
    const p = parseList(q, { createdAt: 'm.created_at', latency: 'm.latency_ms', tokens: 'm.total_tokens' }, 'createdAt.desc', 'm.id DESC');
    const where = `($1::text IS NULL OR m.query ILIKE $1 OR m.answer ILIKE $1)
       AND ($2::text IS NULL OR m.collection_slug = $2) AND ($3::text IS NULL OR m.status = $3)
       AND ($4::text IS NULL OR c.channel = $4) AND ($5::uuid IS NULL OR m.conversation_id = $5::uuid)
       AND m.sender_type <> 'agent'
       AND ${slugScope('m.collection_slug')}`;
    const conv = qs(q.conversationId);
    const params = [p.like, qs(q.slug), qs(q.status), qs(q.channel), conv && UUID_RE.test(conv) ? conv : null];
    const from = `FROM chat_messages m JOIN chat_conversations c ON c.id = m.conversation_id WHERE ${where}`;
    const [rows, total] = await Promise.all([
      this.pool.query(
        `SELECT m.id, m.conversation_id AS "conversationId", m.collection_slug AS slug, m.query, m.answer, m.status,
                m.error_message AS "errorMessage", m.total_tokens AS "totalTokens", m.latency_ms AS "latencyMs",
                m.feedback, m.citations, m.created_at AS "createdAt", c.channel, c.origin, c.user_ref AS "userRef",
                (SELECT count(*)::int FROM chat_messages x WHERE x.conversation_id = m.conversation_id AND x.sender_type <> 'agent') AS "turnCount",
                (SELECT count(*)::int FROM chat_messages x WHERE x.conversation_id = m.conversation_id
                    AND x.sender_type <> 'agent' AND (x.created_at, x.id) <= (m.created_at, m.id)) AS "turnNo"
           ${from} ORDER BY ${p.orderBy} LIMIT $6 OFFSET $7`,
        [...params, p.limit, p.offset],
      ),
      this.pool.query(`SELECT count(*)::int AS n ${from}`, params),
    ]);
    return paginated(rows.rows, total.rows[0].n, p);
  }

  async conversation(id: string) {
    const { rows } = await this.pool.query(
      `SELECT id, query, answer, status, error_message AS "errorMessage", total_tokens AS "totalTokens",
              latency_ms AS "latencyMs", feedback, citations, created_at AS "createdAt"
         FROM chat_messages WHERE conversation_id=$1 AND sender_type <> 'agent' ORDER BY created_at`,
      [id],
    );
    return rows;
  }

  /** Public widget view: exposes only the conversation state and chat messages. */
  async publicConversation(slug: string, id: string, userRef: string) {
    const conversation = await this.pool.query(
      `SELECT id, status, handover_mode, updated_at
         FROM chat_conversations
        WHERE id=$1 AND collection_slug=$2 AND user_ref=$3`,
      [id, slug, userRef],
    );
    if (!conversation.rowCount) throw new NotFoundException('Conversation not found');
    const messages = await this.pool.query(
      `SELECT id, query, answer, sender_type, created_at
         FROM chat_messages
        WHERE conversation_id=$1
        ORDER BY created_at, id`,
      [id],
    );
    return { ...conversation.rows[0], messages: messages.rows };
  }

  async stats(slug?: string) {
    const { rows } = await this.pool.query(
      `SELECT collection_slug AS slug, COUNT(*)::int AS messages,
              COUNT(*) FILTER (WHERE status='error')::int AS errors,
              COALESCE(SUM(total_tokens),0)::int AS "totalTokens",
              COUNT(DISTINCT conversation_id)::int AS conversations,
              COUNT(*) FILTER (WHERE feedback=1)::int AS "helpful",
              COUNT(*) FILTER (WHERE feedback=-1)::int AS "unhelpful"
         FROM chat_messages
        WHERE created_at > NOW() - INTERVAL '30 days' AND sender_type <> 'agent' AND ($1::text IS NULL OR collection_slug=$1) AND ${slugScope('collection_slug')}
        GROUP BY collection_slug ORDER BY messages DESC`,
      [slug || null],
    );
    return rows;
  }
}
