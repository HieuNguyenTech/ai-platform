import assert from 'node:assert/strict';
import { test } from 'node:test';
import { judgeInput, parseVerdict } from './answer-judge';

test('parseVerdict đọc JSON, kể cả khi model thêm chữ thừa', () => {
  assert.deepEqual(parseVerdict('{"verdict":"deferred","reason":"Bot chuyển cán bộ kỹ thuật"}'), { verdict: 'deferred', reason: 'Bot chuyển cán bộ kỹ thuật' });
  assert.equal(parseVerdict('Kết quả:\n```json\n{"verdict":"answered","reason":"ok"}\n```')?.verdict, 'answered');
});

test('parseVerdict đọc lỏng khi JSON hỏng, và trả null khi không hiểu', () => {
  assert.equal(parseVerdict('{verdict: deferred, reason: thiếu}')?.verdict, 'deferred');
  assert.equal(parseVerdict('{"verdict":"maybe"}'), null);
  assert.equal(parseVerdict('Dạ em xin chào anh chị'), null);
});

test('judgeInput cắt câu quá dài', () => {
  const s = judgeInput('q', 'a'.repeat(5000));
  assert.ok(s.length < 2000);
});
