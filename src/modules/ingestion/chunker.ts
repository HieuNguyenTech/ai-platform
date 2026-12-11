import { htmlToText } from '../../common/text';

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

interface Section {
  heading: string | null;
  text: string;
}

/** Tách HTML theo <h1>-<h3>, mỗi mục gom đoạn văn thành chunk <= MAX_CHARS; bài ngắn giữ một chunk, mục ngắn được gộp. */
export function chunkHtml(html: string): Chunk[] {
  const sections: { heading: string | null; body: string }[] = [];
  const re = /<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi;
  let last = 0;
  let heading: string | null = null;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    sections.push({ heading, body: html.slice(last, m.index) });
    heading = htmlToText(m[1]) || null;
    last = m.index + m[0].length;
  }
  sections.push({ heading, body: html.slice(last) });

  const filled = sections.map((s) => ({ heading: s.heading, text: htmlToText(s.body) })).filter((s) => s.text);
  if (!filled.length) return [];
  if (joinSections(filled).length <= WHOLE_DOC_CHARS) return [toChunk(filled)];
  return groupShort(filled).flatMap((g) =>
    g.length > 1 ? [toChunk(g)] : pack(g[0].text).map((content) => ({ heading: g[0].heading, content })),
  );
}

/** Gộp các mục liền kề khi một bên quá ngắn, miễn tổng không vượt MAX_CHARS. */
function groupShort(sections: Section[]): Section[][] {
  const groups: Section[][] = [];
  for (const s of sections) {
    const prev = groups[groups.length - 1];
    const short = prev && (s.text.length < MIN_CHARS || joinSections(prev).length < MIN_CHARS);
    if (short && joinSections([...prev, s]).length <= MAX_CHARS) prev.push(s);
    else groups.push([s]);
  }
  return groups;
}

const joinSections = (ss: Section[]) => ss.map((s) => (s.heading ? `## ${s.heading}\n${s.text}` : s.text)).join('\n\n');

/** Một mục thì giữ tiêu đề ở cột heading; nhiều mục thì tiêu đề nằm trong nội dung. */
function toChunk(ss: Section[]): Chunk {
  return ss.length === 1 ? { heading: ss[0].heading, content: ss[0].text } : { heading: null, content: joinSections(ss) };
}

function pack(text: string): string[] {
  const paras = text.split(/\n{2,}/).flatMap((p) => (p.length > MAX_CHARS ? splitLong(p) : [p]));
  const out: string[] = [];
  let cur = '';
  for (const p of paras) {
    if (cur && cur.length + p.length + 2 > MAX_CHARS) {
      out.push(cur);
      cur = cur.slice(-OVERLAP_CHARS).replace(/^\S*\s/, '') + '\n\n' + p;
    } else {
      cur = cur ? `${cur}\n\n${p}` : p;
    }
  }
  if (cur.trim()) out.push(cur);
  return out;
}

function splitLong(p: string): string[] {
  const sentences = p.split(/(?<=[.!?。])\s+/);
  const out: string[] = [];
  let cur = '';
  for (const s of sentences) {
    if (s.length > MAX_CHARS) {
      if (cur) out.push(cur), (cur = '');
      for (let i = 0; i < s.length; i += MAX_CHARS) out.push(s.slice(i, i + MAX_CHARS));
    } else if (cur && cur.length + s.length + 1 > MAX_CHARS) {
      out.push(cur);
      cur = s;
    } else {
      cur = cur ? `${cur} ${s}` : s;
    }
  }
  if (cur) out.push(cur);
  return out;
}
