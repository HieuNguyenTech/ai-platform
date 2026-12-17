import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chunk, groupChunks, parseQuestions } from './generate';

const chunk = (hash: string, content: string): Chunk => ({ hash, heading: null, content });
const text = 'Giống lúa GS55 có thời gian sinh trưởng 105 ngày trong vụ xuân.';

test('groupChunks: bỏ đoạn ngắn, tách nhóm khi quá dài', () => {
  const groups = groupChunks([chunk('a', 'x'.repeat(4000)), chunk('b', 'ngắn'), chunk('c', 'y'.repeat(4000))]);
  assert.deepEqual(groups.map((g) => g.map((c) => c.hash)), [['a'], ['c']]);
});

test('parseQuestions: chỉ nhận câu có trích dẫn nằm trong đúng đoạn', () => {
  const out = parseQuestions(
    '```json\n' +
      JSON.stringify([
        { chunk: 1, question: 'GS55 sinh trưởng bao lâu?', quote: 'thời gian sinh trưởng 105 ngày' },
        { chunk: 1, question: 'Năng suất GS55?', quote: 'năng suất 8 tấn' },
        { chunk: 2, question: 'Đoạn không tồn tại?', quote: '105 ngày' },
      ]) +
      '\n```',
    [chunk('a', text)],
  );
  assert.deepEqual(out.map((q) => [q.chunkHash, q.question]), [['a', 'GS55 sinh trưởng bao lâu?']]);
});

test('parseQuestions: loại câu quá dài và giữ tối đa 2 câu mỗi đoạn', () => {
  const item = (question: string) => ({ chunk: 1, question, quote: '105 ngày' });
  const out = parseQuestions(JSON.stringify([item('x'.repeat(71)), item('a?'), item('b?'), item('c?')]), [chunk('a', text)]);
  assert.deepEqual(out.map((q) => q.question), ['a?', 'b?']);
});

test('parseQuestions: ném lỗi khi model không trả JSON', () => {
  assert.throws(() => parseQuestions('Xin lỗi, tôi không rõ.', [chunk('a', text)]));
});
