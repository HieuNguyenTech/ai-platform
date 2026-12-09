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
  jobMaxAttempts: number;
  pipelineVersion: number;
  maxItemsPerRequest: number;
  maxBodyMb: number;
  signatureWindowSec: number;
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
    jobMaxAttempts: num(e.JOB_MAX_ATTEMPTS, 5),
    pipelineVersion: num(e.PIPELINE_VERSION, 1),
    maxItemsPerRequest: num(e.MAX_ITEMS_PER_REQUEST, 50),
    maxBodyMb: num(e.MAX_BODY_MB, 5),
    signatureWindowSec: num(e.SIGNATURE_WINDOW_SEC, 300),
  };
  return cached;
}
