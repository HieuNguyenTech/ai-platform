import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_CITATION_MIN, rememberHits, sourcesText, takeCitations } from './citations';

test('takeCitations gom theo bài, lọc theo độ giống, không phân biệt hoa thường', () => {
  rememberHits('bot', 'Vụ đông?', [
    { articleId: 1, title: 'A', url: 'https://a', similarity: 0.6 },
    { articleId: 1, title: 'A', url: 'https://a', similarity: 0.8 },
    { articleId: 2, title: 'B', url: null, similarity: 0.3 },
  ]);
  const c = takeCitations('bot', ' vụ đông? ');
  assert.equal(c.length, 1);
  assert.equal(c[0].similarity, 0.8);
  assert.deepEqual(takeCitations('khac', 'vụ đông?'), []);
});

test('sourcesText bỏ bài không có URL', () => {
  assert.equal(sourcesText([{ articleId: 2, title: 'B', url: null, similarity: 0.9 }]), '');
  assert.equal(sourcesText([{ articleId: 1, title: 'A', url: 'https://a', similarity: 0.9 }]), '\n\nNguồn:\n- A: https://a');
});

const lech = [
  { articleId: 12, title: 'Làm đất vụ xuân', url: null, similarity: 0.5988 },
  { articleId: 16, title: 'Vụ đông ấm 2026', url: 'https://example.vn/a', similarity: 0.5824 },
  { articleId: 14, title: 'Lúa mùa đổ ngã', url: null, similarity: 0.5226 },
];

test('mặc định bỏ các bài chỉ gần giống (dưới 0.65), như câu hỏi cụt khớp nhầm', () => {
  rememberHits('bot-a', 'câu cụt', lech);
  assert.equal(DEFAULT_CITATION_MIN, 0.65);
  assert.deepEqual(takeCitations('bot-a', 'câu cụt'), []);
});

test('ngưỡng riêng của chatbot được tôn trọng', () => {
  rememberHits('bot-b', 'câu cụt', lech);
  assert.deepEqual(takeCitations('bot-b', 'câu cụt', 0.55).map((c) => c.articleId), [12, 16]);
});

test('dòng Nguồn chỉ gồm bài có URL', () => {
  rememberHits('bot-c', 'q', lech);
  const text = sourcesText(takeCitations('bot-c', 'q', 0.5));
  assert.match(text, /Vụ đông ấm 2026: https:\/\/example\.vn\/a/);
  assert.doesNotMatch(text, /Làm đất/);
});
