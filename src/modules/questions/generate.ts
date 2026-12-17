/** Phần thuần của việc sinh câu hỏi: gom đoạn, prompt, đọc và kiểm tra kết quả. */

export interface Chunk {
  hash: string;
  heading: string | null;
  content: string;
}
export interface Generated {
  chunkHash: string;
  question: string;
  quote: string;
}

const MIN_CHUNK_CHARS = 120;
const GROUP_CHARS = 6000;
const PER_CHUNK = 2;
/** Câu tự sinh dài hơn mức này bị loại (prompt yêu cầu 60, chừa biên cho tên giống dài). */
const MAX_AUTO_CHARS = 70;
export const MAX_QUESTION_CHARS = 160;

export const QUESTION_SYSTEM = `Bạn soạn câu hỏi gợi ý để người dùng bấm vào khi đang chat, từ các đoạn tài liệu được đánh số.
Viết như một người dùng bình thường (ví dụ nông dân) gõ trên điện thoại: ngắn, đi thẳng vào việc họ cần làm hoặc cần biết.
Quy tắc:
- Tối đa 60 ký tự, chỉ hỏi MỘT ý. Không ghép hai câu hỏi bằng "và".
- Chỉ nêu tên đối tượng (giống, bệnh, cây trồng) khi thiếu nó thì câu khó hiểu. Không nhồi địa phương, mùa vụ, đơn vị, phương pháp nếu không cần.
- Không viết kiểu đề thi ("được thực hiện như thế nào", "được quy định ra sao", "gồm những gì").
- KHÔNG hỏi về: fanpage, website, liên hệ, quảng cáo, giới thiệu công ty, công cụ tra cứu, lời dặn dành cho đại lý hay nhân viên, phản hồi khen sản phẩm, chi tiết chỉ người đã đọc bài mới biết để hỏi.
- "quote" là câu hoặc cụm chép NGUYÊN VĂN từ đoạn đó và TRẢ LỜI ĐÚNG câu hỏi.
Mỗi đoạn tối đa ${PER_CHUNK} câu, chọn câu đáng hỏi nhất; không có gì đáng hỏi thì bỏ qua đoạn đó. Thà ít mà đúng.
Ví dụ tốt: "Lúa bị khô vằn thì xử lý sao?", "Ngâm giống lúa lai bao lâu?"
Ví dụ xấu: "Lượng phân bón lót super lân cho lúa lai canh tác ở phía Bắc trong vụ Xuân là bao nhiêu cho mỗi sào?"
Chỉ trả về một mảng JSON, không thêm chữ nào khác:
[{"chunk":1,"question":"...","quote":"..."}]`;

/** Bỏ đoạn quá ngắn, gom các đoạn liền nhau cho đủ một lượt gọi. */
export function groupChunks(chunks: Chunk[]): Chunk[][] {
  const groups: Chunk[][] = [];
  let size = 0;
  for (const c of chunks) {
    if (c.content.trim().length < MIN_CHUNK_CHARS) continue;
    if (!groups.length || size + c.content.length > GROUP_CHARS) {
      groups.push([]);
      size = 0;
    }
    groups[groups.length - 1].push(c);
    size += c.content.length;
  }
  return groups;
}

export function questionInput(title: string, group: Chunk[]): string {
  return `Tên tài liệu: ${title}\n\n` + group.map((c, i) => `### Đoạn ${i + 1}${c.heading ? ` - ${c.heading}` : ''}\n${c.content}`).join('\n\n');
}

/** So khớp bỏ qua hoa thường, dấu câu và khoảng trắng. */
export const normalize = (s: string) =>
  s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();

/**
 * Chỉ nhận câu hỏi có trích dẫn thật sự nằm trong đoạn nguồn. Ném lỗi nếu model không trả JSON
 * (để job được thử lại thay vì coi như bài không có gì để hỏi).
 */
export function parseQuestions(text: string, group: Chunk[]): Generated[] {
  const m = text.match(/\[[\s\S]*\]/);
  if (!m) throw new Error('Model không trả về JSON');
  const list: unknown = JSON.parse(m[0]);
  if (!Array.isArray(list)) throw new Error('Model không trả về mảng');
  const out: Generated[] = [];
  const count = new Map<number, number>();
  for (const x of list as { chunk?: unknown; question?: unknown; quote?: unknown }[]) {
    const i = Number(x?.chunk) - 1;
    const chunk = group[i];
    if (!chunk || typeof x.question !== 'string' || typeof x.quote !== 'string') continue;
    const question = x.question.trim();
    const quote = normalize(x.quote);
    if (!question || question.length > MAX_AUTO_CHARS || !quote || !normalize(chunk.content).includes(quote)) continue;
    if ((count.get(i) ?? 0) >= PER_CHUNK) continue;
    count.set(i, (count.get(i) ?? 0) + 1);
    out.push({ chunkHash: chunk.hash, question, quote: x.quote.trim() });
  }
  return out;
}
