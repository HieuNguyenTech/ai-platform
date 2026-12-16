import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseBlocks, renderBlocks } from '../../common/html-blocks';
import { textToHtml } from '../../common/text';
import { toIngestItem } from '../admin/manual-import';
import { chunkHtml, FAQ_WHOLE_CHARS } from './chunker';

const product =
  '<p>Siêu chống chịu - Siêu năng suất</p><h2>Thông số kỹ thuật</h2><ul><li>Thời gian sinh trưởng: 105 - 135 ngày</li><li>Năng suất dự kiến: 7,5 - 8,5 tấn/ha</li></ul>' +
  '<h2>Công nghệ</h2><ul><li>Gạo chất lượng cao</li></ul><p>Vùng thích nghi: ĐBSCL, Tây Nguyên</p><h2>Giới thiệu</h2>';
const kinds = (html: string) => parseBlocks(html).map((b) => `${b.kind}:${b.text}`);
const long = (n: number, s = 'Thăm đồng thường xuyên. ') => s.repeat(n).trim();

test('sản phẩm ngắn giữ một đoạn đủ mọi mục', () => {
  const out = chunkHtml(product + `<p>${'Giống lúa lai tốt. '.repeat(35)}</p>`);
  assert.equal(out.length, 1);
  for (const s of ['Siêu chống chịu', '## Thông số kỹ thuật', '105 - 135 ngày', 'Tây Nguyên', '## Giới thiệu', 'Giống lúa lai']) {
    assert.ok(out[0].content.includes(s), s);
  }
});

test('bài dài: mục ngắn được gộp, đoạn không vượt giới hạn', () => {
  const out = chunkHtml(product + `<p>${'Giống lúa lai tốt. '.repeat(200)}</p>`);
  assert.ok(out.length > 2);
  assert.ok(out[0].content.includes('105 - 135 ngày') && out[0].content.includes('Tây Nguyên'));
  assert.equal(out[1].heading, 'Giới thiệu');
  assert.ok(out.every((c) => c.content.length <= 1500));
});

test('không có nội dung', () => {
  assert.deepEqual(chunkHtml('<h2>Trống</h2>'), []);
  assert.deepEqual(chunkHtml(''), []);
  assert.deepEqual(chunkHtml('<script>x</script><p>&nbsp;</p>'), []);
});

test('FAQ dài giữ nguyên một đoạn, quá giới hạn thì mọi đoạn mang theo câu hỏi', () => {
  const faq = (n: number) => `<p>Câu hỏi: phòng đạo ôn?</p><p>Trả lời: ${long(n)}</p><p>Lời khuyên cuối bài</p>`;
  const whole = chunkHtml(faq(125));
  assert.equal(whole.length, 1);
  assert.ok(whole[0].content.startsWith('Câu hỏi:') && whole[0].content.endsWith('Lời khuyên cuối bài'));
  const big = chunkHtml(faq(400));
  assert.ok(big.length > 1 && big.every((c) => c.heading === 'Câu hỏi: phòng đạo ôn?'));
  assert.equal(chunkHtml(`<h3>A</h3><p>${long(60)}</p><h3>B</h3><p>${long(60)}</p>`, FAQ_WHOLE_CHARS).length, 1);
});

test('tài liệu nhiều cặp hỏi-đáp: mỗi cặp một đoạn, nhiều kiểu viết', () => {
  for (const [q, a] of [['Câu hỏi 1:', 'Trả lời:'], ['Hỏi:', 'Đáp:'], ['Q1:', 'A1:'], ['Câu 1.', 'Trả lời:']]) {
    const pair = (t: string) => `<p>${q} ${t}?</p><p>${a} Nội dung ${t}.</p><ul><li>Ý phụ ${t}</li></ul>`;
    const out = chunkHtml(`<p>Lời mở đầu</p>${pair('một')}${pair('hai')}${pair('ba')}`);
    assert.equal(out.length, 4, q);
    assert.ok(out[2].content.includes('hai?') && out[2].content.includes('Ý phụ hai') && !out[2].content.includes('ba?'));
  }
  const heads = chunkHtml('<h2>Hỏi đáp</h2><h3>Câu hỏi 1: A?</h3><p>Trả lời: a</p><h3>Câu hỏi 2: B?</h3><p>Trả lời: b</p>');
  assert.deepEqual(heads.map((c) => c.heading), ['Hỏi đáp', 'Hỏi đáp']);
});

test('bảng: mỗi hàng mang theo tên cột', () => {
  const html = '<table><tr><th><p>Tiêu chí</p></th><th><p>Bạc lá</p></th><th><p>Khô vằn</p></th></tr><tr><td><p>Tác nhân</p></td><td><p>Vi khuẩn</p></td><td><p>Nấm</p></td></tr></table>';
  assert.deepEqual(kinds(html), ['row:Tiêu chí: Tác nhân | Bạc lá: Vi khuẩn | Khô vằn: Nấm']);
  // Word xuất bảng không có <th>
  assert.deepEqual(kinds(html.replace(/th>/g, 'td>')), ['row:Tiêu chí: Tác nhân | Bạc lá: Vi khuẩn | Khô vằn: Nấm']);
  // Bảng thông số 2 cột không có hàng tên cột
  assert.deepEqual(kinds('<table><tr><td>Năng suất</td><td>8 tấn/ha</td></tr><tr><td>Thời gian</td><td>105 ngày</td></tr></table>'), ['row:Năng suất: 8 tấn/ha', 'row:Thời gian: 105 ngày']);
});

test('bảng có ô gộp', () => {
  const html = '<table><tr><th>Vụ</th><th>Phân</th><th>Lượng</th></tr><tr><td rowspan="2">Xuân</td><td>Đạm</td><td>8 kg</td></tr><tr><td>Kali</td><td>6 kg</td></tr><tr><td colspan="3">Miền Nam</td></tr></table>';
  assert.deepEqual(kinds(html), ['row:Vụ: Xuân | Phân: Đạm | Lượng: 8 kg', 'row:Vụ: Xuân | Phân: Kali | Lượng: 6 kg', 'row:Miền Nam:']);
});

test('bảng dài: đoạn nào cũng có tên cột, không cắt giữa hàng', () => {
  const rows = Array.from({ length: 60 }, (_, i) => `<tr><td>Giống ${i}</td><td>${i} tấn/ha</td><td>Vùng số ${i}</td></tr>`).join('');
  const out = chunkHtml(`<h2>Năng suất</h2><table><tr><th>Tên</th><th>Năng suất</th><th>Vùng</th></tr>${rows}</table>`);
  assert.ok(out.length > 2);
  for (const c of out) {
    assert.equal(c.heading, 'Năng suất');
    for (const l of c.content.split('\n').filter(Boolean)) assert.match(l, /^Tên: Giống \d+ \| Năng suất: \d+ tấn\/ha \| Vùng: Vùng số \d+$/);
  }
});

test('bảng viết bằng chữ: Markdown và dán từ Excel', () => {
  assert.deepEqual(kinds(textToHtml('| Giống | Năng suất |\n|---|:---:|\n| GS55 | 8 tấn |')), ['row:Giống: GS55 | Năng suất: 8 tấn']);
  assert.deepEqual(kinds(textToHtml('Giống\tVụ\tNăng suất\nGS55\tXuân\t8 tấn')), ['row:Giống: GS55 | Vụ: Xuân | Năng suất: 8 tấn']);
});

test('bảng dàn trang đọc như nội dung thường', () => {
  assert.deepEqual(kinds('<table><tr><td><h2>Mục</h2><p>Chữ</p></td></tr></table>'), ['heading:Mục', 'para:Chữ']);
});

test('danh sách lồng nhau, danh sách số, dl', () => {
  assert.deepEqual(kinds('<ul><li>A<ul><li>A1</li></ul></li><li><p>B</p><p>b</p></li></ul>'), ['item:- A', 'item:  - A1', 'item:- B b']);
  assert.deepEqual(kinds('<ol start="3"><li>Cày</li><li>Bừa</li></ol><p>Xong.</p>'), ['item:3. Cày', 'item:4. Bừa', 'para:Xong.']);
  assert.deepEqual(kinds('<dl><dt>Mã</dt><dd>GS55</dd></dl>'), ['item:- Mã: GS55']);
});

test('tiêu đề viết bằng chữ thường', () => {
  const t = '1. Phòng bệnh\n- Sạ thưa\n2. Xử lý\n\nKhi có bệnh cần:\n- Giữ nước';
  assert.deepEqual(kinds(textToHtml(t)), ['heading:1. Phòng bệnh', 'item:- Sạ thưa', 'heading:2. Xử lý', 'para:Khi có bệnh cần:', 'item:- Giữ nước']);
  assert.equal(kinds('<p><strong>Lưu ý khi phun</strong></p><p>Đeo khẩu trang.</p>')[0], 'heading:Lưu ý khi phun');
  assert.equal(kinds('<p>II. Kết luận</p><p>Tốt.</p>')[0], 'heading:II. Kết luận');
  // Danh sách số liền nhau, số liệu đầu dòng: không phải tiêu đề
  assert.ok(kinds(textToHtml('Các bước:\n1. Cày ải\n2. Bừa kỹ\n3. San phẳng\nSau đó bón lót.')).every((k) => !k.startsWith('heading')));
  assert.ok(kinds(textToHtml('7 ngày sau sạ\nBón đợt một.')).every((k) => !k.startsWith('heading')));
});

test('h4 đi cùng nội dung và mang theo đường dẫn tiêu đề', () => {
  const sub = (n: number) => `<h4>${n}. Bước ${n}</h4><p>${long(35)}</p>`;
  const out = chunkHtml(`<h2>Tên bài</h2><p>Mở đầu.</p><h3>Tưới nước</h3>${sub(1)}${sub(2)}${sub(3)}<h3>Kết</h3><p>${long(20)}</p>`);
  const b3 = out.find((c) => c.content.includes('Bước 3') || c.heading?.includes('Bước 3'))!;
  assert.ok(b3.heading!.startsWith('Tưới nước') && b3.content.includes('Thăm đồng'));
  assert.ok(out.every((c) => !/##[^\n]*$/.test(c.content)));
});

test('Markdown: tiêu đề mọi cấp, chữ đậm, link', async () => {
  const { content } = await toIngestItem({ title: 'T', format: 'markdown', content: '# A\n\n#### B\n**Đậm** và [web](https://a.vn/x)\n\n**Ghi chú**\n- ý một' });
  assert.deepEqual(kinds(content), ['heading:A', 'heading:B', 'para:Đậm và web (https://a.vn/x)', 'heading:Ghi chú', 'item:- ý một']);
});

test('PDF: nối dòng bị ngắt, bỏ số trang', () => {
  assert.deepEqual(kinds(textToHtml('Bệnh đạo ôn do nấm gây\nra trên lá lúa.\nTrang 2/10\nCần thăm đồng.')), ['para:Bệnh đạo ôn do nấm gây ra trên lá lúa.', 'para:Cần thăm đồng.']);
});

test('chữ sạch: dấu tách rời, ký tự ẩn, thực thể HTML', () => {
  assert.deepEqual(kinds(`<p>${'Đạo ôn'.normalize('NFD')}\u200b&nbsp;lá &ndash; &frac12; s&agrave;o</p>`), ['para:Đạo ôn lá – ½ sào']);
  assert.deepEqual(kinds('<div>Chữ rời <b>đậm</b><p>Đoạn</p>cuối</div>'), ['para:Chữ rời đậm', 'para:Đoạn', 'para:cuối']);
});

test('không cắt giữa từ và không mất chữ nào', () => {
  const words = Array.from({ length: 3000 }, (_, i) => `từ${i}`);
  for (const html of [`<p>${words.join(' ')}</p>`, `<p>${words.join(' ').replace(/(từ\d*9) /g, '$1. ')}</p>`, `<ul>${words.map((w) => `<li>${w}</li>`).join('')}</ul>`]) {
    const out = chunkHtml(html);
    const seen = new Set(out.flatMap((c) => c.content.match(/từ\d+/g) ?? []));
    assert.equal(seen.size, words.length);
    assert.ok(out.every((c) => c.content.length <= 1500));
  }
  assert.ok(chunkHtml(`<p>${'x'.repeat(5000)}</p>`).every((c) => c.content.length <= 1500));
});

test('câu dẫn đi cùng danh sách của nó', () => {
  const items = Array.from({ length: 30 }, (_, i) => `<li>Việc số ${i} cần làm ngoài đồng ruộng mỗi ngày trong vụ</li>`).join('');
  const out = chunkHtml(`<p>${long(45)}</p><p>Bà con cần:</p><ul>${items}</ul>`);
  assert.ok(out.length > 1);
  assert.ok(out.every((c) => !c.content.endsWith('Bà con cần:')));
  assert.ok(out.filter((c) => c.content.includes('- Việc số')).every((c) => c.content.includes('Bà con cần:')));
});

test('renderBlocks giữ hàng và mục sát nhau', () => {
  assert.equal(renderBlocks(parseBlocks('<p>Gồm:</p><ul><li>A</li><li>B</li></ul>')), 'Gồm:\n\n- A\n- B');
});
