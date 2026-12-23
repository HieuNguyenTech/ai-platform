import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { Pool } from 'pg';
import { getConfig } from '../../common/config';
import { decryptSecret, encryptSecret } from '../../common/crypto';
import { invalidateCollection, runtimeCache } from '../../common/cache';
import { rulesUsageBytes } from '../../common/storage';
import { InjectPool } from '../../db/db.module';
import { MediaService } from '../media/media.service';

export interface WidgetConfig {
  title?: string;
  /** Dòng nhỏ dưới tiêu đề, ví dụ "Thường trả lời trong vài giây". */
  subtitle?: string;
  /** Ảnh đại diện của bot (URL http/https). Bỏ trống = dùng biểu tượng mặc định. */
  avatarUrl?: string;
  greeting?: string;
  /** Câu hỏi gợi ý hiện khi chưa có tin nhắn (tối đa 6). */
  suggestions?: string[];
  /** Hiện câu hỏi gợi ý (soạn sẵn từ tài liệu) sau mỗi câu trả lời. */
  followUps?: boolean;
  placeholder?: string;
  color?: string;
  position?: 'right' | 'left';
}

export interface ChatSettings {
  slug: string;
  name: string;
  chatEnabled: boolean;
  hasDifyKey: boolean;
  publicKey: string | null;
  allowedOrigins: string[];
  widget: WidgetConfig;
  /** Prompt hệ thống gửi sang Dify (biến system_prompt); null = dùng prompt đặt sẵn trong app Dify. */
  systemPrompt: string | null;
  /** Độ khớp tối thiểu (0.3–0.95) để gắn dòng "Nguồn"; null = mặc định của hệ thống. */
  citationMinSimilarity: number | null;
  /** null = không giới hạn */
  limits: { storageBytes: number | null; dailyMessages: number | null; monthlyTokens: number | null };
  /** Dung lượng các bài chatbot đang đọc (byte). Chỉ có khi gọi get(). */
  usedBytes?: number;
}

export interface ChatSettingsInput {
  enabled?: boolean;
  /** string = đặt khóa mới, null hoặc '' = xóa, bỏ trống = giữ nguyên */
  difyAppKey?: string | null;
  allowedOrigins?: string[];
  widget?: WidgetConfig;
  /** string = đặt, null hoặc '' = xóa, bỏ trống = giữ nguyên */
  systemPrompt?: string | null;
  /** Số 0.3–0.95 = đặt, null = dùng mặc định, bỏ trống = giữ nguyên */
  citationMinSimilarity?: number | null;
  /** Số dương = đặt, 0 hoặc null = bỏ giới hạn, bỏ trống = giữ nguyên */
  limits?: { storageBytes?: number | null; dailyMessages?: number | null; monthlyTokens?: number | null };
}

const MAX_PROMPT_CHARS = 20000;
const ORIGIN_RE = /^https?:\/\/(\*\.)?[a-z0-9.-]+(:\d+)?$/i;

/** Chuẩn hóa origin admin nhập: bỏ dấu / cuối, chữ thường. Cho phép dạng https://*.gst.vn */
export function parseOrigins(input: unknown): string[] {
  if (!Array.isArray(input) || !input.every((x) => typeof x === 'string')) {
    throw new BadRequestException('allowedOrigins must be string[]');
  }
  const out = [...new Set(input.map((o) => o.trim().replace(/\/+$/, '').toLowerCase()).filter(Boolean))];
  const bad = out.find((o) => !ORIGIN_RE.test(o));
  if (bad) throw new BadRequestException(`Invalid origin "${bad}" (ví dụ: https://gst.vn, https://*.gst.vn, http://localhost:5173)`);
  return out;
}

export function originAllowed(origin: string | undefined, allowed: string[]): boolean {
  if (!origin) return false;
  const o = origin.toLowerCase();
  return allowed.some((a) => {
    if (a === o) return true;
    const m = /^(https?):\/\/\*\.(.+)$/.exec(a);
    if (!m) return false;
    try {
      const u = new URL(o);
      return u.protocol === `${m[1]}:` && u.host.endsWith(`.${m[2]}`);
    } catch {
      return false;
    }
  });
}

function parseWidget(input: unknown): WidgetConfig {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) throw new BadRequestException('widget must be an object');
  const w = input as Record<string, unknown>;
  const str = (k: string, max: number) => {
    const v = w[k];
    if (v === undefined || v === null || v === '') return undefined;
    if (typeof v !== 'string' || v.length > max) throw new BadRequestException(`widget.${k} must be a string (<= ${max} chars)`);
    return v.trim();
  };
  const color = str('color', 20);
  if (color && !/^#[0-9a-f]{3,8}$/i.test(color)) throw new BadRequestException('widget.color must be a hex color like #16a34a');
  const avatarUrl = str('avatarUrl', 500);
  if (avatarUrl && !/^https?:\/\//i.test(avatarUrl)) throw new BadRequestException('widget.avatarUrl must be an http(s) URL');
  const position = str('position', 10);
  if (position && position !== 'right' && position !== 'left') throw new BadRequestException('widget.position must be right or left');
  let suggestions: string[] | undefined;
  if (w.suggestions !== undefined && w.suggestions !== null) {
    if (!Array.isArray(w.suggestions) || !w.suggestions.every((x) => typeof x === 'string' && x.length <= 120)) {
      throw new BadRequestException('widget.suggestions must be string[] (<= 120 chars each)');
    }
    suggestions = w.suggestions.map((x: string) => x.trim()).filter(Boolean).slice(0, 6);
    if (!suggestions.length) suggestions = undefined;
  }
  return {
    title: str('title', 80),
    subtitle: str('subtitle', 120),
    avatarUrl,
    suggestions,
    followUps: w.followUps === true || undefined,
    greeting: str('greeting', 500),
    placeholder: str('placeholder', 120),
    color,
    position: position as WidgetConfig['position'],
  };
}

@Injectable()
export class ChatSettingsService {
  constructor(
    @InjectPool() private readonly pool: Pool,
    private readonly media: MediaService,
  ) {}

  private async row(slug: string) {
    const { rows } = await this.pool.query(
      `SELECT slug, name, chat_enabled, dify_app_key_enc, public_key, allowed_origins, widget, system_prompt, rules, storage_limit_bytes, daily_message_limit, monthly_token_limit, citation_min_similarity FROM collections WHERE slug=$1`,
      [slug],
    );
    return rows[0] ?? null;
  }

  private view(r: any): ChatSettings {
    return {
      slug: r.slug,
      name: r.name,
      chatEnabled: r.chat_enabled,
      hasDifyKey: !!r.dify_app_key_enc,
      publicKey: r.public_key,
      allowedOrigins: r.allowed_origins,
      widget: r.widget ?? {},
      systemPrompt: r.system_prompt ?? null,
      citationMinSimilarity: r.citation_min_similarity == null ? null : Number(r.citation_min_similarity),
      limits: {
        storageBytes: r.storage_limit_bytes == null ? null : Number(r.storage_limit_bytes),
        dailyMessages: r.daily_message_limit,
        monthlyTokens: r.monthly_token_limit == null ? null : Number(r.monthly_token_limit),
      },
    };
  }

  async get(slug: string): Promise<ChatSettings> {
    const r = await this.row(slug);
    if (!r) throw new NotFoundException();
    return { ...this.view(r), usedBytes: await rulesUsageBytes(this.pool, r.rules ?? {}) };
  }

  async update(slug: string, input: ChatSettingsInput): Promise<ChatSettings> {
    const r = await this.row(slug);
    if (!r) throw new NotFoundException();
    let keyEnc: string | null = r.dify_app_key_enc;
    if (input.difyAppKey !== undefined) {
      if (input.difyAppKey === null || input.difyAppKey === '') keyEnc = null;
      else if (typeof input.difyAppKey !== 'string' || input.difyAppKey.length > 200) {
        throw new BadRequestException('difyAppKey must be a string');
      } else {
        if (!getConfig().encryptionKey) throw new BadRequestException('ENCRYPTION_KEY chưa được cấu hình trên server');
        keyEnc = encryptSecret(input.difyAppKey.trim());
      }
    }
    const enabled = input.enabled === undefined ? r.chat_enabled : input.enabled === true;
    if (enabled && !keyEnc) throw new BadRequestException('Cần khóa app Dify trước khi bật chat');
    const origins = input.allowedOrigins === undefined ? r.allowed_origins : parseOrigins(input.allowedOrigins);
    const widget = input.widget === undefined ? r.widget : parseWidget(input.widget);
    let prompt: string | null = r.system_prompt ?? null;
    if (input.systemPrompt !== undefined) {
      if (input.systemPrompt !== null && typeof input.systemPrompt !== 'string') throw new BadRequestException('systemPrompt must be a string');
      if ((input.systemPrompt ?? '').length > MAX_PROMPT_CHARS) throw new BadRequestException(`Prompt dài quá ${MAX_PROMPT_CHARS} ký tự`);
      prompt = input.systemPrompt?.trim() || null;
    }
    let citationMin: number | null = r.citation_min_similarity == null ? null : Number(r.citation_min_similarity);
    if (input.citationMinSimilarity !== undefined) {
      const v = input.citationMinSimilarity;
      if (v === null) citationMin = null;
      else if (typeof v !== 'number' || !Number.isFinite(v) || v < 0.3 || v > 0.95) throw new BadRequestException('Ngưỡng nguồn phải từ 0.3 đến 0.95');
      else citationMin = Math.round(v * 100) / 100;
    }
    const lim = (cur: unknown, v: number | null | undefined) => {
      if (v === undefined) return cur ?? null;
      if (v === null || v === 0) return null;
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) throw new BadRequestException('Giới hạn phải là số dương');
      return Math.floor(v);
    };
    const storage = lim(r.storage_limit_bytes, input.limits?.storageBytes);
    const daily = lim(r.daily_message_limit, input.limits?.dailyMessages);
    const monthly = lim(r.monthly_token_limit, input.limits?.monthlyTokens);
    // Lần đầu bật chat thì cấp sẵn khóa công khai cho widget.
    const publicKey = r.public_key ?? (enabled ? this.newPublicKey() : null);
    const { rows } = await this.pool.query(
      `UPDATE collections SET chat_enabled=$2, dify_app_key_enc=$3, allowed_origins=$4, widget=$5, public_key=$6,
            storage_limit_bytes=$7, daily_message_limit=$8, monthly_token_limit=$9, system_prompt=$10, citation_min_similarity=$11, updated_at=NOW()
        WHERE slug=$1 RETURNING slug, name, chat_enabled, dify_app_key_enc, public_key, allowed_origins, widget, system_prompt, rules, storage_limit_bytes, daily_message_limit, monthly_token_limit, citation_min_similarity`,
      [slug, enabled, keyEnc, origins, widget, publicKey, storage, daily, monthly, prompt, citationMin],
    );
    // Đổi hoặc bỏ ảnh đại diện thì xóa file cũ đã tải lên.
    const oldAvatar = r.widget?.avatarUrl;
    if (oldAvatar && oldAvatar !== widget?.avatarUrl) await this.media.removeByUrl(oldAvatar);
    invalidateCollection(slug);
    return this.view(rows[0]);
  }

  async rotatePublicKey(slug: string): Promise<ChatSettings> {
    const { rows } = await this.pool.query(
      `UPDATE collections SET public_key=$2, updated_at=NOW() WHERE slug=$1
        RETURNING slug, name, chat_enabled, dify_app_key_enc, public_key, allowed_origins, widget, system_prompt, rules, storage_limit_bytes, daily_message_limit, monthly_token_limit, citation_min_similarity`,
      [slug, this.newPublicKey()],
    );
    if (!rows[0]) throw new NotFoundException();
    invalidateCollection(slug);
    return this.view(rows[0]);
  }

  /** Dữ liệu cần để chat: null nếu collection không tồn tại. */
  async runtime(slug: string) {
    const hit = runtimeCache.get(slug);
    if (hit !== undefined) return hit as Awaited<ReturnType<ChatSettingsService['loadRuntime']>>;
    const rt = await this.loadRuntime(slug);
    // Slug không tồn tại thì không cache, để người lạ dò slug không làm đầy cache.
    if (rt) runtimeCache.set(slug, rt);
    return rt;
  }

  private async loadRuntime(slug: string) {
    const r = await this.row(slug);
    if (!r) return null;
    return {
      ...this.view(r),
      difyAppKey: r.dify_app_key_enc ? decryptSecret(r.dify_app_key_enc) : null,
    };
  }

  embedSnippet(s: ChatSettings): string | null {
    if (!s.publicKey) return null;
    const base = getConfig().publicBaseUrl;
    return `<script src="${base}/widget.js" data-bot="${s.slug}" data-key="${s.publicKey}" defer></script>`;
  }

  private newPublicKey() {
    return 'widget_' + randomBytes(16).toString('hex');
  }
}
