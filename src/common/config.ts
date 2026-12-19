export interface AppConfig {
  port: number;
  databaseUrl: string;
  adminApiKey: string;
  mcpApiKey: string;
  embeddingBaseUrl: string;
  embeddingApiKey: string;
  embeddingModel: string;
  embeddingDim: number;
  embeddingBatch: number;
  keywordWeight: number;
  workerEnabled: boolean;
  workerPollMs: number;
  workerConcurrency: number;
  /** Chu kỳ tự quét log đưa câu hỏi vào hàng đợi huấn luyện (ms); 0 = tắt, chỉ quét khi bấm nút. */
  trainingCollectMs: number;
  /** false | số tầng proxy tin cậy | true. Cần khi chạy sau nginx/Docker để req.ip là IP người dùng thật. */
  /** true = cho phép công cụ (Tool Registry) gọi vào mạng nội bộ/loopback. Mặc định chặn để tránh SSRF. */
  toolAllowPrivate: boolean;
  /** Model trích ghi nhớ (endpoint tương thích OpenAI). Bỏ trống = dùng chính app Dify của chatbot. */
  memoryLlmBaseUrl: string;
  memoryLlmApiKey: string;
  memoryLlmModel: string;
  /** false = không nhờ model chấm câu trả lời của bot (JUDGE_ENABLED=0). */
  judgeEnabled: boolean;
  trustProxy: boolean | number;
  jobMaxAttempts: number;
  pipelineVersion: number;
  maxItemsPerRequest: number;
  maxBodyMb: number;
  signatureWindowSec: number;
  difyBaseUrl: string;
  /** API key của Workflow Dify dùng chung để review/extract dữ liệu crawl. */
  difyReviewWorkflowApiKey: string;
  encryptionKey: string;
  publicBaseUrl: string;
  chatRateLimitPerMin: number;
  chatMaxQueryChars: number;
  mediaRoot: string;
  mediaMaxMb: number;
}

let cached: AppConfig | undefined;

/** Nạp .env (nếu có). Gọi một lần ở đầu mỗi entrypoint. */
export function loadEnv(): void {
  try {
    process.loadEnvFile();
  } catch {
    /* không có .env thì dùng biến môi trường thật */
  }
}

const num = (v: string | undefined, d: number) => {
  const n = Number(v);
  return v !== undefined && v !== '' && Number.isFinite(n) ? n : d;
};

export function getConfig(): AppConfig {
  if (cached) return cached;
  const e = process.env;
  cached = {
    port: num(e.PORT, 3100),
    databaseUrl: e.DATABASE_URL ?? 'postgres://gst:gst@localhost:5433/gst_ai',
    adminApiKey: e.ADMIN_API_KEY ?? '',
    mcpApiKey: e.MCP_API_KEY ?? '',
    embeddingBaseUrl: (e.EMBEDDING_BASE_URL ?? 'http://localhost:8080/v1').replace(/\/+$/, ''),
    embeddingApiKey: e.EMBEDDING_API_KEY ?? '',
    embeddingModel: e.EMBEDDING_MODEL ?? 'BAAI/bge-m3',
    embeddingDim: num(e.EMBEDDING_DIM, 1024),
    embeddingBatch: Math.max(1, num(e.EMBEDDING_BATCH, 16)),
    keywordWeight: Math.max(0, num(e.KEYWORD_WEIGHT, 0.3)),
    workerEnabled: e.WORKER_ENABLED !== 'false',
    workerPollMs: num(e.WORKER_POLL_MS, 2000),
    workerConcurrency: Math.min(8, Math.max(1, num(e.WORKER_CONCURRENCY, 2))),
    trainingCollectMs: (() => {
      const ms = num(e.TRAINING_COLLECT_MS, 60_000);
      return ms <= 0 ? 0 : Math.max(10_000, ms);
    })(),
    toolAllowPrivate: e.TOOL_ALLOW_PRIVATE === "true",
    memoryLlmBaseUrl: (e.MEMORY_LLM_BASE_URL ?? "").replace(/\/+$/, ""),
    memoryLlmApiKey: e.MEMORY_LLM_API_KEY ?? "",
    memoryLlmModel: e.MEMORY_LLM_MODEL ?? "",
    judgeEnabled: e.JUDGE_ENABLED !== "0",
    trustProxy: e.TRUST_PROXY === 'true' ? true : /^\d+$/.test(e.TRUST_PROXY ?? '') ? Number(e.TRUST_PROXY) : false,
    jobMaxAttempts: num(e.JOB_MAX_ATTEMPTS, 5),
    pipelineVersion: num(e.PIPELINE_VERSION, 3),
    maxItemsPerRequest: num(e.MAX_ITEMS_PER_REQUEST, 50),
    maxBodyMb: num(e.MAX_BODY_MB, 5),
    signatureWindowSec: num(e.SIGNATURE_WINDOW_SEC, 300),
    difyBaseUrl: (e.DIFY_BASE_URL ?? '').replace(/\/+$/, ''),
    difyReviewWorkflowApiKey: e.DIFY_REVIEW_WORKFLOW_API_KEY ?? '',
    encryptionKey: e.ENCRYPTION_KEY ?? '',
    publicBaseUrl: (e.PUBLIC_BASE_URL ?? 'http://localhost:3100').replace(/\/+$/, ''),
    chatRateLimitPerMin: Math.max(1, num(e.CHAT_RATE_LIMIT_PER_MIN, 20)),
    chatMaxQueryChars: Math.max(100, num(e.CHAT_MAX_QUERY_CHARS, 2000)),
    mediaRoot: e.MEDIA_ROOT || 'storage/media',
    mediaMaxMb: Math.max(1, num(e.MEDIA_MAX_MB, 2)),
  };
  return cached;
}
