import { esc, textToHtml } from '../../common/text';

/**
 * Nguồn được đẩy nguyên bản ghi của mình (tên field tùy ý). File này tự tìm id/tiêu đề/version
 * và quét mọi field còn lại thành HTML có tiêu đề mục để chia đoạn và tạo embedding.
 * Item đúng mẫu chuẩn (title + content, không có field lạ) được giữ nguyên.
 */

type Obj = Record<string, unknown>;

const STANDARD = new Set([
  'id', 'language', 'title', 'content', 'summary', 'author', 'category', 'visibility', 'metadata', 'publishedAt', 'updatedAt', 'version',
]);

const ID_KEYS = ['id', '_id', 'uuid', 'externalId', 'sku', 'code', 'slug'];
const TITLE_KEYS = ['title', 'name', 'productName', 'headline', 'subject', 'tieuDe', 'ten', 'tenSanPham'];
const SUMMARY_KEYS = ['summary', 'excerpt', 'shortDescription', 'moTaNgan', 'tomTat'];
const CATEGORY_KEYS = ['category', 'categoryName', 'danhMuc'];
const LANGUAGE_KEYS = ['language', 'lang', 'locale'];
const UPDATED_KEYS = ['updatedAt', 'modifiedAt', 'lastModified', 'dateModified'];
const PUBLISHED_KEYS = ['publishedAt', 'publishedOn', 'publishDate'];
const URL_KEYS = ['url', 'link', 'permalink', 'canonicalUrl'];

/** Field kỹ thuật, không có ích cho người hỏi. So theo tên đã bỏ hoa/thường và dấu gạch. */
const NOISE = new Set(
  ['uuid', 'externalId', 'slug', 'generateSlug', 'createdAt', 'createdBy', 'updatedBy', 'deletedAt', 'deletedBy', 'sortOrder', 'displayOrder',
    'orderIndex', 'visibility', 'version', 'isActive', 'isPublished', 'isDeleted', 'blockType', 'blockName',
    // đổi liên tục: gây tạo lại embedding và bot dễ trả lời số cũ
    'inventory', 'stock', 'stockQuantity', 'lowStockThreshold', 'viewCount', 'views',
    ...LANGUAGE_KEYS, ...UPDATED_KEYS, ...PUBLISHED_KEYS].map(norm),
);

/** Không bao giờ đưa vào kho vì chatbot công khai có thể đọc ra. */
const SENSITIVE_WORDS = new Set(['password', 'passwd', 'secret', 'token', 'otp', 'credential', 'credentials', 'email', 'phone', 'internal', 'private']);
const SENSITIVE_KEYS = new Set(
  ['salt', 'hash', 'apiKey', 'accessKey', 'costPrice', 'importPrice', 'purchasePrice', 'giaNhap', 'giaVon', 'matKhau', 'soDienThoai'].map(norm),
);

const LABELS: Record<string, string> = Object.fromEntries(
  Object.entries({
    description: 'Giới thiệu', content: 'Nội dung', body: 'Nội dung', specifications: 'Thông số kỹ thuật', specs: 'Thông số kỹ thuật',
    attributes: 'Thuộc tính', features: 'Đặc điểm', benefits: 'Lợi ích', technologyLines: 'Công nghệ', adaptationRegions: 'Vùng thích nghi',
    regions: 'Khu vực', cropTypes: 'Cây trồng phù hợp', category: 'Danh mục', categories: 'Danh mục', tags: 'Thẻ', brand: 'Thương hiệu',
    price: 'Giá', salePrice: 'Giá khuyến mãi', unit: 'Đơn vị', gtin: 'GTIN', sku: 'Mã sản phẩm', code: 'Mã', author: 'Tác giả',
    address: 'Địa chỉ', origin: 'Xuất xứ', weight: 'Khối lượng', usage: 'Cách dùng', instructions: 'Hướng dẫn', faq: 'Câu hỏi thường gặp',
    faqs: 'Câu hỏi thường gặp', gallery: 'Hình ảnh', certificationDocuments: 'Giấy chứng nhận', rating: 'Đánh giá', reviewCount: 'Số lượt đánh giá',
    name: 'Tên', title: 'Tiêu đề', caption: 'Chú thích', line: 'Nội dung',
  }).map(([k, v]) => [norm(k), v]),
);

const PAIR_LABEL = new Set(['label', 'name', 'key', 'title', 'question', 'ten'].map(norm));
const PAIR_VALUE = new Set(['value', 'content', 'text', 'answer', 'description', 'giaTri'].map(norm));
const HIDDEN_STATUS = new Set(['draft', 'hidden', 'private', 'archived', 'inactive', 'unpublished', 'deleted', 'trash']);
const LANGS = new Set(['vi', 'en', 'zh', 'ja', 'ko', 'fr', 'de', 'es', 'th', 'lo', 'km', 'ru', 'id']);
const MAX_DEPTH = 8;
/** Chuỗi dài hơn mức này có mục riêng thay vì một dòng "Nhãn: giá trị". */
const INLINE_CHARS = 200;

const isStr = (v: unknown): v is string => typeof v === 'string';
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);

function norm(key: string) {
  return key.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

function words(key: string) {
  return key.replace(/(\p{Ll}|\p{N})(\p{Lu})/gu, '$1 $2').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

function labelOf(key: string) {
  const known = LABELS[norm(key)];
  if (known) return known;
  const s = words(key).join(' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function skipKey(key: string) {
  if (key.startsWith('_') || key.startsWith('$')) return true;
  const n = norm(key);
  const w = words(key).map((x) => x.toLowerCase());
  const last = w[w.length - 1];
  return NOISE.has(n) || SENSITIVE_KEYS.has(n) || last === 'id' || last === 'ids' || w.some((x) => SENSITIVE_WORDS.has(x));
}

/** Lấy field đầu tiên có giá trị theo danh sách tên, không phân biệt camelCase/snake_case. */
function pick(o: Obj, keys: string[]): { key: string; value: unknown } | null {
  for (const want of keys) {
    for (const key of Object.keys(o)) {
      if (norm(key) === norm(want) && key.startsWith('_') === want.startsWith('_') && o[key] != null && o[key] !== '') return { key, value: o[key] };
    }
  }
  return null;
}

/** {vi: ..., en: ...} -> giá trị theo ngôn ngữ của item. */
function localized(v: unknown, lang: string): unknown {
  if (!isObj(v)) return v;
  const keys = Object.keys(v);
  // Cần có vi/en để không nhầm {id: ...} (relationship) với bản dịch tiếng Indonesia.
  if (!keys.length || !keys.every((k) => LANGS.has(k)) || !('vi' in v || 'en' in v)) return v;
  return [lang, 'vi', 'en', ...keys].map((k) => v[k]).find((x) => x != null && x !== '') ?? null;
}

/** Chữ ngắn gọn của một giá trị: chuỗi/số, hoặc tên của object quan hệ đã populate. */
function shortText(v: unknown, lang: string): string | null {
  const x = localized(v, lang);
  if (isStr(x)) return x.replace(/<[^>]+>/g, '').trim() || null;
  if (typeof x === 'number') return String(x);
  if (isObj(x)) {
    const t = pick(x, TITLE_KEYS);
    return t && !isObj(t.value) ? shortText(t.value, lang) : t ? shortText(localized(t.value, lang), lang) : null;
  }
  return null;
}

const isOpaque = (s: string) =>
  /^[0-9a-f]{24}$/i.test(s) || /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(s) || /^data:[^,]*;base64,/i.test(s);
const isImageUrl = (s: string) => /^(https?:\/\/|\/)\S+\.(png|jpe?g|webp|gif|svg|avif)(\?\S*)?$/i.test(s);
const isHtml = (s: string) => /<\/?(p|div|h[1-6]|ul|ol|li|table|tr|td|br|span|strong|b|em|i|a|section|article|blockquote)\b[^>]*>/i.test(s);

// ---------- Rich text dạng JSON ----------

function isRichText(v: Obj) {
  return (isObj(v.root) && Array.isArray(v.root.children)) || (v.type === 'doc' && Array.isArray(v.content)) || isEditorJs(v);
}

const isEditorJs = (v: Obj) => Array.isArray(v.blocks) && v.blocks.some((b) => isObj(b) && isStr(b.type) && isObj(b.data));

function richToHtml(v: Obj, lang: string): string {
  if (isObj(v.root)) return nodeToHtml(v.root, lang, 0);
  if (v.type === 'doc') return nodeToHtml(v, lang, 0);
  return (v.blocks as unknown[])
    .filter(isObj)
    .map((b) => {
      const d = isObj(b.data) ? b.data : {};
      if (b.type === 'header' && isStr(d.text)) return `<h${Math.min(Number(d.level) || 2, 6)}>${d.text}</h${Math.min(Number(d.level) || 2, 6)}>`;
      if (isStr(d.text)) return `<p>${d.text}</p>`;
      return Object.keys(d).length ? toBlock(d, lang, 1) : '';
    })
    .join('');
}

/** Lexical (Payload), ProseMirror/Tiptap: cây node dùng `children` hoặc `content`. */
function nodeToHtml(n: unknown, lang: string, depth: number): string {
  if (!isObj(n) || depth > 50) return '';
  if (isStr(n.text)) return esc(n.text);
  const type = String(n.type ?? '').toLowerCase();
  if (type === 'linebreak' || type === 'hardbreak') return '<br>';
  const kids = Array.isArray(n.children) ? n.children : Array.isArray(n.content) ? n.content : null;
  // Block tùy biến của CMS: dữ liệu nằm trong `fields`/`attrs` thay vì node con.
  if (!kids) return isObj(n.fields) ? toBlock(n.fields, lang, 1) : '';
  const inner = kids.map((k) => nodeToHtml(k, lang, depth + 1)).join('');
  if (type === 'heading') {
    const level = isStr(n.tag) ? Number(n.tag.slice(1)) : Number(isObj(n.attrs) ? n.attrs.level : 2);
    const h = Math.min(Math.max(level || 2, 1), 6);
    return `<h${h}>${inner}</h${h}>`;
  }
  if (type === 'listitem') return `<li>${inner}</li>`;
  if (/^(bullet|ordered)?list$/.test(type)) return `<ul>${inner}</ul>`;
  if (type === 'tablerow') return `<tr>${inner}</tr>`;
  if (/^table(cell|header)$/.test(type)) return `${inner.replace(/<\/?p>/g, ' ')} | `;
  if (type === 'paragraph' || type === 'quote') return `<p>${inner}</p>`;
  return inner;
}

// ---------- Quét field ----------

/** Ảnh/file của CMS: chỉ giữ chú thích, và link nếu là tài liệu. */
function mediaText(v: Obj): string | null {
  const mime = v.mimeType ?? v.mimetype ?? v.mime_type;
  if (!isStr(mime)) return null;
  const alt = isStr(v.alt) ? v.alt.trim() : '';
  if (mime.startsWith('image/')) return alt;
  return [alt || (isStr(v.filename) ? v.filename : ''), isStr(v.url) ? v.url : ''].filter(Boolean).join(' - ');
}

/** Giá trị -> một dòng chữ thuần. Chuỗi rỗng nghĩa là không có thông tin. */
function toLine(value: unknown, lang: string, depth = 0): string {
  const v = parseJson(localized(value, lang));
  if (v == null || depth > MAX_DEPTH) return '';
  if (typeof v === 'boolean') return v ? 'Có' : 'Không';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
  if (isStr(v)) {
    const s = isHtml(v) ? stripTags(v) : v.trim();
    return isOpaque(s) || isImageUrl(s) ? '' : s;
  }
  if (Array.isArray(v)) return [...new Set(v.map((x) => toLine(x, lang, depth + 1)).filter(Boolean))].join(', ');
  if (!isObj(v)) return '';
  const media = mediaText(v);
  if (media !== null) return media;
  if (isRichText(v)) return stripTags(richToHtml(v, lang));
  const parts = Object.entries(v)
    .filter(([k]) => !skipKey(k))
    .map(([k, x]) => [k, toLine(x, lang, depth + 1)] as const)
    .filter(([, t]) => t);
  if (parts.length === 1) return parts[0][1];
  if (parts.length === 2) {
    const label = parts.find(([k]) => PAIR_LABEL.has(norm(k)));
    const val = parts.find((p) => p !== label && PAIR_VALUE.has(norm(p[0])));
    if (label && val) return `${label[1]}: ${val[1]}`;
  }
  return [...new Set(parts.map(([k, t]) => `${labelOf(k)}: ${t}`))].join('; ');
}

const unesc = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
const stripTags = (html: string) => unesc(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

/** Nhiều hệ thống lưu JSON dưới dạng chuỗi. */
function parseJson(v: unknown): unknown {
  if (!isStr(v) || !/^\s*[[{]/.test(v)) return v;
  try {
    return JSON.parse(v);
  } catch {
    return v;
  }
}

/** Quét mọi field của object: field ngắn thành dòng "Nhãn: giá trị" ở đầu, field dài/lồng nhau thành mục riêng. */
function toBlock(o: Obj, lang: string, depth: number): string {
  const lines: string[] = [];
  const sections: string[] = [];
  for (const [key, raw] of Object.entries(o)) {
    if (skipKey(key)) continue;
    const label = esc(labelOf(key));
    const v = parseJson(localized(raw, lang));
    let body = '';
    if (isStr(v) && isHtml(v)) body = v;
    else if (isStr(v) && v.trim().length > INLINE_CHARS) body = isOpaque(v.trim()) ? '' : textToHtml(v);
    else if (isObj(v) && mediaText(v) === null && isRichText(v)) body = richToHtml(v, lang);
    else if (Array.isArray(v) && v.some((x) => isObj(x) || (isStr(x) && x.length > INLINE_CHARS))) {
      const items = [...new Set(v.map((x) => toLine(x, lang)).filter(Boolean))];
      body = items.length ? `<ul>${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '';
    } else if (isObj(v) && mediaText(v) === null && depth < MAX_DEPTH) {
      const inner = toBlock(v, lang, depth + 1);
      // Object quan hệ chỉ có một thông tin (vd. {id, name}) thì gọn thành một dòng.
      const line = toLine(v, lang);
      if (inner && line.length > INLINE_CHARS) body = inner;
      else if (line) lines.push(`<p>${label}: ${esc(line)}</p>`);
    } else {
      const line = toLine(v, lang);
      if (line) lines.push(`<p>${label}: ${esc(line)}</p>`);
    }
    if (stripTags(body)) sections.push(`<h2>${label}</h2>${body}`);
  }
  return lines.join('') + sections.join('');
}

// ---------- Item ----------

function toTime(v: unknown): number | null {
  const x = isObj(v) && '$date' in v ? v.$date : v;
  if (!isStr(x) && typeof x !== 'number') return null;
  const t = typeof x === 'number' ? (x < 1e11 ? x * 1000 : x) : Date.parse(x);
  return Number.isFinite(t) && Math.abs(t) < 8.64e15 ? t : null;
}

const toIso = (t: number | null) => (t === null ? null : new Date(t).toISOString());

/** Bản nháp/đã ẩn vẫn lưu nhưng không cho chatbot đọc (chatbot chỉ đọc visibility=public). */
function isHidden(o: Obj) {
  const status = [o._status, o.status].filter(isStr).some((s) => HIDDEN_STATUS.has(s.trim().toLowerCase()));
  const flag = (names: string[], bad: boolean) => names.some((n) => pick(o, [n])?.value === bad);
  return status || flag(['isActive', 'active', 'isPublished', 'published'], false) || flag(['isDeleted', 'deleted'], true) || !!pick(o, ['deletedAt']);
}

export function normalizeItem(input: any): any {
  if (!isObj(input)) return input;
  const standard = isStr(input.title) && isStr(input.content) && input.version !== undefined && Object.keys(input).every((k) => STANDARD.has(k));
  if (standard) return input;

  // Cho phép bọc bản ghi trong `data`: {id, data: {...}}
  const { data, ...outer } = input;
  const o: Obj = isObj(data) ? { ...data, ...outer } : input;

  const langRaw = pick(o, LANGUAGE_KEYS)?.value;
  const language = isStr(langRaw) && /^[a-z]{2}([-_][a-z]{2,4})?$/i.test(langRaw.trim()) ? langRaw.trim().toLowerCase() : 'vi';

  const idRaw = pick(o, ID_KEYS)?.value;
  const id = isObj(idRaw) && isStr(idRaw.$oid) ? idRaw.$oid : isStr(idRaw) || typeof idRaw === 'number' ? String(idRaw) : '';

  let titleKey = pick(o, TITLE_KEYS)?.key;
  // Tên field lạ: lấy field có tên kết thúc bằng title/name (vd. seedName).
  titleKey ??= Object.keys(o).find((k) => !skipKey(k) && /(title|name)$/i.test(k) && shortText(o[k], language));
  const title = (titleKey && shortText(o[titleKey], language)) || shortText(pick(o, ['slug'])?.value, language) || '';

  const summaryHit = pick(o, SUMMARY_KEYS);
  const summary = summaryHit ? toLine(summaryHit.value, language) || null : null;
  const metadata: Obj = isObj(o.metadata) ? { ...o.metadata } : {};
  const tagsRaw = o.tags ?? metadata.tags;
  if (Array.isArray(tagsRaw)) metadata.tags = tagsRaw.map((t) => shortText(t, language)).filter((t): t is string => !!t && !isOpaque(t));
  const urlHit = pick(o, URL_KEYS);
  const url = urlHit && isStr(urlHit.value) && /^https?:\/\//i.test(urlHit.value) ? urlHit.value : null;
  if (url) metadata.url ??= url;

  const rest: Obj = { ...o };
  if (titleKey) delete rest[titleKey];
  if (summaryHit) delete rest[summaryHit.key];
  if (url && urlHit) delete rest[urlHit.key];
  // Trạng thái xuất bản không phải thông tin cho người hỏi; trạng thái kinh doanh (vd. "Còn hàng") thì giữ.
  if (isStr(rest.status) && (HIDDEN_STATUS.has(rest.status.toLowerCase()) || /^(published|active|public)$/i.test(rest.status))) delete rest.status;
  if (isObj(rest.metadata)) {
    const { tags: _t, url: _u, ...meta } = rest.metadata;
    rest.metadata = meta;
  }

  const content = (summary ? textToHtml(summary) : '') + toBlock(rest, language, 0);
  const updated = toTime(pick(o, UPDATED_KEYS)?.value);
  const explicit = Number(o.version);
  // Lấy số lớn hơn: nhiều bản ghi có field `version` riêng (vd. 1) không tăng theo lần sửa.
  const versions = [o.version != null && o.version !== '' && Number.isFinite(explicit) ? explicit : null, updated].filter((x): x is number => x !== null);

  return {
    id,
    language,
    title: title.slice(0, 500),
    content: stripTags(content) ? content : null,
    summary,
    author: shortText(o.author, language),
    category: shortText(pick(o, CATEGORY_KEYS)?.value, language)?.slice(0, 255) ?? null,
    visibility: isHidden(o) ? 'private' : isStr(o.visibility) && o.visibility ? o.visibility : 'public',
    metadata,
    publishedAt: toIso(toTime(pick(o, PUBLISHED_KEYS)?.value)),
    updatedAt: toIso(updated),
    version: versions.length ? Math.trunc(Math.max(...versions)) : Date.now(),
  };
}
