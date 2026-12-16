import { BadRequestException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { esc, textToHtml } from '../../common/text';
import type { Dealer } from '../dealers/dealers';
import { readXlsx } from './xlsx';

/** sourceType của bài nhập tay trên trang admin (bài từ hệ thống nguồn mang sourceType riêng của chúng). */
export const MANUAL_SOURCE_TYPE = 'manual';

export interface ManualDoc {
  title: string;
  /** Văn bản, Markdown hoặc HTML (xem `format`). Bỏ trống khi gửi file. */
  content?: string;
  format?: 'text' | 'markdown' | 'html';
  /** File .docx, .pdf hoặc .xlsx dạng base64; server tự đọc chữ ra. */
  file?: { name: string; data: string };
  /** File .xlsx là danh sách đại lý: gán tọa độ để công cụ tìm đại lý gần nhất dùng. */
  dealerList?: boolean;
  language?: string;
  category?: string;
  tags?: string[];
  url?: string;
}

const isStr = (v: unknown): v is string => typeof v === 'string';

/** Markdown tối giản -> HTML. Chỉ đổi tiêu đề; danh sách, bảng, chữ đậm giữ là văn bản, bộ chia đoạn tự đọc (html-blocks). */
function markdownToHtml(md: string) {
  const out: string[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push(`<p>${esc(para.join('\n')).replace(/\n/g, '<br>')}</p>`);
    para = [];
  };
  for (const line of md.split(/\r?\n/)) {
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) {
      flush();
      const n = h[1].length;
      out.push(`<h${n}>${esc(h[2].trim())}</h${n}>`);
    } else if (!line.trim()) flush();
    else para.push(line);
  }
  flush();
  return out.join('\n');
}

// unpdf chỉ có bản ESM; import() động để TypeScript (commonjs) không đổi thành require().
const esmImport = new Function('s', 'return import(s)') as (s: string) => Promise<any>;

async function fileToHtml(file: { name: string; data: string }) {
  try {
    return await readFile(file);
  } catch (e) {
    if (e instanceof BadRequestException) throw e;
    throw new BadRequestException(`Không đọc được file "${file.name}": file hỏng hoặc không đúng định dạng`);
  }
}

const decode = (data: string) => Buffer.from(data.replace(/^data:[^,]*,/, ''), 'base64');

async function readSpreadsheet(file: { name: string; data: string }, asDealerList: boolean) {
  try {
    return await readXlsx(decode(file.data), asDealerList);
  } catch (e) {
    throw new BadRequestException(`Không nhập được file "${file.name}": ${(e as Error).message}`);
  }
}

async function readFile(file: { name: string; data: string }) {
  const buf = Buffer.from(file.data.replace(/^data:[^,]*,/, ''), 'base64');
  if (!buf.length) throw new BadRequestException(`File "${file.name}" rỗng`);
  const ext = file.name.toLowerCase().split('.').pop();
  if (ext === 'docx') {
    const mammoth = await import('mammoth');
    const { value } = await mammoth.convertToHtml({ buffer: buf });
    return value;
  }
  if (ext === 'pdf') {
    const { extractText, getDocumentProxy } = await esmImport('unpdf');
    const pdf = await getDocumentProxy(new Uint8Array(buf));
    const { text } = await extractText(pdf, { mergePages: false });
    return (text as string[]).map((page) => textToHtml(page)).join('\n');
  }
  throw new BadRequestException(`Không đọc được file "${file.name}". Hỗ trợ .docx, .pdf, .xlsx (và .txt, .md, .html đọc trên trình duyệt).`);
}

/** Chuyển một tài liệu nhập tay thành item cho IngestionService. */
export async function toIngestItem(doc: ManualDoc) {
  if (!doc || typeof doc !== 'object') throw new BadRequestException('Tài liệu không hợp lệ');
  if (!isStr(doc.title) || !doc.title.trim()) throw new BadRequestException('Thiếu tiêu đề');
  let content: string;
  let dealers: Dealer[] = [];
  if (doc.file) {
    if (!isStr(doc.file.name) || !isStr(doc.file.data)) throw new BadRequestException('file phải có name và data');
    if (/\.xlsx$/i.test(doc.file.name)) ({ html: content, dealers } = await readSpreadsheet(doc.file, doc.dealerList === true));
    else content = await fileToHtml(doc.file);
  } else {
    if (!isStr(doc.content) || !doc.content.trim()) throw new BadRequestException(`“${doc.title}”: thiếu nội dung`);
    content = doc.format === 'html' ? doc.content : doc.format === 'markdown' ? markdownToHtml(doc.content) : textToHtml(doc.content);
  }
  if (!content.replace(/<[^>]*>/g, '').trim()) throw new BadRequestException(`“${doc.title}”: không đọc được chữ nào trong tài liệu`);

  const metadata: Record<string, unknown> = { manual: true };
  if (Array.isArray(doc.tags)) metadata.tags = doc.tags.filter(isStr).map((t) => t.trim()).filter(Boolean);
  if (isStr(doc.url) && doc.url.trim()) metadata.url = doc.url.trim();
  if (doc.file) metadata.fileName = doc.file.name;
  if (dealers.length) metadata.dealers = dealers;
  const now = new Date();
  return {
    id: randomUUID(),
    title: doc.title.trim().slice(0, 500),
    content,
    language: isStr(doc.language) && /^[a-z]{2}$/.test(doc.language) ? doc.language : 'vi',
    category: isStr(doc.category) && doc.category.trim() ? doc.category.trim() : null,
    metadata,
    publishedAt: now.toISOString(),
    updatedAt: now.toISOString(),
    version: now.getTime(),
  };
}
