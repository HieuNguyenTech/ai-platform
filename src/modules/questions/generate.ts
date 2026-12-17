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
const PER_CHUNK = 3;
export const MAX_QUESTION_CHARS = 160;

export const QUESTION_SYSTEM = `Bạn soạn câu hỏi gợi ý cho chatbot từ các đoạn tài liệu được đánh số.
Với mỗi đoạn, viết tối đa ${PER_CHUNK} câu hỏi mà người dùng thật hay hỏi và CHÍNH đoạn đó trả lời được.
Câu hỏi phải tự hiểu được khi đứng một mình (nêu rõ tên đối tượng, không viết "nó", "giống này", "tài liệu trên"), cùng ngôn ngữ với tài liệu, không trùng nhau.
"quote" là một câu hoặc cụm chép NGUYÊN VĂN từ đoạn đó, chứa câu trả lời.
Đoạn không có gì đáng hỏi thì bỏ qua.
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
    if (!question || question.length > MAX_QUESTION_CHARS || !quote || !normalize(chunk.content).includes(quote)) continue;
    if ((count.get(i) ?? 0) >= PER_CHUNK) continue;
    count.set(i, (count.get(i) ?? 0) + 1);
    out.push({ chunkHash: chunk.hash, question, quote: x.quote.trim() });
  }
  return out;
}
