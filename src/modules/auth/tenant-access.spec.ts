import { test } from 'node:test';
import assert from 'node:assert/strict';
import { authorizeTenant } from './tenant-access';
import { runWithTenant, slugScope, tenantScope } from '../../common/tenant';
import { CollectionsService } from '../collections/collections.service';

const T = '11111111-1111-4111-8111-111111111111';
const user = { id: 'u', username: 'x', name: 'x', role: 'admin' as const, tenantId: T };
/** Pool giả: trả về `owned` cho mọi truy vấn kiểm tra sở hữu và ghi lại câu SQL. */
const fakePool = (owned: boolean, log: string[] = []) => ({ query: async (sql: string) => (log.push(sql), { rowCount: owned ? 1 : 0, rows: owned ? [{ tenant_id: T }] : [] }) }) as any;
const call = (pool: any, method: string, url: string, extra: object = {}) => authorizeTenant(pool, user, { method, url, ...extra });
const status = async (p: Promise<unknown>) => p.then(() => 200, (e) => e.getStatus?.() ?? 500);

test('tài khoản nền tảng (không có tenant) luôn qua, không truy vấn', async () => {
  const log: string[] = [];
  await authorizeTenant(fakePool(false, log), { ...user, tenantId: null }, { method: 'GET', url: '/api/v1/admin/tools' });
  assert.equal(log.length, 0);
});

test('mặc định từ chối: route không có trong bảng cho phép', async () => {
  for (const url of ['/api/v1/admin/tools', '/api/v1/admin/tools/calls', '/api/v1/admin/tenants', '/api/v1/admin/server', '/api/v1/admin/reindex', '/api/v1/admin/jobs-failed', '/api/v1/admin/training/collect']) {
    assert.equal(await status(call(fakePool(true), 'GET', url)), 403, url);
  }
  assert.equal(await status(call(fakePool(true), 'PUT', '/api/v1/admin/sources/s1/storage-limit')), 403);
});

test('route có id/slug: không thuộc doanh nghiệp thì 404, thuộc thì qua', async () => {
  for (const [m, url] of [['GET', '/api/v1/admin/sources/s1'], ['POST', '/api/v1/admin/sources/s1/rotate-secret'], ['GET', '/api/v1/admin/articles/12'], ['DELETE', '/api/v1/admin/articles/12'],
    ['GET', '/api/v1/admin/collections/bot'], ['PUT', '/api/v1/admin/collections/bot/chat'], ['POST', '/api/v1/admin/collections/bot/chat/test'],
    ['GET', '/api/v1/admin/memory/fields/bot'], ['PUT', '/api/v1/admin/memory/settings/bot'], ['DELETE', '/api/v1/admin/media/11111111-1111-4111-8111-111111111111'],
    ['GET', '/api/v1/admin/chat/conversations/11111111-1111-4111-8111-111111111111'], ['POST', '/api/v1/admin/training/items/11111111-1111-4111-8111-111111111111/resolve'],
    ['GET', '/api/v1/admin/evaluation/runs/11111111-1111-4111-8111-111111111111']]) {
    assert.equal(await status(call(fakePool(false), m, url, { body: {} })), 404, `${m} ${url}`);
    assert.equal(await status(call(fakePool(true), m, url, { body: {} })), 200, `${m} ${url}`);
  }
  assert.equal(await status(call(fakePool(true), 'GET', '/api/v1/admin/articles/abc')), 403); // id không hợp lệ không khớp route nào
});

test('slug trong query/body phải thuộc doanh nghiệp; không có slug thì để tầng service lọc', async () => {
  assert.equal(await status(call(fakePool(false), 'GET', '/api/v1/admin/chat/messages', { query: { slug: 'other' } })), 404);
  assert.equal(await status(call(fakePool(false), 'GET', '/api/v1/admin/chat/messages', { query: {} })), 200);
  assert.equal(await status(call(fakePool(false), 'POST', '/api/v1/admin/evaluation/runs', { body: { slug: 'other' } })), 404);
  assert.equal(await status(call(fakePool(false), 'POST', '/api/v1/admin/evaluation/runs', { body: {} })), 404); // thiếu slug
  assert.equal(await status(call(fakePool(false), 'DELETE', '/api/v1/admin/memory/docs', { query: { slug: 'other', user: 'u' } })), 404);
});

test('PUT collections/:slug: slug chưa tồn tại thì được tạo, của doanh nghiệp khác thì từ chối', async () => {
  const pool = (rows: object[]) => ({ query: async () => ({ rowCount: rows.length, rows }) }) as any;
  assert.equal(await status(call(pool([]), 'PUT', '/api/v1/admin/collections/new-bot')), 200);
  assert.equal(await status(call(pool([{ tenant_id: T }]), 'PUT', '/api/v1/admin/collections/mine')), 200);
  assert.equal(await status(call(pool([{ tenant_id: null }]), 'PUT', '/api/v1/admin/collections/platform-bot')), 404);
  assert.equal(await status(call(pool([{ tenant_id: '22222222-2222-4222-8222-222222222222' }]), 'PUT', '/api/v1/admin/collections/theirs')), 404);
});

test('FAQ chỉ được ghi vào nguồn của doanh nghiệp', async () => {
  const pool = { query: async (sql: string) => ({ rowCount: /FROM sources/.test(sql) ? 0 : 1, rows: [] }) } as any;
  assert.equal(await status(call(pool, 'POST', '/api/v1/admin/training/items/11111111-1111-4111-8111-111111111111/resolve', { body: { sourceId: 'other-src' } })), 404);
  assert.equal(await status(call(pool, 'POST', '/api/v1/admin/training/items/11111111-1111-4111-8111-111111111111/resolve', { body: {} })), 200);
});

test('slugScope / tenantScope: TRUE khi nền tảng, ràng buộc theo tenant khi có', () => {
  assert.equal(slugScope('collection_slug'), 'TRUE');
  assert.equal(tenantScope('s.tenant_id'), 'TRUE');
  runWithTenant(T, () => {
    assert.match(slugScope('m.collection_slug'), /m\.collection_slug IN \(SELECT slug FROM collections WHERE tenant_id = '1{8}-1{4}-4111-8111-1{12}'::uuid\)/);
    assert.match(tenantScope('s.tenant_id'), /^s\.tenant_id = '/);
  });
  runWithTenant("x'; DROP TABLE users;--", () => assert.throws(() => slugScope('c')));
});

test('clamp: chatbot của doanh nghiệp chỉ đọc nguồn của doanh nghiệp; luật trống/nguồn lạ/không có nguồn không mở rộng quyền', async () => {
  const svc = new CollectionsService({ query: async () => ({ rows: [{ source_id: 'a' }, { source_id: 'b' }] }) } as any);
  assert.deepEqual(await svc.clamp(null, { languages: ['vi'] }), { languages: ['vi'] }); // nền tảng: giữ nguyên
  assert.deepEqual((await svc.clamp(T, {})).sourceIds, ['a', 'b']);
  assert.deepEqual((await svc.clamp(T, { sourceIds: ['a', 'x'] })).sourceIds, ['a']);
  assert.deepEqual((await svc.clamp(T, { sourceIds: ['x'] })).sourceIds, ['__none__']);
  const none = new CollectionsService({ query: async () => ({ rows: [] }) } as any);
  assert.deepEqual((await none.clamp(T, {})).sourceIds, ['__none__']);
});

test('admin công ty quản lý tài khoản của công ty mình, không đụng được công ty khác hay nền tảng', async () => {
  const id = '11111111-1111-4111-8111-111111111111';
  assert.equal(await status(call(fakePool(false), 'GET', '/api/v1/admin/users')), 200); // danh sách được lọc ở service
  assert.equal(await status(call(fakePool(false), 'POST', '/api/v1/admin/users', { body: {} })), 200); // tenantId bị ép ở service
  assert.equal(await status(call(fakePool(true), 'PUT', `/api/v1/admin/users/${id}`, { body: {} })), 200);
  assert.equal(await status(call(fakePool(false), 'PUT', `/api/v1/admin/users/${id}`, { body: {} })), 404); // người của công ty khác/nền tảng
  assert.equal(await status(call(fakePool(false), 'DELETE', `/api/v1/admin/users/${id}`)), 404);
  assert.equal(await status(call(fakePool(false), 'GET', '/api/v1/admin/audit')), 200);
  assert.equal(await status(call(fakePool(true), 'GET', '/api/v1/admin/tenants')), 403); // quản lý công ty vẫn chỉ của nền tảng
});
