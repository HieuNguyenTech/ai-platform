import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chunkHtml } from './chunker';
import { normalizeItem } from './normalize';

const lexical = (...children: unknown[]) => ({ root: { type: 'root', children } });
const para = (text: string) => ({ type: 'paragraph', children: [{ type: 'text', text }] });

const payloadProduct = {
  createdAt: '2026-05-26T06:31:49.688Z',
  updatedAt: '2026-09-10T06:41:41.984Z',
  sortOrder: 2,
  generateSlug: false,
  _status: 'published',
  description: lexical(para('Giống lúa lai F1 GS55 do công ty Hoa Phong Trung Quốc nghiên cứu. ' + 'Hạt gạo dài trên 6,28 mm, amylose khoảng 26,9%. '.repeat(14))),
  gallery: [
    { image: { alt: 'Lúa lai F1 GS55', url: 'https://x.vn/a.png', filename: 'a.png', mimeType: 'image/png', width: 1700, id: '6aa25107d079e419c0bf6a0e' }, caption: 'Giống lúa lai F1 GS55', id: '6a153e638ed9590833a1194b' },
  ],
  slug: 'lua-lai-f1-gs55',
  specifications: [
    { label: 'Thời gian sinh trưởng ', value: '90 - 127 ngày', id: '6a16771bc16480310adc496f' },
    { label: 'Năng suất dự kiến', value: 'Thâm canh cao có thể đạt > 14 tấn/ha ', id: '6a167a52c16480310adc4973' },
  ],
  summary: 'Vua lúa nguyên liệu',
  technologyLines: [{ line: 'Chịu mặn 3–5‰', id: '6a167727c16480310adc4971' }, { line: 'Nguyên liệu bún, bánh & TACN', id: '6a167736c16480310adc4972' }],
  title: 'Lúa lai F1 GS55',
  adaptationRegions: ['Miền Bắc', 'Tây Nguyên', 'ĐBSCL'],
  id: '6a153e553dd23058b4b6b5b7',
  inventory: 0,
  lowStockThreshold: 5,
};

test('bản ghi Payload nguyên gốc: đủ thông tin, gọn trong một đoạn', () => {
  const it = normalizeItem(payloadProduct);
  assert.equal(it.id, '6a153e553dd23058b4b6b5b7');
  assert.equal(it.title, 'Lúa lai F1 GS55');
  assert.equal(it.version, Date.parse('2026-09-10T06:41:41.984Z'));
  assert.equal(it.visibility, 'public');
  const chunks = chunkHtml(it.content);
  if (process.env.SHOW) console.log(chunks);
  assert.equal(chunks.length, 1);
  for (const s of ['Vua lúa nguyên liệu', 'Thời gian sinh trưởng: 90 - 127 ngày', '> 14 tấn/ha', 'Chịu mặn 3–5‰', 'bún, bánh & TACN',
    'Vùng thích nghi: Miền Bắc, Tây Nguyên, ĐBSCL', 'amylose khoảng 26,9%']) {
    assert.ok(chunks[0].content.includes(s), s);
  }
  assert.doesNotMatch(chunks[0].content, /6a1|6aa|1700|a\.png|inventory|Low Stock|lua-lai|2026/i);
});

test('tên field lạ, snake_case, object lồng nhau, HTML', () => {
  const it = normalizeItem({
    _id: { $oid: '6a153e553dd23058b4b6b5b7' },
    ten_san_pham: 'Phân bón A',
    updated_at: '2026-09-10 06:41:41Z',
    thanh_phan: { dam: '16%', lan: '8%' },
    huong_dan: '<h3>Liều lượng</h3><p>Bón 20kg/ha</p>',
    gia_ban: 120000,
    hang: { id: 5, name: 'GST' },
    gia_nhap: 70000,
    supplier_email: 'a@b.vn',
    ghi_chu_dai: 'Bảo quản nơi khô ráo. '.repeat(20),
    specs_json: '[{"name":"Độ ẩm","value":"5%"}]',
  });
  assert.equal(it.id, '6a153e553dd23058b4b6b5b7');
  assert.equal(it.title, 'Phân bón A');
  const text = chunkHtml(it.content).map((c) => c.content).join('\n');
  if (process.env.SHOW) console.log(text);
  for (const s of ['16%', '8%', 'Bón 20kg/ha', '120000', 'GST', 'Bảo quản nơi khô ráo', 'Độ ẩm: 5%']) assert.ok(text.includes(s), s);
  assert.doesNotMatch(text, /70000|a@b\.vn/);
});

test('song ngữ lấy đúng ngôn ngữ; bọc trong data', () => {
  const it = normalizeItem({ id: 7, language: 'en', data: { name: { vi: 'Lúa', en: 'Rice' }, note: { vi: 'Tốt', en: 'Good' } } });
  assert.equal(it.id, '7');
  assert.equal(it.title, 'Rice');
  assert.match(it.content, /Good/);
  assert.doesNotMatch(it.content, /Tốt/);
});

test('bản nháp hoặc đã ẩn không cho chatbot đọc', () => {
  assert.equal(normalizeItem({ ...payloadProduct, _status: 'draft' }).visibility, 'private');
  assert.equal(normalizeItem({ id: 1, name: 'A', isActive: false, note: 'x' }).visibility, 'private');
});

test('item chuẩn giữ nguyên; item chuẩn có field lạ thì field lạ được thêm', () => {
  const std = { id: '1', title: 'A', content: '<p>B</p>', version: 5, metadata: { tags: ['x'] } };
  assert.equal(normalizeItem(std), std);
  const it = normalizeItem({ ...std, mua_vu: 'Vụ Xuân' });
  assert.match(it.content, /Vụ Xuân/);
  assert.match(it.content, /<p>B<\/p>/);
  assert.deepEqual(it.metadata.tags, ['x']);
});

test('không có thông tin thì content null', () => {
  assert.equal(normalizeItem({ id: 1, name: 'A', createdAt: '2026-01-01' }).content, null);
  assert.equal(normalizeItem(null), null);
});
