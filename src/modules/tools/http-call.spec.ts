import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRequest, coerce, isPrivateIp, pathPlaceholders, toOpenApi, ToolParam } from './http-call';

const P = (name: string, type: ToolParam['type'], where: ToolParam['in'], required = false): ToolParam => ({ name, type, description: '', required, in: where });

test('coerce: ép kiểu từ chuỗi Dify gửi lên', () => {
  assert.equal(coerce('integer', '12'), 12);
  assert.equal(coerce('integer', '1.5'), null);
  assert.equal(coerce('boolean', 'true'), true);
  assert.equal(coerce('number', 'abc'), null);
  assert.equal(coerce('string', 5), '5');
});

test('buildRequest: path, query, body', () => {
  const r = buildRequest(
    { method: 'POST', url: 'https://x.vn/orders/{id}', params: [P('id', 'string', 'path', true), P('q', 'string', 'query'), P('qty', 'integer', 'body')] },
    { id: 'a/b', q: 'x y', qty: '3' },
  );
  assert.equal(r.url, 'https://x.vn/orders/a%2Fb?q=x+y');
  assert.equal(r.body, '{"qty":3}');
});

test('buildRequest: thiếu tham số bắt buộc và sai kiểu', () => {
  const tool = { method: 'GET', url: 'https://x.vn/', params: [P('n', 'integer', 'query', true)] };
  assert.throws(() => buildRequest(tool, {}), /Thiếu/);
  assert.throws(() => buildRequest(tool, { n: 'abc' }), /integer/);
});

test('isPrivateIp: chặn nội bộ, cho phép IP công cộng', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.0.5', '172.20.0.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:127.0.0.1']) assert.equal(isPrivateIp(ip), true, ip);
  for (const ip of ['8.8.8.8', '172.32.0.1', '2606:4700::1111']) assert.equal(isPrivateIp(ip), false, ip);
});

test('pathPlaceholders + toOpenApi', () => {
  assert.deepEqual(pathPlaceholders('https://x/{a}/y/{b}'), ['a', 'b']);
  const spec = toOpenApi('t', 'https://h', [{ name: 'lookup', description: 'd', params: [P('id', 'string', 'query', true)] }]) as any;
  assert.deepEqual(spec.paths['/lookup'].post.requestBody.content['application/json'].schema.required, ['id']);
});
