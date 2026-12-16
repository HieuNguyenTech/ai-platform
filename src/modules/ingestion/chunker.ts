import { ANSWER, Block, parseBlocks, QUESTION, renderBlocks } from '../../common/html-blocks';

export interface Chunk {
  heading: string | null;
  content: string;
}

const MAX_CHARS = 1200;
const OVERLAP_CHARS = 150;
/** Bài ngắn (vd. sản phẩm) giữ nguyên một đoạn: tìm trúng là có đủ thông số, vùng thích nghi, giới thiệu. */
const WHOLE_DOC_CHARS = 2000;
/** Mục ngắn hơn mức này được gộp với mục liền kề thay vì thành một đoạn vụn. */
const MIN_CHARS = 300;
/** h1-h3 mở đoạn mới; tiêu đề sâu hơn (h4, "1. ...", dòng in đậm) được gộp với nhau chừng nào còn vừa một đoạn. */
const SPLIT_LEVEL = 3;
/**
 * Một cặp hỏi-đáp giữ nguyên một đoạn tới mức này: câu trả lời bị cắt ra thì đoạn cuối dễ rớt khỏi top K và bot trả lời thiếu ý.
 * Tiếng Việt khoảng 3,6 ký tự/token nên vẫn nằm trong giới hạn 4096 token của máy embedding.
 */
export const FAQ_WHOLE_CHARS = 6000;

type Content = Exclude<Block, { kind: 'heading' }>;

interface Section {
  /** Các tiêu đề từ ngoài vào trong. */
  path: string[];
  level: number;
  /** Mục h1-h3 chứa nó; mục con chỉ gộp với nhau trong cùng mục này. */
  parent: string;
  blocks: Content[];
  /** Cặp hỏi-đáp: không gộp với mục khác. */
  qa?: boolean;
}

/**
 * Chia bài theo cấu trúc: mục theo tiêu đề, trong mục theo đoạn văn / mục danh sách / hàng bảng, không cắt giữa từ.
 * Bài ngắn giữ một đoạn, mục ngắn được gộp, mỗi cặp hỏi-đáp là một đoạn. Mỗi đoạn mang theo đường dẫn tiêu đề của nó.
 */
export function chunkHtml(html: string, wholeDocChars = WHOLE_DOC_CHARS): Chunk[] {
  const blocks = parseBlocks(html);
  if (!blocks.some((b) => b.kind !== 'heading')) return [];
  const sections = toSections(blocks);
  const pairs = sections.filter((s) => s.qa).length;
  // Nhiều cặp hỏi-đáp thì luôn tách, kể cả bài ngắn: mỗi câu hỏi cần vector riêng để tìm trúng.
  if (pairs < 2 && render(sections, []).length <= wholeDocChars) return [toChunk(sections)];
  return group(sections).flatMap(split);
}

function toSections(blocks: Block[]): Section[] {
  const hasPairs = blocks.some((b) => QUESTION.test(b.text)) && blocks.some((b) => ANSWER.test(b.text));
  // Tiêu đề mở đầu và là tiêu đề duy nhất ở cấp cao nhất chính là tên bài, vốn đã được ghép sẵn vào mọi đoạn.
  const levels = blocks.flatMap((b) => (b.kind === 'heading' ? [b.level] : []));
  const [first] = blocks;
  const docTitle = !hasPairs && first.kind === 'heading' && levels.filter((l) => l <= first.level).length === 1 && levels.length > 1 ? first : null;

  const out: Section[] = [];
  let stack: { level: number; text: string }[] = [];
  let cur: Section | null = null;
  const open = (level: number, qa = false) => {
    const parent = stack.filter((h) => h.level <= SPLIT_LEVEL).map((h) => h.text).join('\n');
    cur = { path: stack.map((h) => h.text), level, parent, blocks: [], qa };
    out.push(cur);
  };
  for (const b of blocks) {
    if (hasPairs && QUESTION.test(b.text)) {
      if (b.kind === 'heading') stack = stack.filter((h) => h.level < b.level);
      open(b.kind === 'heading' ? b.level : SPLIT_LEVEL, true);
      cur!.blocks.push({ kind: 'para', text: b.text });
    } else if (b.kind === 'heading') {
      // Tiêu đề nhỏ nằm trong câu trả lời thì thuộc về câu trả lời.
      if (cur && (cur as Section).qa && b.level > Math.max((cur as Section).level, SPLIT_LEVEL)) {
        (cur as Section).blocks.push({ kind: 'para', text: b.text });
        continue;
      }
      stack = stack.filter((h) => h.level < b.level);
      if (b === docTitle) {
        open(b.level);
        cur!.blocks.push({ kind: 'para', text: b.text });
        continue;
      }
      stack.push({ level: b.level, text: b.text });
      open(b.level);
    } else {
      if (!cur) open(SPLIT_LEVEL);
      cur!.blocks.push(b);
    }
  }
  // Tiêu đề không có nội dung riêng: nếu có mục con thì đã nằm trong đường dẫn của mục con, không cần mục rỗng.
  return out.filter((s, i) => s.blocks.length || !isPrefix(s.path, out[i + 1]?.path ?? []));
}

const isPrefix = (a: string[], b: string[]) => a.length <= b.length && a.every((x, i) => x === b[i]);

function commonPath(ss: Section[]): string[] {
  const [head, ...rest] = ss.map((s) => s.path);
  const n = head.findIndex((h, i) => rest.some((p) => p[i] !== h));
  return n < 0 ? head : head.slice(0, n);
}

/** Phần đường dẫn chung nằm ở cột heading; tiêu đề riêng của từng mục nằm trong nội dung. */
function render(ss: Section[], shared: string[]): string {
  let prev = shared;
  const blocks: Block[] = [];
  for (const s of ss) {
    s.path.forEach((text, i) => {
      if (i >= shared.length && s.path.slice(0, i + 1).some((h, k) => h !== prev[k])) blocks.push({ kind: 'heading', level: i + 1, text });
    });
    blocks.push(...s.blocks);
    prev = s.path;
  }
  return renderBlocks(blocks);
}

const headingOf = (path: string[]) => path.slice(-3).join(' > ') || null;

function toChunk(ss: Section[]): Chunk {
  const shared = commonPath(ss);
  return { heading: headingOf(shared), content: render(ss, shared) };
}

/** Gộp các mục liền kề khi một bên quá ngắn hoặc là mục con, miễn tổng không vượt MAX_CHARS. */
function group(sections: Section[]): Section[][] {
  const groups: Section[][] = [];
  for (const s of sections) {
    const prev = groups[groups.length - 1];
    const joinable =
      prev && !s.qa && !prev[0].qa &&
      ((s.level > SPLIT_LEVEL && s.parent === prev[prev.length - 1].parent) || render([s], []).length < MIN_CHARS || render(prev, []).length < MIN_CHARS) &&
      render([...prev, s], []).length <= MAX_CHARS;
    if (joinable) prev.push(s);
    else groups.push([s]);
  }
  return groups;
}

function split(ss: Section[]): Chunk[] {
  const whole = toChunk(ss);
  const limit = ss[0].qa ? FAQ_WHOLE_CHARS : MAX_CHARS;
  if (ss.length > 1 || whole.content.length <= limit) return [whole];
  const [s] = ss;
  // Cặp hỏi-đáp quá dài: câu hỏi đi kèm mọi đoạn của câu trả lời.
  const path = s.qa ? [...s.path, s.blocks[0].text.slice(0, 200)] : s.path;
  return pack(s.blocks).map((content) => ({ heading: headingOf(path), content }));
}

function pack(blocks: Content[]): string[] {
  const parts = blocks.flatMap((b): Content[] => (b.text.length > MAX_CHARS ? splitLong(b.text).map((text) => ({ kind: b.kind, text })) : [b]));
  const out: Content[][] = [];
  let cur: Content[] = [];
  let lead: Content | null = null;
  const size = (bs: Content[]) => renderBlocks(bs).length;

  for (const b of parts) {
    if (cur.length && size([...cur, b]) > MAX_CHARS) {
      // Câu dẫn ("Bà con cần:") không được nằm cuối đoạn, xa phần nó dẫn vào.
      const moved = cur.length > 1 && isLead(cur[cur.length - 1]) ? [cur.pop()!] : [];
      out.push(cur);
      const carry = moved.length ? moved : overlap(cur[cur.length - 1], b, lead);
      cur = size([...carry, b]) <= MAX_CHARS + OVERLAP_CHARS ? carry : [];
    }
    if (isLead(b)) lead = b;
    else if (b.kind === 'para') lead = null;
    cur.push(b);
  }
  if (cur.length) {
    const prev = out[out.length - 1];
    // Đoạn đuôi quá ngắn thì nhập vào đoạn trước, bỏ phần chồng lấn.
    if (prev && size(cur) < MIN_CHARS && size([...prev, ...cur]) <= MAX_CHARS + MIN_CHARS) prev.push(...cur.filter((b) => parts.includes(b) && !prev.includes(b)));
    else out.push(cur);
  }
  return out.map((bs) => renderBlocks(bs));
}

const isLead = (b: Content) => b.kind === 'para' && b.text.length <= OVERLAP_CHARS * 2 && /:$/.test(b.text);

/** Phần lặp lại ở đầu đoạn sau: câu dẫn của danh sách/bảng đang bị ngắt, hoặc câu cuối của đoạn văn trước. */
function overlap(last: Content, next: Content, lead: Content | null): Content[] {
  if (next.kind !== 'para') return lead ? [lead] : [];
  if (last.kind !== 'para') return [];
  const tail = sentences(last.text).pop()!;
  return tail.length <= OVERLAP_CHARS && tail !== last.text ? [{ kind: 'para', text: tail }] : [];
}

const sentences = (s: string) => s.split(/(?<=[.!?。…])\s+/);

function splitLong(text: string): string[] {
  const join = (units: string[], next: (u: string) => string[]): string[] => {
    const out: string[] = [];
    let cur = '';
    for (const u of units.flatMap((x) => (x.length > MAX_CHARS ? next(x) : [x]))) {
      if (cur && cur.length + u.length + 1 > MAX_CHARS) {
        out.push(cur);
        cur = u;
      } else cur = cur ? `${cur} ${u}` : u;
    }
    if (cur) out.push(cur);
    return out;
  };
  const hard = (x: string) => x.match(new RegExp(`[\\s\\S]{1,${MAX_CHARS}}`, 'gu')) ?? [];
  return join(sentences(text), (x) => join(x.split(/(?<=[;,|])\s+/), (y) => join(y.split(/\s+/), hard)));
}
