import { getConfig } from './config';
import { markEvalQuery, markQuietSlug } from './eval-context';

/**
 * Hỏi model một lượt (không lịch sử): ưu tiên endpoint tương thích OpenAI riêng (MEMORY_LLM_*),
 * không có thì dùng chính app Dify của chatbot. Dùng chung cho bộ nhớ và bộ chấm câu trả lời.
 */
export async function completeText(a: { slug: string; difyAppKey: string; system: string; input: string; userTag: string; timeoutMs?: number }): Promise<string> {
  const cfg = getConfig();
  const signal = AbortSignal.timeout(a.timeoutMs ?? 30_000);
  if (cfg.memoryLlmBaseUrl && cfg.memoryLlmModel) {
    const res = await fetch(`${cfg.memoryLlmBaseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(cfg.memoryLlmApiKey ? { authorization: `Bearer ${cfg.memoryLlmApiKey}` } : {}) },
      body: JSON.stringify({ model: cfg.memoryLlmModel, temperature: 0, messages: [{ role: 'system', content: a.system }, { role: 'user', content: a.input }] }),
      signal,
    });
    if (!res.ok) throw new Error(`LLM ${res.status}`);
    const j: any = await res.json();
    return String(j?.choices?.[0]?.message?.content ?? '');
  }
  if (!cfg.difyBaseUrl || !a.difyAppKey) throw new Error('Không có model (đặt MEMORY_LLM_* hoặc DIFY_BASE_URL và khóa app Dify)');
  // Dify tra cứu kiến thức khi trả lời: đánh dấu để lượt tra cứu này không bị tính là câu hỏi của khách.
  const release = markEvalQuery(a.slug, a.input);
  const releaseQuiet = markQuietSlug(a.slug);
  try {
    const res = await fetch(`${cfg.difyBaseUrl}/chat-messages`, {
      method: 'POST',
      headers: { authorization: `Bearer ${a.difyAppKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ inputs: { system_prompt: a.system }, query: a.input, response_mode: 'blocking', conversation_id: '', user: a.userTag }),
      signal,
    });
    if (!res.ok) throw new Error(`Dify ${res.status}: ${(await res.text().catch(() => '')).slice(0, 300)}`);
    const j: any = await res.json();
    return String(j?.answer ?? '');
  } finally {
    release();
    releaseQuiet();
  }
}

/** Có model để gọi hay không (không kiểm tra khóa từng chatbot). */
export function llmAvailable(): boolean {
  const cfg = getConfig();
  return !!((cfg.memoryLlmBaseUrl && cfg.memoryLlmModel) || cfg.difyBaseUrl);
}
