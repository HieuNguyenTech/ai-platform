/**
 * Các câu hỏi đang được chạy kiểm thử (Evaluation). Dify gọi API tra cứu kiến thức của platform khi trả lời,
 * và lượt tra cứu nào cũng được ghi vào retrieval_logs. Câu kiểm thử không phải câu hỏi thật của khách, nên không
 * được làm tăng số liệu "chưa trả lời được" và hàng đợi huấn luyện: nơi ghi log hỏi ở đây trước khi ghi.
 * Khớp theo chatbot và câu hỏi đã chuẩn hóa (nếu Dify viết lại câu hỏi thì lượt đó vẫn bị ghi: chấp nhận được).
 */
const active = new Map<string, number>();

const key = (slug: string, query: string) => `${slug}|${query.trim().toLowerCase()}`;

/** Đánh dấu một câu hỏi kiểm thử đang chạy. Trả về hàm gỡ dấu; gọi trong `finally`. */
export function markEvalQuery(slug: string, query: string): () => void {
  const k = key(slug, query);
  active.set(k, (active.get(k) ?? 0) + 1);
  return () => {
    const n = (active.get(k) ?? 1) - 1;
    if (n <= 0) active.delete(k);
    else active.set(k, n);
  };
}

/**
 * Chatbot đang bị gọi nội bộ qua Dify (chấm câu trả lời, trích ghi nhớ): khi Dify có node viết lại câu hỏi thì câu tra cứu
 * không còn trùng câu gửi đi, nên không đánh dấu theo chuỗi được. Trong lúc đó bỏ ghi log tra cứu của chatbot này.
 * Đánh đổi: một lượt tra cứu của khách thật xảy ra đúng lúc đó (vài giây) sẽ không được ghi log; hiếm với lưu lượng nhỏ.
 * Đặt MEMORY_LLM_* để các lượt nội bộ không đi qua Dify thì không bị đánh đổi này.
 */
const quiet = new Map<string, number>();

export function markQuietSlug(slug: string): () => void {
  quiet.set(slug, (quiet.get(slug) ?? 0) + 1);
  return () => {
    const n = (quiet.get(slug) ?? 1) - 1;
    if (n <= 0) quiet.delete(slug);
    else quiet.set(slug, n);
  };
}

export const isEvalQuery = (slug: string, query: string) => active.has(key(slug, query)) || quiet.has(slug);
