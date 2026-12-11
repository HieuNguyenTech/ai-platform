import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chunkHtml } from './chunker';

const product =
  '<p>Siêu chống chịu - Siêu năng suất</p><h2>Thông số kỹ thuật</h2><ul><li>Thời gian sinh trưởng: 105 - 135 ngày</li><li>Năng suất dự kiến: 7,5 - 8,5 tấn/ha</li></ul>' +
  '<h2>Công nghệ</h2><ul><li>Gạo chất lượng cao</li></ul><p>Vùng thích nghi: ĐBSCL, Tây Nguyên</p><h2>Giới thiệu</h2>';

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
  assert.ok(out.every((c) => c.content.length <= 1400));
});

test('không có nội dung', () => assert.deepEqual(chunkHtml('<h2>Trống</h2>'), []));
