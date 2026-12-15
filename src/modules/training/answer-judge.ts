export type Verdict = 'answered' | 'deferred';

export const JUDGE_SYSTEM = `Bạn kiểm tra chất lượng câu trả lời của một chatbot tư vấn.
Cho biết bot đã THỰC SỰ trả lời được câu hỏi của người dùng hay chưa.
- "answered": bot đưa ra nội dung cụ thể, đúng trọng tâm. Chào hỏi, cảm ơn, hoặc bot hỏi lại một thông tin để làm rõ cũng tính là answered.
- "deferred": bot nói không có thông tin hoặc chưa có số liệu, từ chối, chuyển sang người hoặc bộ phận khác, hoặc chỉ nói chung chung để né câu hỏi vì thiếu thông tin.
Chỉ trả về đúng MỘT dòng JSON, không thêm chữ nào khác:
{"verdict":"answered","reason":"lý do tối đa 20 từ"}
(verdict chỉ là "answered" hoặc "deferred")`;

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) + '…' : s);

export function judgeInput(query: string, answer: string): string {
  return `Câu hỏi của người dùng:\n${clip(query.trim(), 500)}\n\nCâu trả lời của bot:\n${clip(answer.trim(), 1500)}`;
}

/** Đọc kết quả model trả về; null nếu không hiểu được (không đoán). */
export function parseVerdict(text: string): { verdict: Verdict; reason: string } | null {
  const m = text.match(/\{[\s\S]*?\}/);
  if (m) {
    try {
      const j = JSON.parse(m[0]);
      if (j && (j.verdict === 'answered' || j.verdict === 'deferred')) {
        return { verdict: j.verdict, reason: typeof j.reason === 'string' ? j.reason.trim().slice(0, 200) : '' };
      }
    } catch {
      /* rơi xuống cách đọc lỏng bên dưới */
    }
  }
  const loose = text.match(/verdict["']?\s*[:=]\s*["']?(answered|deferred)/i);
  return loose ? { verdict: loose[1].toLowerCase() as Verdict, reason: '' } : null;
}
