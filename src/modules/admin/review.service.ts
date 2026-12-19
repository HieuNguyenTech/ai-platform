import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { getConfig } from '../../common/config';

export type ReviewResult = { keep: boolean; score?: number; reason?: string; cleanContent?: string; facts?: Record<string, unknown>; changes?: string[] };

@Injectable()
export class ReviewService {
  async review(input: { sourceId: string; url: string; title: string; content: string; prompt?: string | null; schema?: unknown }): Promise<ReviewResult> {
    const cfg = getConfig();
    if (!cfg.difyBaseUrl || !cfg.difyReviewWorkflowApiKey) throw new ServiceUnavailableException('Chưa cấu hình Dify Workflow review');
    const res = await fetch(`${cfg.difyBaseUrl}/workflows/run`, {
      method: 'POST',
      headers: { authorization: `Bearer ${cfg.difyReviewWorkflowApiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        inputs: {
          source_id: input.sourceId,
          url: input.url,
          title: input.title,
          content: input.content,
          review_prompt: input.prompt ?? '',
          extraction_schema: JSON.stringify(input.schema ?? {})
        },
        response_mode: 'blocking',
        user: `source-review:${input.sourceId}`
      }),
      signal: AbortSignal.timeout(60_000)
    });
    if (!res.ok) throw new Error(`Dify review ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const body: any = await res.json();
    const raw = body?.data?.outputs?.result ?? body?.data?.outputs?.text ?? body?.data?.outputs;
    const parsed = typeof raw === 'string' ? JSON.parse(raw.replace(/^```json\s*|```$/g, '').trim()) : raw;
    if (!parsed || typeof parsed.keep !== 'boolean') throw new Error('Dify review trả về JSON không hợp lệ');
    return parsed as ReviewResult;
  }
}
