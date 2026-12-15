import { BadRequestException } from '@nestjs/common';
import type { ArticleFilters } from '../articles/articles.service';

export interface FaqPlan {
  sourceType: string;
  language: string;
  category: string | null;
  tags: string[];
  /** Những chỗ đã tự chỉnh cho khớp luật của chatbot, để báo lại cho người dùng. */
  adjusted: string[];
}

const DEFAULT_LANGUAGE = 'vi';
const has = (list: string[] | undefined): list is string[] => !!list?.length;

/**
 * Chatbot chỉ đọc bài khớp ĐỒNG THỜI cả 5 luật (nguồn, loại, ngôn ngữ, danh mục, thẻ). Bài FAQ vừa tạo phải thỏa hết,
 * nếu không thì tạo xong chatbot vẫn không bao giờ thấy nó. Hàm này tính các thuộc tính của bài FAQ theo luật của
 * chatbot phát sinh câu hỏi; chỉ riêng nguồn là không tự đổi được (do người dùng chọn) nên sai thì báo lỗi.
 */
export function planFaq(rules: ArticleFilters, input: { sourceId: string; category?: string; faqType: string }): FaqPlan {
  const adjusted: string[] = [];

  if (has(rules.sourceIds) && !rules.sourceIds.includes(input.sourceId)) {
    throw new BadRequestException(`Chatbot này không đọc nguồn “${input.sourceId}”. Hãy chọn một trong: ${rules.sourceIds.join(', ')}`);
  }

  let sourceType = input.faqType;
  if (has(rules.sourceTypes) && !rules.sourceTypes.includes(sourceType)) {
    sourceType = rules.sourceTypes[0];
    adjusted.push(`loại tài liệu: ${sourceType}`);
  }

  let language = DEFAULT_LANGUAGE;
  if (has(rules.languages) && !rules.languages.includes(language)) {
    language = rules.languages[0];
    adjusted.push(`ngôn ngữ: ${language}`);
  }

  const wanted = input.category?.trim() || null;
  let category = wanted;
  if (has(rules.categories) && !(wanted && rules.categories.includes(wanted))) {
    category = rules.categories[0];
    adjusted.push(`danh mục: ${category}`);
  }

  // Luật thẻ so khớp kiểu "có ít nhất một thẻ trùng", nên thêm các thẻ của luật là đủ.
  const tags = [...new Set(['faq', ...(rules.tags ?? [])])];
  if (has(rules.tags)) adjusted.push(`thẻ: ${rules.tags.join(', ')}`);

  return { sourceType, language, category, tags, adjusted };
}
