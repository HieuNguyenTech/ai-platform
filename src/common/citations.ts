export interface Citation {
  articleId: number;
  title: string;
  url: string | null;
  similarity: number;
}

/** Dưới mức này bài chỉ là "gần giống", chưa đủ để dẫn làm căn cứ (câu hỏi cụt như "anh muốn gieo vụ đông xuân" hay khớp nhầm ở 0.5–0.6). */
export const DEFAULT_CITATION_MIN = 0.65;

const TTL_MS = 2 * 60_000;
const store = new Map<string, { at: number; hits: Citation[] }>();

const key = (slug: string, query: string) => `${slug}\n${query.trim().toLowerCase()}`;

/** Ghi lại các bài Dify vừa lấy được cho câu hỏi này (gọi từ endpoint retrieval). */
export function rememberHits(slug: string, query: string, hits: Citation[]) {
  const now = Date.now();
  if (store.size > 500) for (const [k, v] of store) if (now - v.at > TTL_MS) store.delete(k);
  store.set(key(slug, query), { at: now, hits });
}

/** Lấy các bài đã dùng cho câu hỏi; gom theo bài, giữ điểm cao nhất, chỉ lấy bài đủ giống. */
export function takeCitations(slug: string, query: string, minSimilarity = DEFAULT_CITATION_MIN, limit = 3): Citation[] {
  const e = store.get(key(slug, query));
  if (!e || Date.now() - e.at > TTL_MS) return [];
  const by = new Map<number, Citation>();
  for (const h of e.hits) {
    const cur = by.get(h.articleId);
    if (!cur || h.similarity > cur.similarity) by.set(h.articleId, h);
  }
  return [...by.values()].filter((c) => c.similarity >= minSimilarity).sort((a, b) => b.similarity - a.similarity).slice(0, limit);
}

/** Dòng "Nguồn" nối cuối câu trả lời; chỉ gồm bài có URL. Rỗng nếu không có bài nào để dẫn. */
export function sourcesText(citations: Citation[]): string {
  const withUrl = citations.filter((c) => c.url);
  if (!withUrl.length) return '';
  return '\n\nNguồn:\n' + withUrl.map((c) => `- ${c.title}: ${c.url}`).join('\n');
}
