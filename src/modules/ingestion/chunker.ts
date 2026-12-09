import { htmlToText } from '../../common/text';

export interface Chunk {
  heading: string | null;
  content: string;
}

const MAX_CHARS = 1200;
const OVERLAP_CHARS = 150;

/** Tách HTML theo <h1>-<h3>, mỗi mục gom đoạn văn thành chunk <= MAX_CHARS. */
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

  const out: Chunk[] = [];
  for (const s of sections) {
    const text = htmlToText(s.body);
    if (!text) continue;
    for (const piece of pack(text)) out.push({ heading: s.heading, content: piece });
  }
  return out;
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
