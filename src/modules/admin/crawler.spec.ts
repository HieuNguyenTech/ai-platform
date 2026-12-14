import assert from 'node:assert/strict';
import { test } from 'node:test';
import { extractPage } from './crawler';

const body = '<p>' + 'Gieo mạ sớm vào đầu vụ xuân giúp cây khỏe. '.repeat(12) + '</p>';
const page = `<html lang="vi"><head><title>Gieo mạ</title></head><body>
  <nav><a href="/a">Trang chủ</a><a href="/b">Liên hệ</a></nav>
  <article><h1>Gieo mạ</h1>${body}<h2>Bón phân</h2>${body}</article>
  <footer>Bản quyền 2026 Công ty X</footer></body></html>`;

test('extractPage giữ bài viết và tiêu đề, bỏ menu và chân trang', () => {
  const r = extractPage(page, 'https://example.com/gieo-ma');
  assert.ok(r.title.includes('Gieo mạ'));
  assert.ok(r.html.includes('Bón phân'));
  assert.ok(!r.html.includes('Bản quyền'));
  assert.ok(!r.html.includes('Liên hệ'));
  assert.ok(r.links.includes('https://example.com/a'));
  assert.equal(r.language, 'vi');
});

import { promoteHeadings } from './crawler';

test('promoteHeadings nhận mục đánh số, số La Mã, dòng in đậm; giữ nguyên câu văn', () => {
  const out = promoteHeadings(
    '<p>1.Ưu tiên cây trồng ưa ấm, có biên độ chịu nhiệt rộng</p>' +
      '<p>II. Giải pháp kỹ thuật</p>' +
      '<p>1.2 Chọn giống</p>' +
      '<p><strong>Lưu ý khi gieo</strong></p>' +
      '<p>1. Đây là một câu dài kết thúc bằng dấu chấm.</p>' +
      '<p>Vụ Đông được dự báo ấm.</p>',
  );
  assert.ok(out.includes('<h2>1.Ưu tiên cây trồng ưa ấm, có biên độ chịu nhiệt rộng</h2>'));
  assert.ok(out.includes('<h2>II. Giải pháp kỹ thuật</h2>'));
  assert.ok(out.includes('<h3>1.2 Chọn giống</h3>'));
  assert.ok(out.includes('<h3>Lưu ý khi gieo</h3>'));
  assert.ok(out.includes('<p>1. Đây là một câu dài kết thúc bằng dấu chấm.</p>'));
  assert.ok(out.includes('<p>Vụ Đông được dự báo ấm.</p>'));
});
