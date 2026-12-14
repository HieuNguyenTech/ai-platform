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

export const isEvalQuery = (slug: string, query: string) => active.has(key(slug, query));
