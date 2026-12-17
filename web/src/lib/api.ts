/** Gọi API admin qua route /api/admin của chính app (cookie mang khóa). */
export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`/api/admin/${path}`, {
    method: init.method ?? 'GET',
    headers: init.body === undefined ? undefined : { 'content-type': 'application/json' },
    body: init.body === undefined ? undefined : JSON.stringify(init.body)
  });
  if (res.status === 401) {
    window.location.href = '/login';
    throw new Error('Phiên đăng nhập đã hết');
  }
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const msg = data?.message;
    throw new Error(Array.isArray(msg) ? msg.join(', ') : (msg ?? `Lỗi ${res.status}`));
  }
  return data as T;
}

export type Source = {
  sourceId: string;
  name: string;
  status: string;
  createdAt: string;
  articleCount?: number;
  /** Mức chiếm DB thực tế của nguồn (bài + đoạn + vector), byte. */
  sizeBytes?: number;
  /** Giới hạn dung lượng (byte); null = không giới hạn. */
  storageLimitBytes?: number | null;
};

export type CollectionRules = Partial<
  Record<'sourceIds' | 'sourceTypes' | 'languages' | 'categories' | 'tags', string[]>
>;

export type Collection = {
  slug: string;
  name: string;
  rules: CollectionRules;
  createdAt: string;
  updatedAt: string;
  matchingArticles: number;
  chatEnabled: boolean;
};

export type StatusCount = { status: string; count: number };

export type Status = {
  articles: StatusCount[];
  jobs: StatusCount[];
  perSource: { sourceId: string; status: string; count: number; lastUpdated: string }[];
};

export type FailedJob = {
  id: string;
  article_id: string;
  source_id: string;
  external_id: string;
  attempts: number;
  error_message: string | null;
  created_at: string;
};


export type WidgetConfig = {
  title?: string;
  subtitle?: string;
  avatarUrl?: string;
  suggestions?: string[];
  followUps?: boolean;
  greeting?: string;
  placeholder?: string;
  color?: string;
  position?: 'right' | 'left';
};

export type Media = {
  id: string;
  originalName: string;
  mimeType: string;
  size: number;
  folder: string;
  url: string;
  createdAt: string;
};

export type ChatSettings = {
  slug: string;
  name: string;
  chatEnabled: boolean;
  hasDifyKey: boolean;
  publicKey: string | null;
  allowedOrigins: string[];
  widget: WidgetConfig;
  embedSnippet: string | null;
  difyConfigured: boolean;
  systemPrompt: string | null;
  /** Độ khớp tối thiểu để gắn dòng "Nguồn"; null = mặc định của hệ thống (0.65). */
  citationMinSimilarity: number | null;
  /** null = không giới hạn */
  limits: { storageBytes: number | null; dailyMessages: number | null; monthlyTokens: number | null };
  /** Dung lượng các bài chatbot đang đọc (byte). */
  usedBytes?: number;
};

export type UnansweredQuestion = { query: string; slug: string; count: number; bestSimilarity: number | null; lastAt: string };

export type TrainingCause = 'no_knowledge' | 'weak_match' | 'bad_answer' | 'no_retrieval' | 'system_error' | 'unknown';
export type TrainingAction = 'add_faq' | 'improve_article' | 'review_prompt' | 'review_workflow' | 'check_workflow' | 'review';

export type TrainingItem = {
  id: string;
  slug: string;
  source: 'feedback' | 'unanswered' | 'error' | 'manual' | 'deferred';
  query: string;
  occurrences: number;
  lastSeenAt: string;
  sampleMessageId: string | null;
  payload: { answer?: string; error?: string; bestSimilarity?: number | null; verdictReason?: string };
  status: 'open' | 'resolved' | 'ignored';
  resolution: 'faq' | 'article_update' | 'ignored' | null;
  resolutionRef: { sourceId?: string; sourceType?: string; externalId?: string; question?: string; answer?: string; adjusted?: string[] } | null;
  resolvedAt: string | null;
  note: string | null;
  cause: TrainingCause | null;
  suggestedAction: TrainingAction | null;
  evidence: { hits?: number | null; topSimilarity?: number | null };
};

export type TrainingInsight = { cause: TrainingCause; suggestedAction: TrainingAction | null; items: number; occurrences: number };

export type EvalFailReason = 'error' | 'missing_phrase' | 'forbidden_phrase' | 'low_similarity' | 'ungrounded';

export type EvalCase = {
  id: string;
  slug: string;
  question: string;
  expectedAnswer: string | null;
  mustInclude: string[];
  mustNotInclude: string[];
  enabled: boolean;
  trainingItemId: string | null;
  createdAt: string;
};

export type EvalRun = {
  id: string;
  slug: string;
  label: string | null;
  status: 'running' | 'done' | 'failed';
  total: number;
  completed: number;
  passed: number;
  avgSimilarity: number | null;
  avgLatencyMs: number | null;
  totalTokens: number;
  startedAt: string;
  finishedAt: string | null;
};

export type EvalResult = {
  caseId: string;
  question: string;
  answer: string;
  errorMessage: string | null;
  retrievalHits: number | null;
  retrievalTopSimilarity: number | null;
  answerSimilarity: number | null;
  missing: string[];
  forbidden: string[];
  passed: boolean;
  failReasons: EvalFailReason[];
  latencyMs: number | null;
};

export type EvalRunDetail = EvalRun & {
  systemPrompt: string | null;
  errorMessage: string | null;
  results: EvalResult[];
  compare: {
    previous: { id: string; label: string | null; startedAt: string; passed: number; total: number };
    regressed: string[];
    fixed: string[];
    promptChanged: boolean;
  } | null;
};

export type ChatMessage = {
  id: string;
  conversationId: string;
  slug: string;
  query: string;
  answer: string;
  status: 'pending' | 'done' | 'error';
  errorMessage: string | null;
  totalTokens: number | null;
  latencyMs: number | null;
  /** 1 hữu ích, -1 không hữu ích, null chưa chấm */
  feedback: number | null;
  createdAt: string;
  channel: 'widget' | 'api';
  origin: string | null;
  userRef: string | null;
  turnCount?: number;
  turnNo?: number;
};

export type ChatStats = {
  slug: string;
  messages: number;
  errors: number;
  totalTokens: number;
  conversations: number;
  helpful: number;
  unhelpful: number;
};

export { formatDate } from './format';

export type ArticleRow = {
  id: number;
  externalId: string;
  sourceType: string;
  language: string;
  title: string;
  category: string | null;
  visibility: string;
  status: string;
  sourceVersion: string;
  updatedAt: string;
  url: string | null;
  chunkCount: number;
  /** Dung lượng nội dung bài (byte, UTF-8). */
  sizeBytes: number;
};

export type ArticleChunk = {
  index: number;
  heading: string | null;
  content: string;
  chars: number;
  createdAt: string;
  embedding: { dims: number; norm: number; head: number[] };
};

export type ArticleDetail = Omit<ArticleRow, 'url' | 'chunkCount'> & {
  sourceId: string;
  content: string;
  summary: string | null;
  author: string | null;
  metadata: { url?: string; tags?: string[]; [k: string]: unknown };
  upToDate: boolean;
  createdAt: string;
  chunks: ArticleChunk[];
  lastJob: { id: string; status: string; attempts: number; errorMessage: string | null; createdAt: string } | null;
};

export type ServerStats = {
  dbBytes: number;
  disk: { totalBytes: number; freeBytes: number };
  queue: { pending: number; oldestSec: number };
};

export type Role = 'admin' | 'editor' | 'viewer';
export const ROLE_LABEL: Record<Role, string> = { admin: 'Quản trị viên', editor: 'Biên tập viên', viewer: 'Chỉ xem' };
export type Me = { id: string | null; username: string; name: string; role: Role; tenantId: string | null; tenantName?: string | null };
export type UserRow = { id: string; username: string; name: string; role: Role; active: boolean; tenantId: string | null; tenantName: string | null; createdAt: string; lastLoginAt: string | null };
export type AuditRow = { id: string; username: string; action: string; target: string; status: number | null; ip: string | null; createdAt: string };

export type PageMeta = { total: number; page: number; limit: number; totalPages: number };
/** Dạng trả về của mọi API danh sách. */
export type Paginated<T> = { data: T[]; meta: PageMeta };

export type ToolParamType = 'string' | 'number' | 'integer' | 'boolean';
export type ToolParamIn = 'path' | 'query' | 'body';
export type ToolParam = { name: string; type: ToolParamType; description: string; required: boolean; in: ToolParamIn };

export type Tool = {
  id: string;
  name: string;
  description: string;
  method: string;
  url: string;
  params: ToolParam[];
  timeoutMs: number;
  enabled: boolean;
  hasHeaders: boolean;
  slugs: string[];
  calls7d: number;
  errors7d: number;
  createdAt: string;
};

export type ToolCall = {
  id: string;
  toolId: string | null;
  toolName: string;
  slug: string | null;
  source: 'bot' | 'test';
  input: Record<string, unknown> | null;
  ok: boolean;
  httpStatus: number | null;
  outputPreview: string | null;
  errorMessage: string | null;
  latencyMs: number | null;
  createdAt: string;
};

export type ToolResult = { ok: boolean; status: number | null; data: unknown; error?: string; latencyMs: number };

export type MemorySetting = { slug: string; name: string; memoryEnabled: boolean; rules: string; fieldCount: number; users: number };
export type MemoryFieldDef = { key: string; label: string; description: string };
export type MemoryDoc = { slug: string; userRef: string; data: Record<string, string>; hasPrev: boolean; updatedAt: string };

export type TenantKind = 'company' | 'individual';
export type Tenant = { id: string; name: string; kind: TenantKind; taxCode: string | null; address: string | null; phone: string | null; email: string | null; website: string | null; contactName: string | null; note: string | null; active: boolean; createdAt: string; users: number; collections: number; sources: number };
export type TenantResources = {
  collections: { slug: string; name: string; tenantId: string | null }[];
  sources: { sourceId: string; name: string; tenantId: string | null }[];
};

type Totals = { messages: number; conversations: number; users: number; errors: number; tokens: number; avgLatencyMs: number; p95LatencyMs: number; helpful: number; unhelpful: number; helpfulRate: number | null; errorRate: number | null };
export type AnalyticsOverview = {
  days: number;
  slug: string | null;
  totals: Totals;
  previous: Totals;
  unanswered: { total: number; unanswered: number; rate: number | null };
  unansweredPrevious: { total: number; unanswered: number; rate: number | null };
  daily: { date: string; messages: number; conversations: number; tokens: number; promptTokens: number; completionTokens: number; errors: number; unhelpful: number }[];
  topQuestions: { query: string; count: number; unhelpful: number; lastAt: string }[];
  bots: { slug: string; name: string; messages: number; errors: number; tokens: number; helpful: number; unhelpful: number }[];
  training: { open: number; byCause: { cause: string; items: number; occurrences: number }[] };
  evaluation: { slug: string; name: string; label: string | null; passed: number; total: number; rate: number | null; previousRate: number | null; startedAt: string }[];
  tools: { name: string; calls: number; errors: number; avgLatencyMs: number }[];
};

export type SuggestedQuestion = {
  id: number;
  question: string;
  origin: 'auto' | 'manual';
  status: 'active' | 'hidden';
  answerQuote: string | null;
  articleId: number;
  articleTitle: string;
  sourceId: string;
  createdAt: string;
};
