import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TtlCache } from './cache';

test('TtlCache: wrap chỉ gọi load một lần, hết hạn thì gọi lại', async () => {
  const c = new TtlCache<number>(30);
  let n = 0;
  assert.equal(await c.wrap('a', async () => ++n), 1);
  assert.equal(await c.wrap('a', async () => ++n), 1);
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(await c.wrap('a', async () => ++n), 2);
});

test('TtlCache: vượt số phần tử thì bỏ cái cũ nhất, lỗi không được cache', async () => {
  const c = new TtlCache<number>(1000, 2);
  c.set('a', 1); c.set('b', 2); c.set('c', 3);
  assert.equal(c.get('a'), undefined);
  assert.equal(c.get('c'), 3);
  await assert.rejects(c.wrap('x', async () => { throw new Error('boom'); }));
  assert.equal(c.get('x'), undefined);
  c.deleteWhere((k) => k.startsWith('b'));
  assert.equal(c.get('b'), undefined);
});
