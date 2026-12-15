/**
 * Phân loại nguyên nhân một câu trả lời chưa tốt và đề xuất cách sửa, chỉ dựa trên bằng chứng có sẵn (không gọi LLM):
 * kết quả truy xuất kiến thức của chính lượt hỏi đó. Luật đơn giản, giải thích được; có thể thay bằng LLM sau mà không đổi API.
 */
export const CAUSES = ['no_knowledge', 'weak_match', 'bad_answer', 'no_retrieval', 'system_error', 'unknown'] as const;
export type Cause = (typeof CAUSES)[number];

export const ACTIONS = ['add_faq', 'improve_article', 'review_prompt', 'review_workflow', 'check_workflow', 'review'] as const;
export type SuggestedAction = (typeof ACTIONS)[number];

/** Dưới ngưỡng này coi như kho kiến thức không có nội dung liên quan. */
export const NO_KNOWLEDGE_BELOW = 0.5;
/** Từ ngưỡng này trở lên coi như đã tìm đúng nội dung; nếu vẫn bị 👎 thì lỗi nằm ở cách trả lời. */
export const GOOD_MATCH_FROM = 0.7;

export interface ClassifyInput {
  source: string;
  /** Số đoạn tìm thấy ở lượt truy xuất của câu hỏi; null = không có log truy xuất nào khớp. */
  hits: number | null;
  /** Độ giống cao nhất; null nếu không có đoạn nào. */
  topSimilarity: number | null;
}

export interface Classification {
  cause: Cause;
  suggestedAction: SuggestedAction;
  /** Số liệu đã dùng để kết luận, hiển thị cho người quản trị tự kiểm tra. */
  evidence: { hits: number | null; topSimilarity: number | null };
}

export function classify(i: ClassifyInput): Classification {
  const evidence = { hits: i.hits, topSimilarity: i.topSimilarity };
  const make = (cause: Cause, suggestedAction: SuggestedAction): Classification => ({ cause, suggestedAction, evidence });

  if (i.source === 'error') return make('system_error', 'check_workflow');
  if (i.source === 'manual') return make('unknown', 'review');
  // Chính bot đã nói không có thông tin (model chấm kết luận), nên là thiếu kiến thức bất kể độ khớp truy xuất.
  if (i.source === 'deferred') return make('no_knowledge', 'add_faq');

  const sim = i.topSimilarity;
  // Bot trả lời mà không hề truy xuất kiến thức: workflow không gọi knowledge cho câu này.
  if (i.hits === null && i.source === 'feedback') return make('no_retrieval', 'review_workflow');
  if (i.hits === 0 || sim === null || sim < NO_KNOWLEDGE_BELOW) return make('no_knowledge', 'add_faq');
  if (sim < GOOD_MATCH_FROM) return make('weak_match', 'improve_article');
  // Tìm được nội dung tốt nhưng người dùng vẫn không hài lòng.
  return make('bad_answer', 'review_prompt');
}
