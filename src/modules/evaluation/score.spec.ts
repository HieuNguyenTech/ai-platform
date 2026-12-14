import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { cosine, diffRuns, matchPhrases, normalizeText, score } from './score';

const base = { answer: 'Nên gieo mạ vào tháng 1.', mustInclude: [], mustNotInclude: [], answerSimilarity: null, retrievalTopSimilarity: 0.8, retrievalHits: 3 };

test('normalizeText bỏ dấu, hoa thường, khoảng trắng', () => {
  assert.equal(normalizeText('  Gieo   MẠ  Đông '), 'gieo ma dong');
});

test('matchPhrases không phân biệt dấu và hoa thường', () => {
  const r = matchPhrases('Nên gieo mạ vào THÁNG 1', ['gieo ma', 'tháng 1', 'tháng 2']);
  assert.deepEqual(r.found, ['gieo ma', 'tháng 1']);
  assert.deepEqual(r.missing, ['tháng 2']);
});

test('cosine', () => {
  assert.equal(cosine([1, 0], [1, 0]), 1);
  assert.equal(cosine([1, 0], [0, 1]), 0);
  assert.equal(cosine([0, 0], [1, 1]), 0);
});

test('đạt khi đủ cụm, không cụm cấm, giống đáp án và có căn cứ', () => {
  const s = score({ ...base, mustInclude: ['tháng 1'], mustNotInclude: ['tháng 5'], answerSimilarity: 0.9 });
  assert.equal(s.passed, true);
  assert.deepEqual(s.failReasons, []);
});

test('thiếu cụm bắt buộc / có cụm cấm', () => {
  const s = score({ ...base, mustInclude: ['tháng 2'], mustNotInclude: ['gieo mạ'] });
  assert.deepEqual(s.failReasons, ['missing_phrase', 'forbidden_phrase']);
  assert.deepEqual(s.missing, ['tháng 2']);
  assert.deepEqual(s.forbidden, ['gieo mạ']);
});

test('độ giống thấp', () => {
  assert.deepEqual(score({ ...base, answerSimilarity: 0.6 }).failReasons, ['low_similarity']);
  assert.equal(score({ ...base, answerSimilarity: 0.75 }).passed, true);
});

test('đúng nhưng không có căn cứ -> ungrounded; có thể tắt', () => {
  assert.deepEqual(score({ ...base, retrievalHits: 0, retrievalTopSimilarity: null }).failReasons, ['ungrounded']);
  assert.deepEqual(score({ ...base, retrievalTopSimilarity: 0.3 }).failReasons, ['ungrounded']);
  assert.equal(score({ ...base, retrievalHits: 0, retrievalTopSimilarity: null, requireGrounded: false }).passed, true);
});

test('lỗi gọi bot -> chỉ error', () => {
  assert.deepEqual(score({ ...base, error: 'Dify 500' }).failReasons, ['error']);
});

test('diffRuns chỉ xét case có ở cả hai lần', () => {
  const prev = new Map([['a', true], ['b', false], ['c', true]]);
  const cur = new Map([['a', false], ['b', true], ['d', false]]);
  assert.deepEqual(diffRuns(prev, cur), { regressed: ['a'], fixed: ['b'] });
});
