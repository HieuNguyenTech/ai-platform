import { Injectable } from '@nestjs/common';
import { getConfig } from '../../common/config';

/** Gọi endpoint tương thích OpenAI `POST {base}/embeddings`. */
@Injectable()
export class EmbedderService {
  async embed(texts: string[]): Promise<number[][]> {
    const batch = getConfig().embeddingBatch;
    const out: number[][] = [];
    for (let i = 0; i < texts.length; i += batch) {
      out.push(...(await this.call(texts.slice(i, i + batch))));
    }
    return out;
  }

  private readonly cache = new Map<string, { v: number[]; at: number }>();

  /** Embedding một câu hỏi, có cache ngắn hạn (LRU đơn giản) vì câu gợi ý và câu hỏi phổ biến lặp lại nhiều. */
  async embedOne(text: string): Promise<number[]> {
    const key = text.trim().toLowerCase();
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < 10 * 60_000) {
      this.cache.delete(key);
      this.cache.set(key, hit);
      return hit.v;
    }
    const v = (await this.embed([text]))[0];
    this.cache.set(key, { v, at: Date.now() });
    if (this.cache.size > 500) this.cache.delete(this.cache.keys().next().value!);
    return v;
  }

  private async call(input: string[]): Promise<number[][]> {
    const cfg = getConfig();
    const url = `${cfg.embeddingBaseUrl}/embeddings`;
    let res: Response;
    try {
      res = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(cfg.embeddingApiKey ? { authorization: `Bearer ${cfg.embeddingApiKey}` } : {}),
      },
      body: JSON.stringify({ model: cfg.embeddingModel, input }),
      signal: AbortSignal.timeout(60_000),
      });
    } catch (e: any) {
      // 'fetch failed' không nói gì; lấy mã lỗi thật (ECONNREFUSED, ENOTFOUND, timeout...) và địa chỉ đã gọi.
      const cause = e?.cause?.code ?? e?.cause?.message ?? e?.name ?? e?.message;
      throw new Error(`Không gọi được embedding ${url}: ${cause}`);
    }
    if (!res.ok) throw new Error(`Embedding API ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const json = (await res.json()) as { data: { index: number; embedding: number[] }[] };
    const vecs = [...json.data].sort((a, b) => a.index - b.index).map((d) => d.embedding);
    if (vecs.length !== input.length) throw new Error('Embedding API returned wrong number of vectors');
    for (const v of vecs) {
      if (v.length !== cfg.embeddingDim) {
        throw new Error(`Embedding dim ${v.length} != EMBEDDING_DIM ${cfg.embeddingDim}`);
      }
    }
    return vecs;
  }
}
