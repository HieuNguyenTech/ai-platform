import { BadRequestException } from '@nestjs/common';
import { Readability } from '@mozilla/readability';
import { parseHTML } from 'linkedom';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { createHash } from 'node:crypto';
import { htmlToText } from '../../common/text';

const MAX_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 3;
const UA = 'GST-AI-Crawler/1.0';

export interface CrawlOptions {
  mode: 'page' | 'site';
  maxPages: number;
  /** Chỉ theo link có đường dẫn bắt đầu bằng tiền tố này (mặc định: thư mục của URL gốc khi crawl site). */
  pathPrefix?: string;
}

export interface CrawledPage {
  url: string;
  title: string;
  html: string;
  language: string;
}

/** Chặn địa chỉ nội bộ để tính năng crawl không bị dùng quét mạng trong (SSRF). */
function isPrivateIp(ip: string): boolean {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    if (v === '::1' || v === '::' || v.startsWith('fe80') || v.startsWith('fc') || v.startsWith('fd')) return true;
    const m = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v);
    return m ? isPrivateIp(m[1]) : false;
  }
  const [a, b] = ip.split('.').map(Number);
  return (
    a === 10 || a === 127 || a === 0 || a >= 224 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

export async function assertPublicUrl(raw: string): Promise<URL> {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new BadRequestException(`URL không hợp lệ: ${raw}`);
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new BadRequestException('Chỉ hỗ trợ http và https');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
  if (!addrs.length) throw new BadRequestException(`Không phân giải được tên miền ${u.hostname}`);
  if (addrs.some((a) => isPrivateIp(a.address))) throw new BadRequestException('Không được crawl địa chỉ mạng nội bộ');
  return u;
}

async function fetchText(url: string, accept: string): Promise<{ url: string; body: string; type: string } | null> {
  let cur = url;
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    const u = await assertPublicUrl(cur);
    const res = await fetch(u, { redirect: 'manual', headers: { 'user-agent': UA, accept }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      cur = new URL(res.headers.get('location')!, u).toString();
      continue;
    }
    if (!res.ok) return null;
    const len = Number(res.headers.get('content-length') ?? 0);
    if (len > MAX_BYTES) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_BYTES) return null;
    return { url: u.toString(), body: buf.toString('utf8'), type: res.headers.get('content-type') ?? '' };
  }
  return null;
}

/** Đọc robots.txt đơn giản: các Disallow dưới "User-agent: *". */
async function disallowed(origin: string): Promise<string[]> {
  try {
    const r = await fetchText(`${origin}/robots.txt`, 'text/plain');
    if (!r) return [];
    const out: string[] = [];
    let applies = false;
    for (const line of r.body.split(/\r?\n/)) {
      const [k, ...rest] = line.split('#')[0].split(':');
      const v = rest.join(':').trim();
      if (/^user-agent$/i.test(k.trim())) applies = v === '*';
      else if (applies && /^disallow$/i.test(k.trim()) && v) out.push(v);
    }
    return out;
  } catch {
    return [];
  }
}

const entity = (s: string) =>
  htmlToText(s).replace(/\s+/g, ' ').trim();

/** Phương án dự phòng khi Readability không nhận ra bài viết (trang danh mục, trang sản phẩm…). */
function extractByRegex(html: string, pageUrl: string): CrawledPage & { links: string[] } {
  const title =
    entity(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']*)["']/i.exec(html)?.[1] ?? '') ||
    entity(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '') ||
    entity(/<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1] ?? '') ||
    pageUrl;
  const lang = /<html[^>]+lang=["']([a-z]{2})/i.exec(html)?.[1]?.toLowerCase() ?? 'vi';

  const links: string[] = [];
  for (const m of html.matchAll(/<a\s[^>]*href=["']([^"'#]+)(?:#[^"']*)?["']/gi)) {
    try {
      const u = new URL(m[1].replace(/&amp;/g, '&'), pageUrl);
      if (u.protocol === 'http:' || u.protocol === 'https:') {
        u.hash = '';
        links.push(u.toString());
      }
    } catch {
      /* bỏ link hỏng */
    }
  }

  let body = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|noscript|svg|iframe|form|template)[\s\S]*?<\/\1>/gi, '');
  const main =
    /<main[\s>][\s\S]*?<\/main>/i.exec(body)?.[0] ?? /<article[\s>][\s\S]*?<\/article>/i.exec(body)?.[0] ?? /<body[\s>][\s\S]*<\/body>/i.exec(body)?.[0] ?? body;
  body = main.replace(/<(nav|header|footer|aside)[\s\S]*?<\/\1>/gi, '');
  // Giữ các thẻ cấu trúc (chia đoạn theo h1-h3), bỏ thuộc tính và thẻ khác.
  body = body
    .replace(/<(\/?)(h[1-6]|p|ul|ol|li|table|thead|tbody|tr|th|td|br|blockquote|strong|em|b|i)(?:\s[^>]*)?>/gi, '<$1$2>')
    .replace(/<(?!\/?(?:h[1-6]|p|ul|ol|li|table|thead|tbody|tr|th|td|br|blockquote|strong|em|b|i)>)[^>]+>/gi, ' ')
    .replace(/[ \t]{2,}/g, ' ');
  return { url: pageUrl, title: title.slice(0, 500), html: body, language: lang, links };
}

/** Mã bài ổn định theo URL để crawl lại thì cập nhật bài cũ, không tạo bản trùng. */
export const crawlId = (url: string) => 'web-' + createHash('sha256').update(url).digest('hex').slice(0, 32);

export async function crawl(startUrl: string, opt: CrawlOptions, onPage: (p: CrawledPage) => Promise<void>) {
  const start = await assertPublicUrl(startUrl);
  // URL danh mục không có dấu `/` cuối vẫn được coi là thư mục/nhánh crawl.
  // Ví dụ `/index.php/tin-t-c` chỉ nhận `/index.php/tin-t-c/...`, không nhận `/index.php/gi-i-thi-u`.
  const prefix = opt.pathPrefix ?? (start.pathname.endsWith('/') ? start.pathname : `${start.pathname}/`);
  const rules = await disallowed(start.origin);
  const seen = new Set<string>([start.toString()]);
  const queue = [start.toString()];
  const skipped: { url: string; reason: string }[] = [];
  let done = 0;
  const deadline = Date.now() + 120_000;

  while (queue.length && done < opt.maxPages && Date.now() < deadline) {
    const url = queue.shift()!;
    const path = new URL(url).pathname;
    if (rules.some((r) => path.startsWith(r))) {
      skipped.push({ url, reason: 'robots.txt không cho phép' });
      continue;
    }
    try {
      const r = await fetchText(url, 'text/html,application/xhtml+xml');
      if (!r || !/html|xml/i.test(r.type)) {
        skipped.push({ url, reason: 'Không tải được hoặc không phải trang HTML' });
        continue;
      }
      const page = extractPage(r.body, r.url);
      if (!htmlToText(page.html).trim()) {
        skipped.push({ url, reason: 'Trang không có chữ' });
        continue;
      }
      await onPage(page);
      done++;
      if (opt.mode === 'site') {
        for (const l of page.links) {
          const u = new URL(l);
          if (u.origin !== start.origin || !u.pathname.startsWith(prefix) || seen.has(l)) continue;
          if (/\.(jpe?g|png|gif|webp|svg|pdf|zip|docx?|xlsx?|mp4|mp3|css|js)$/i.test(u.pathname)) continue;
          seen.add(l);
          queue.push(l);
        }
        await new Promise((res) => setTimeout(res, 300)); // lịch sự với website nguồn
      }
    } catch (e) {
      skipped.push({ url, reason: (e as Error).message });
    }
  }
  return { skipped };
}

const KEEP = 'h[1-6]|p|ul|ol|li|table|thead|tbody|tr|th|td|br|blockquote|strong|em|b|i';

/**
 * Lấy nội dung chính của trang bằng Readability (thuật toán chế độ đọc của Firefox): bỏ menu, quảng cáo, chân trang.
 * Giữ thẻ cấu trúc (h1-h3 dùng để chia đoạn, bảng, danh sách), bỏ mọi thuộc tính. Không nhận ra bài viết thì dùng phương án regex.
 */
export function extractPage(html: string, pageUrl: string): CrawledPage & { links: string[] } {
  const fallback = extractByRegex(html, pageUrl);
  try {
    const { document } = parseHTML(html);
    const article = new Readability(document as unknown as Document, { keepClasses: false }).parse();
    if (!article?.content) return { ...fallback, html: promoteHeadings(fallback.html) };
    const clean = article.content
      .replace(/<(\/?)(h[1-6]|p|ul|ol|li|table|thead|tbody|tr|th|td|br|blockquote|strong|em|b|i)(?:\s[^>]*)?>/gi, '<$1$2>')
      .replace(new RegExp(`<(?!/?(?:${KEEP})>)[^>]+>`, 'gi'), ' ')
      .replace(/[ \t]{2,}/g, ' ');
    // Readability cắt quá tay thì chữ ít hơn nhiều so với bản dự phòng: giữ bản dự phòng.
    if (htmlToText(clean).length < Math.min(200, htmlToText(fallback.html).length * 0.3)) return fallback;
    return { ...fallback, title: (article.title || fallback.title).slice(0, 500), html: promoteHeadings(clean) };
  } catch {
    return fallback;
  }
}

/**
 * Nhiều trang (nhất là cổng thông tin nhà nước) đánh mục bằng chữ thường: "1. Giải pháp", "II. Kết luận" hoặc cả dòng in đậm,
 * không dùng thẻ h2/h3. Đổi các dòng ngắn đó thành tiêu đề để bộ chia đoạn tách đúng theo mục.
 * Chỉ nhận dòng ngắn không kết thúc bằng dấu câu, tránh biến câu văn trong danh sách đánh số thành tiêu đề.
 */
export function promoteHeadings(html: string): string {
  return html.replace(/<p>([\s\S]*?)<\/p>/gi, (whole, inner: string) => {
    const text = htmlToText(inner).replace(/\s+/g, ' ').trim();
    if (!text || text.length > 120 || /[.:;,!?…]$/.test(text)) return whole;
    if (/^\d{1,2}\.\d{1,2}(\.\d{1,2})?\s*[.)]?\s*\S/.test(text)) return `<h3>${text}</h3>`; // 1.1 Mục con
    if (/^(\d{1,2}|[IVX]{1,4})\s*[.)]\s*\S/.test(text)) return `<h2>${text}</h2>`; // 1. / II.
    const bold = /^\s*<(strong|b)>[\s\S]*<\/\1>\s*$/i.test(inner) && text.length >= 4;
    return bold ? `<h3>${text}</h3>` : whole;
  });
}
