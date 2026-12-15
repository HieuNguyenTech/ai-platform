import { BadRequestException } from '@nestjs/common';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { planFaq } from './faq-plan';

const base = { sourceId: 'gst-cms', faqType: 'faq' };

test('không đổi gì khi chatbot không lọc', () => {
  assert.deepEqual(planFaq({}, base), { sourceType: 'faq', language: 'vi', category: null, tags: ['faq'], adjusted: [] });
});

test('báo lỗi khi nguồn không nằm trong luật của chatbot', () => {
  assert.throws(() => planFaq({ sourceIds: ['shop'] }, base), BadRequestException);
  assert.deepEqual(planFaq({ sourceIds: ['gst-cms', 'shop'] }, base).adjusted, []);
});

test('dùng loại tài liệu mà chatbot đang đọc', () => {
  assert.equal(planFaq({ sourceTypes: ['article'] }, base).sourceType, 'article');
  assert.equal(planFaq({ sourceTypes: ['article', 'faq'] }, base).sourceType, 'faq');
});

test('dùng ngôn ngữ của chatbot khi không có tiếng Việt', () => {
  assert.equal(planFaq({ languages: ['en'] }, base).language, 'en');
  assert.equal(planFaq({ languages: ['en', 'vi'] }, base).language, 'vi');
});

test('giữ danh mục hợp lệ, đổi sang danh mục đầu tiên của luật khi không khớp', () => {
  assert.equal(planFaq({ categories: ['Lúa', 'Ngô'] }, { ...base, category: 'Ngô' }).category, 'Ngô');
  assert.equal(planFaq({ categories: ['Lúa', 'Ngô'] }, { ...base, category: 'Khác' }).category, 'Lúa');
  assert.equal(planFaq({ categories: ['Lúa'] }, base).category, 'Lúa');
  assert.equal(planFaq({}, { ...base, category: ' Tự do ' }).category, 'Tự do');
});

test('thêm các thẻ của luật để bài khớp luật thẻ', () => {
  assert.deepEqual(planFaq({ tags: ['lúa', 'ngô'] }, base).tags, ['faq', 'lúa', 'ngô']);
  assert.deepEqual(planFaq({ tags: ['faq'] }, base).tags, ['faq']);
});
