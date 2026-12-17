export interface Citation {
  articleId: number;
  title: string;
  url: string | null;
  similarity: number;
}

/** Kết quả tra cứu, kèm mã băm đoạn để lấy câu hỏi gợi ý (không trả ra ngoài). */
export type RetrievedHit = Citation & { chunk?: string | null };

/** Dưới mức này bài chỉ là "gần giống", chưa đủ để dẫn làm căn cứ (câu hỏi cụt như "anh muốn gieo vụ đông xuân" hay khớp nhầm ở 0.5–0.6). */
export const DEFAULT_CITATION_MIN = 0.65;

const TTL_MS = 2 * 60_000;
interface Entry {
  at: number;
  query: string;
  hits: RetrievedHit[];
  internal: boolean;
}
const store = new Map<string, Entry[]>();

const norm = (query: string) => query.trim().toLowerCase();

/**
 * Ghi lại các bài Dify vừa lấy được (gọi từ endpoint retrieval).
 * internal = có thể là lượt gọi nội bộ (bộ nhớ, chấm câu trả lời, kiểm thử): chỉ dùng khi trùng đúng câu hỏi.
 */
export function rememberHits(slug: string, query: string, hits: RetrievedHit[], internal = false) {
  const now = Date.now();
  const fresh = (store.get(slug) ?? []).filter((e) => now - e.at <= TTL_MS);
  store.set(slug, [...fresh, { at: now, query: norm(query), hits, internal }]);
}

/**
 * Lượt tra cứu thuộc về một câu hỏi. Dify không gửi mã hội thoại sang bước tra cứu, và có thể đã viết lại câu hỏi,
 * nên: ưu tiên lượt trùng đúng câu; không có thì lấy lượt duy nhất xảy ra từ lúc lượt chat bắt đầu (`since`).
 * Có nhiều hơn một lượt (hai khách hỏi cùng lúc) thì không đoán: thà thiếu nguồn còn hơn dẫn nhầm. Lượt đã dùng bị xóa.
 */
function claim(slug: string, query: string, since?: number): Entry | undefined {
  const now = Date.now();
  const list = (store.get(slug) ?? []).filter((e) => now - e.at <= TTL_MS && (since === undefined || e.at >= since));
  let found = list.filter((e) => e.query === norm(query)).at(-1);
  if (!found && since !== undefined) {
    const others = list.filter((e) => !e.internal);
    if (others.length === 1) found = others[0];
  }
  if (found) store.set(slug, store.get(slug)!.filter((e) => e !== found));
  return found;
}

/** Lấy (và tiêu thụ) các đoạn đã tra được cho câu hỏi. */
export function takeHits(slug: string, query: string, since?: number): RetrievedHit[] {
  return claim(slug, query, since)?.hits ?? [];
}

/** Gom theo bài, giữ điểm cao nhất, chỉ lấy bài đủ giống. */
export function toCitations(hits: RetrievedHit[], minSimilarity = DEFAULT_CITATION_MIN, limit = 3): Citation[] {
  const by = new Map<number, Citation>();
  for (const { chunk: _, ...h } of hits) {
    const cur = by.get(h.articleId);
    if (!cur || h.similarity > cur.similarity) by.set(h.articleId, h);
  }
  return [...by.values()].filter((c) => c.similarity >= minSimilarity).sort((a, b) => b.similarity - a.similarity).slice(0, limit);
}

export function takeCitations(slug: string, query: string, minSimilarity = DEFAULT_CITATION_MIN, since?: number, limit = 3): Citation[] {
  return toCitations(takeHits(slug, query, since), minSimilarity, limit);
}

/** Dòng "Nguồn" nối cuối câu trả lời; chỉ gồm bài có URL. Rỗng nếu không có bài nào để dẫn. */
export function sourcesText(citations: Citation[]): string {
  const withUrl = citations.filter((c) => c.url);
  if (!withUrl.length) return '';
  return '\n\nNguồn:\n' + withUrl.map((c) => `- ${c.title}: ${c.url}`).join('\n');
}
