import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rememberHits, sourcesText, takeCitations } from './citations';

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
