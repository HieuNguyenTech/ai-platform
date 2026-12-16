import { parseHTML } from 'linkedom';

/**
 * Đọc HTML thành dãy khối theo cấu trúc (tiêu đề, đoạn văn, mục danh sách, hàng bảng). Mọi định dạng nhập vào (HTML của CMS,
 * trang crawl, Word, PDF, Markdown, văn bản dán tay) đều đi qua đây, nên cả cấu trúc viết bằng chữ thường cũng được nhận ra.
 */
export type Block =
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'para' | 'item' | 'row'; text: string };

/** Tiêu đề viết bằng chữ thường xếp dưới h1-h6 để không phá cây tiêu đề thật. */
const LEVEL = { roman: 7, number: 8, letter: 11, bold: 12 };
const HEADING_MAX = 120;

const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'IFRAME', 'HEAD']);
const BLOCK = new Set([
  'ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'BODY', 'CAPTION', 'CENTER', 'DD', 'DETAILS', 'DIV', 'DL', 'DT', 'FIELDSET', 'FIGCAPTION', 'FIGURE',
  'FOOTER', 'FORM', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER', 'HR', 'LI', 'MAIN', 'NAV', 'OL', 'P', 'PRE', 'SECTION', 'SUMMARY', 'TABLE', 'UL',
]);

interface Line {
  text: string;
  /** Cả dòng in đậm. */
  bold: boolean;
}

/** Chuẩn Unicode dựng sẵn (file PDF/máy Mac hay tách rời dấu tiếng Việt), bỏ ký tự vô hình. Giữ tab vì tab ngăn cột khi dán từ Excel. */
const clean = (s: string) =>
  s
    .normalize('NFC')
    .replace(/[­​-‍⁠﻿]/g, '')
    .replace(/[  -  ]/g, ' ');
const squash = (s: string) => s.replace(/\s+/g, ' ').trim();
/** Bỏ ký hiệu Markdown trong dòng, giữ địa chỉ của link. */
const plain = (s: string) =>
  squash(
    s
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]+)\]\((https?:[^)\s]+)[^)]*\)/g, '$1 ($2)')
      .replace(/(\*\*|__)(?=\S)(.+?)\1/g, '$2'),
  );

export function parseBlocks(html: string): Block[] {
  const { document } = parseHTML(`<!doctype html><html><body>${html}</body></html>`);
  const out: Block[] = [];
  walk(document.body, out);
  return dropRepeatedHeadings(promoteNumbered(out));
}

/** Dòng ngắn kiểu "2. Cách xử lý" có thể là tiêu đề hoặc một mục trong danh sách; phải nhìn dòng trước và sau mới biết. */
const candidates = new WeakMap<Block, number>();

/** Là tiêu đề khi có nội dung ngay sau nó. Nhiều dòng số cùng cấp liền nhau là danh sách thì giữ nguyên. */
function promoteNumbered(blocks: Block[]): Block[] {
  return blocks.map((b, i) => {
    const level = candidates.get(b);
    const next = blocks[i + 1];
    if (!level || !next || next.kind === 'heading') return b;
    const before = blocks[i - 1] && candidates.get(blocks[i - 1]);
    const after = candidates.get(next);
    return before === level || (after && after <= level) ? b : { kind: 'heading', level, text: b.text };
  });
}

/** Hai tiêu đề giống hệt nhau liền kề (CMS lặp lại tiêu đề) chỉ giữ một. */
function dropRepeatedHeadings(blocks: Block[]): Block[] {
  return blocks.filter((b, i) => {
    const prev = blocks[i - 1];
    return b.text && !(b.kind === 'heading' && prev?.kind === 'heading' && prev.text === b.text);
  });
}

function walk(node: any, out: Block[]) {
  let inline: any[] = [];
  const flush = () => {
    if (inline.length) out.push(...linesToBlocks(toLines(inline)));
    inline = [];
  };
  for (const child of [...node.childNodes]) {
    const tag = tagOf(child);
    if (SKIP.has(tag)) continue;
    // Thẻ nội dòng bọc thẻ khối (vd. <span><p>..</p></span>) thì đi vào trong.
    if (!tag || (!BLOCK.has(tag) && !hasBlock(child))) {
      if (child.nodeType === 3 || child.nodeType === 1) inline.push(child);
      continue;
    }
    flush();
    if (/^H[1-6]$/.test(tag)) {
      const text = plain(textOf(child));
      if (text) out.push({ kind: 'heading', level: Number(tag[1]), text });
    } else if (tag === 'SUMMARY') {
      const text = plain(textOf(child));
      if (text) out.push({ kind: 'heading', level: LEVEL.letter, text });
    } else if (tag === 'UL' || tag === 'OL') walkList(child, out, 0);
    else if (tag === 'TABLE') walkTable(child, out);
    else if (tag === 'DL') walkDefinitions(child, out);
    else if (tag === 'PRE') out.push(...linesToBlocks(clean(child.textContent ?? '').split(/\r?\n/).map((text) => ({ text, bold: false }))));
    else if (tag !== 'HR') walk(child, out);
  }
  flush();
}

const tagOf = (n: any): string => (n.nodeType === 1 ? String(n.tagName).toUpperCase() : '');
const hasBlock = (n: any): boolean => [...(n.childNodes ?? [])].some((c: any) => BLOCK.has(tagOf(c)) || hasBlock(c));

/** Chữ của một phần tử trên một dòng; các khối con cách nhau bằng dấu cách để không dính chữ. */
function textOf(node: any): string {
  let s = '';
  const visit = (n: any) => {
    if (n.nodeType === 3) s += n.textContent;
    const tag = tagOf(n);
    if (!tag || SKIP.has(tag)) return;
    if (tag === 'BR' || BLOCK.has(tag)) s += ' ';
    for (const c of n.childNodes) visit(c);
    if (BLOCK.has(tag)) s += ' ';
  };
  visit(node);
  return squash(clean(s));
}

/** Các nút nội dòng -> từng dòng chữ, tách tại <br>. */
function toLines(nodes: any[]): Line[] {
  const lines: { text: string; normal: boolean; bold: boolean }[] = [{ text: '', normal: false, bold: false }];
  const visit = (n: any, bold: boolean) => {
    const tag = tagOf(n);
    if (SKIP.has(tag)) return;
    if (tag === 'BR') return void lines.push({ text: '', normal: false, bold: false });
    if (n.nodeType === 3) {
      // Xuống dòng trong mã nguồn HTML không có nghĩa, chỉ <br> mới là ngắt dòng.
      const t = clean(n.textContent ?? '').replace(/\s*[\r\n]\s*/g, ' ');
      const cur = lines[lines.length - 1];
      cur.text += t;
      if (t.trim()) cur[bold ? 'bold' : 'normal'] = true;
      return;
    }
    for (const c of n.childNodes ?? []) visit(c, bold || tag === 'STRONG' || tag === 'B');
  };
  nodes.forEach((n) => visit(n, false));
  return lines.map((l) => ({ text: l.text, bold: l.bold && !l.normal }));
}

const BULLET = /^\s*[-*+•●▪◦‣·–—]\s+(?=\S)/;
const NUMBERED = /^(?:[IVX]{1,5}|\d{1,2}(?:\.\d{1,2}){0,3}|[a-zđ])\s*[.)]\s*\S|^\d{1,2}(?:\.\d{1,2}){1,3}\s+\S/;

function linesToBlocks(raw: Line[]): Block[] {
  const lines = unwrap(raw.filter((l) => l.text.trim() && !/^\s*(?:trang|page)\s+\d+(?:\s*\/\s*\d+)?\s*$/i.test(l.text) && !/^\s*(?:-{3,}|_{3,}|\*{3,}|={3,})\s*$/.test(l.text)));
  const out: Block[] = [];
  for (let i = 0; i < lines.length; i++) {
    const table = textTable(lines, i);
    if (table) {
      out.push(...tableToBlocks(table.rows, table.header));
      i += table.used - 1;
      continue;
    }
    const { text } = lines[i];
    const level = headingLevel(lines[i], i < lines.length - 1 || lines.length === 1);
    if (level) out.push({ kind: 'heading', level, text: plain(text.replace(/^\s*#{1,6}\s+/, '').replace(/\s+#+\s*$/, '')) });
    else if (BULLET.test(text)) out.push({ kind: 'item', text: `${/^\s{2,}/.test(text) ? '  ' : ''}- ${plain(text.replace(BULLET, ''))}` });
    else {
      const block: Block = { kind: NUMBERED.test(text.trim()) ? 'item' : 'para', text: plain(text) };
      const num = isShortLine(text) ? numberLevel(block.text) : 0;
      if (num) candidates.set(block, num);
      out.push(block);
    }
  }
  return out;
}

/** Chữ từ PDF bị ngắt ở cuối mỗi dòng in: dòng sau bắt đầu bằng chữ thường thì nối lại vào câu đang dở. */
function unwrap(lines: Line[]): Line[] {
  const out: Line[] = [];
  for (const l of lines) {
    const prev = out[out.length - 1];
    const continues = prev && /^\s*\p{Ll}/u.test(l.text) && !NUMBERED.test(l.text.trim()) && !/[.!?:;|]\s*$/.test(prev.text) && !/[\t|]/.test(l.text + prev.text);
    if (continues) out[out.length - 1] = { text: `${prev.text.trimEnd()} ${l.text.trim()}`, bold: prev.bold && l.bold };
    else out.push(l);
  }
  return out;
}

function isShortLine(text: string): boolean {
  const bare = plain(text);
  return !!bare && bare.length <= HEADING_MAX && !/[.;,!…]$/.test(bare) && !BULLET.test(text) && !QUESTION.test(bare) && !ANSWER.test(bare);
}

/** Dòng Markdown "## ..." hoặc dòng in đậm trọn vẹn thì trả về cấp tiêu đề, không thì 0. Dòng đánh số xét sau ở promoteNumbered. */
function headingLevel(line: Line, hasBody: boolean): number {
  const text = line.text.trim();
  const md = /^(#{1,6})\s+\S/.exec(text);
  if (md) return md[1].length;
  const bare = plain(text);
  const bold = line.bold || /^(\*\*|__)[^*_]+\1:?$/.test(text);
  return bold && hasBody && bare.length >= 4 && isShortLine(text) && !numberLevel(bare) ? LEVEL.bold : 0;
}

function numberLevel(text: string): number {
  if (/^[IVX]{1,5}\s*[.)]\s*\S/.test(text)) return LEVEL.roman;
  const m = /^(\d{1,2}(?:\.\d{1,2}){0,3})(?:\s*[.)]\s*(?=\D)|\s+(?=\p{Lu}))/u.exec(text);
  if (m) {
    const depth = m[1].split('.').length;
    // "20 Kg", "7 Ngày": số trần không dấu chấm không phải số mục.
    if (depth === 1 && !/^\d{1,2}\s*[.)]/.test(text)) return 0;
    return LEVEL.number + Math.min(depth, 3) - 1;
  }
  return /^[a-zđ]\s*[.)]\s*\S/.test(text) ? LEVEL.letter : 0;
}

/* ---------- danh sách ---------- */

function walkList(list: any, out: Block[], depth: number) {
  const ordered = tagOf(list) === 'OL';
  let n = Number(list.getAttribute?.('start')) || 1;
  for (const li of [...list.childNodes]) {
    const tag = tagOf(li);
    if (tag === 'UL' || tag === 'OL') {
      walkList(li, out, depth + 1);
      continue;
    }
    if (tag !== 'LI') continue;
    const own: any[] = [];
    const nested: any[] = [];
    for (const c of [...li.childNodes]) (['UL', 'OL', 'TABLE'].includes(tagOf(c)) ? nested : own).push(c);
    const text = plain(own.map(textOf).join(' '));
    if (text) out.push({ kind: 'item', text: `${'  '.repeat(Math.min(depth, 3))}${ordered ? `${n++}.` : '-'} ${text}` });
    for (const c of nested) tagOf(c) === 'TABLE' ? walkTable(c, out) : walkList(c, out, text ? depth + 1 : depth);
  }
}

function walkDefinitions(dl: any, out: Block[]) {
  let term = '';
  const flush = () => {
    if (term) out.push({ kind: 'item', text: `- ${term}` });
    term = '';
  };
  const visit = (node: any) => {
    for (const c of [...node.childNodes]) {
      const tag = tagOf(c);
      if (tag === 'DT') {
        flush();
        term = textOf(c);
      } else if (tag === 'DD') {
        const text = textOf(c);
        if (text) out.push({ kind: 'item', text: term ? `- ${term.replace(/:$/, '')}: ${text}` : `- ${text}` });
        term = '';
      } else if (tag) visit(c);
    }
  };
  visit(dl);
  flush();
}

/* ---------- bảng ---------- */

interface Cell {
  text: string;
  th: boolean;
}

function walkTable(table: any, out: Block[]) {
  const rows: Cell[][] = [];
  const trs: any[] = [];
  const collect = (n: any) => {
    for (const c of [...n.childNodes]) {
      const tag = tagOf(c);
      if (tag === 'TR') trs.push(c);
      else if (tag === 'CAPTION') {
        const text = textOf(c);
        if (text) out.push({ kind: 'para', text });
      } else if (tag) collect(c);
    }
  };
  collect(table);
  const cellsOf = (tr: any) => [...tr.childNodes].filter((c: any) => ['TD', 'TH'].includes(tagOf(c)));

  // Bảng chỉ dùng để dàn trang (một cột, hoặc chứa bảng khác): đọc như nội dung thường.
  if (trs.every((tr) => cellsOf(tr).length <= 1) || trs.some((tr) => cellsOf(tr).some((c: any) => hasTable(c)))) {
    for (const tr of trs) for (const c of cellsOf(tr)) walk(c, out);
    return;
  }

  const spans: { left: number; cell: Cell }[] = [];
  for (const tr of trs) {
    const row: Cell[] = [];
    const carry = () => {
      while (spans[row.length]?.left > 0) {
        const s = spans[row.length];
        s.left--;
        row.push(s.cell);
      }
    };
    for (const c of cellsOf(tr) as any[]) {
      carry();
      const cell = { text: plain(textOf(c)), th: tagOf(c) === 'TH' };
      const cols = Math.min(Number(c.getAttribute('colspan')) || 1, 30);
      const down = Math.min(Number(c.getAttribute('rowspan')) || 1, 200) - 1;
      for (let k = 0; k < cols; k++) {
        spans[row.length] = { left: down, cell };
        row.push(cell);
      }
    }
    carry();
    if (row.some((c) => c.text)) rows.push(row);
  }
  out.push(...tableToBlocks(rows));
}

const hasTable = (n: any): boolean => [...(n.childNodes ?? [])].some((c: any) => tagOf(c) === 'TABLE' || hasTable(c));

/** Mỗi hàng thành một dòng tự đủ nghĩa ("Tiêu chí: Tác nhân | Bệnh bạc lá: Vi khuẩn"), nên cắt bảng ở hàng nào cũng không mất tên cột. */
function tableToBlocks(rows: Cell[][], forceHeader = false): Block[] {
  if (!rows.length) return [];
  const width = Math.max(...rows.map((r) => r.length));
  const [first] = rows;
  const full = first.length === width && first.every((c) => c.text);
  const header =
    rows.length > 1 && (forceHeader || (first.length > 1 && first.every((c) => c.th || !c.text)) || (width > 2 && full && !rows.some((r) => r.some((c) => c.th))))
      ? first
      : null;

  return (header ? rows.slice(1) : rows).flatMap((row): Block[] => {
    // Hàng gộp hết các cột là tên nhóm trong bảng.
    if (row.length > 1 && row.every((c) => c === row[0])) return [{ kind: 'row', text: `${row[0].text}:`.replace(/::$/, ':') }];
    const cells = row.filter((c, i) => c !== row[i - 1]);
    if (!header) {
      const [key, ...rest] = cells.map((c) => c.text);
      const values = rest.filter(Boolean).join(' | ');
      return [{ kind: 'row', text: key && values ? `${key.replace(/:$/, '')}: ${values}` : key || values }];
    }
    const parts = row.flatMap((c, i) => {
      if (!c.text || (i > 0 && c === row[i - 1])) return [];
      const name = header[i]?.text.replace(/:$/, '');
      return [name ? `${name}: ${c.text}` : c.text];
    });
    return parts.length ? [{ kind: 'row', text: parts.join(' | ') }] : [];
  });
}

/** Bảng viết bằng chữ: Markdown (| a | b |) hoặc dán từ Excel (ngăn bằng tab). */
function textTable(lines: Line[], from: number): { rows: Cell[][]; used: number; header: boolean } | null {
  const read = (split: (s: string) => string[] | null) => {
    const rows: string[][] = [];
    for (let i = from; i < lines.length; i++) {
      const cells = split(lines[i].text);
      if (!cells || (rows.length && cells.length !== rows[0].length)) break;
      rows.push(cells);
    }
    return rows;
  };
  const toCells = (rows: string[][]) => rows.map((r) => r.map((c) => ({ text: plain(c), th: false })));

  const pipe = read((s) => {
    const t = s.trim();
    return /^\|.*\|$/.test(t) && t.length > 2 ? t.slice(1, -1).split(/(?<!\\)\|/).map((c) => c.replace(/\\\|/g, '|').trim()) : null;
  });
  if (pipe.length > 1) {
    const isRule = (r: string[]) => r.every((c) => /^:?-+:?$/.test(c));
    return { rows: toCells(pipe.filter((r) => !isRule(r))), used: pipe.length, header: isRule(pipe[1]) };
  }
  const tab = read((s) => (/\S\t+\S/.test(s) ? s.replace(/^ +| +$/g, '').split('\t') : null));
  return tab.length > 1 ? { rows: toCells(tab), used: tab.length, header: false } : null;
}

/* ---------- hỏi đáp ---------- */

/** "Câu hỏi: ...", "Hỏi: ...", "Q1: ...", "Câu 3: ..." */
export const QUESTION = /^(?:(?:câu hỏi|hỏi|question)\s*\d{0,3}\s*[:.)\-–]|câu\s*\d{1,3}\s*[:.)\-–]|q\s*\d{0,3}\s*:)/iu;
/** "Trả lời: ...", "Đáp: ...", "A1: ..." */
export const ANSWER = /^(?:(?:câu trả lời|trả lời|đáp án|đáp|answer)\s*\d{0,3}\s*[:.\-–]|a\s*\d{0,3}\s*:)/iu;

/* ---------- chữ ---------- */

/** Ghép khối thành chữ: hàng bảng và mục danh sách liền nhau thì sát dòng, còn lại cách một dòng trống. */
export function renderBlocks(blocks: Block[]): string {
  let s = '';
  blocks.forEach((b, i) => {
    const prev = blocks[i - 1];
    if (prev) s += b.kind !== 'heading' && b.kind !== 'para' && b.kind === prev.kind ? '\n' : '\n\n';
    s += b.kind === 'heading' ? `## ${b.text}` : b.text;
  });
  return s;
}
