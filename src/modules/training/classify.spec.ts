import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { classify } from './classify';

test('lỗi Dify -> system_error', () => {
  assert.equal(classify({ source: 'error', hits: null, topSimilarity: null }).cause, 'system_error');
});

test('không tìm thấy gì -> no_knowledge, đề xuất tạo FAQ', () => {
  const r = classify({ source: 'unanswered', hits: 0, topSimilarity: null });
  assert.equal(r.cause, 'no_knowledge');
  assert.equal(r.suggestedAction, 'add_faq');
});

test('độ giống thấp -> no_knowledge, trung bình -> weak_match, cao -> bad_answer', () => {
  assert.equal(classify({ source: 'feedback', hits: 2, topSimilarity: 0.3 }).cause, 'no_knowledge');
  assert.equal(classify({ source: 'feedback', hits: 3, topSimilarity: 0.6 }).cause, 'weak_match');
  assert.equal(classify({ source: 'feedback', hits: 3, topSimilarity: 0.85 }).cause, 'bad_answer');
});

test('bị 👎 nhưng không có log truy xuất -> no_retrieval', () => {
  assert.equal(classify({ source: 'feedback', hits: null, topSimilarity: null }).cause, 'no_retrieval');
});

test('ranh giới ngưỡng', () => {
  assert.equal(classify({ source: 'feedback', hits: 1, topSimilarity: 0.5 }).cause, 'weak_match');
  assert.equal(classify({ source: 'feedback', hits: 1, topSimilarity: 0.7 }).cause, 'bad_answer');
});

test('deferred: bot tự nói không có thông tin nên luôn là thiếu kiến thức, dù độ khớp cao', () => {
  const r = classify({ source: 'deferred', hits: 5, topSimilarity: 0.8 });
  assert.equal(r.cause, 'no_knowledge');
  assert.equal(r.suggestedAction, 'add_faq');
});
