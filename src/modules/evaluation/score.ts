/**
 * Chấm một câu trả lời của bot bằng luật và embedding (không dùng LLM làm giám khảo):
 *  - cụm bắt buộc / cụm bị cấm (so khớp không phân biệt hoa thường và dấu tiếng Việt);
 *  - độ giống ngữ nghĩa với đáp án tham chiếu;
 *  - "có căn cứ": lượt tra cứu kho kiến thức tìm được nội dung đủ giống câu hỏi. Đúng mà không có căn cứ
 *    nghĩa là bot trả lời từ trí nhớ của model, rủi ro bịa khi kiến thức đổi.
 */
export const FAIL_REASONS = ['error', 'missing_phrase', 'forbidden_phrase', 'low_similarity', 'ungrounded'] as const;
export type FailReason = (typeof FAIL_REASONS)[number];

/** Độ giống cosine giữa câu trả lời và đáp án tham chiếu từ mức này trở lên coi là cùng ý. */
export const SIMILAR_FROM = 0.75;
/** Tra cứu có độ giống cao nhất từ mức này trở lên coi là có căn cứ (cùng ngưỡng "không có kiến thức" ở Feedback Learning). */
export const GROUNDED_FROM = 0.5;

/** Hạ chữ thường, bỏ dấu, gộp khoảng trắng: "Gieo  MẠ" và "gieo mạ" và "gieo ma" đều khớp nhau. */
export function normalizeText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Cụm nào trong `phrases` có (found) hoặc không có (missing) trong `text`. */
export function matchPhrases(text: string, phrases: string[]) {
  const hay = normalizeText(text);
  const found: string[] = [];
  const missing: string[] = [];
  for (const p of phrases) {
    const needle = normalizeText(p);
    if (!needle) continue;
    (hay.includes(needle) ? found : missing).push(p);
  }
  return { found, missing };
}

export function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

export interface ScoreInput {
  /** Lỗi khi gọi bot; có thì mọi tiêu chí khác bỏ qua. */
  error?: string | null;
  answer: string;
  mustInclude: string[];
  mustNotInclude: string[];
  /** Có đáp án tham chiếu thì cần độ giống; null = case không đặt đáp án. */
  answerSimilarity: number | null;
  /** Độ giống cao nhất ở lượt tra cứu; null = không có đoạn nào. */
  retrievalTopSimilarity: number | null;
  retrievalHits: number | null;
  /** Case không dựa kho kiến thức (vd. chào hỏi) thì không đòi căn cứ. */
  requireGrounded?: boolean;
}

export interface Score {
  passed: boolean;
  failReasons: FailReason[];
  missing: string[];
  forbidden: string[];
}

export function score(i: ScoreInput): Score {
  if (i.error) return { passed: false, failReasons: ['error'], missing: [], forbidden: [] };
  const failReasons: FailReason[] = [];
  const missing = matchPhrases(i.answer, i.mustInclude).missing;
  const forbidden = matchPhrases(i.answer, i.mustNotInclude).found;
  if (missing.length) failReasons.push('missing_phrase');
  if (forbidden.length) failReasons.push('forbidden_phrase');
  if (i.answerSimilarity !== null && i.answerSimilarity < SIMILAR_FROM) failReasons.push('low_similarity');
  const grounded = (i.retrievalHits ?? 0) > 0 && (i.retrievalTopSimilarity ?? 0) >= GROUNDED_FROM;
  if ((i.requireGrounded ?? true) && !grounded) failReasons.push('ungrounded');
  return { passed: failReasons.length === 0, failReasons, missing, forbidden };
}

export interface RunDiff {
  /** Đạt ở lần trước, hỏng ở lần này. */
  regressed: string[];
  /** Hỏng ở lần trước, đạt ở lần này. */
  fixed: string[];
}

/** So hai lần chạy theo mã case; chỉ xét case có mặt ở cả hai lần. */
export function diffRuns(prev: Map<string, boolean>, cur: Map<string, boolean>): RunDiff {
  const regressed: string[] = [];
  const fixed: string[] = [];
  for (const [id, ok] of cur) {
    const was = prev.get(id);
    if (was === undefined) continue;
    if (was && !ok) regressed.push(id);
    if (!was && ok) fixed.push(id);
  }
  return { regressed, fixed };
}
