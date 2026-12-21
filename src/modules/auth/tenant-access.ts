import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Pool } from 'pg';
import type { AdminUser } from './sessions';

/**
 * Kiểm tra quyền truy cập theo doanh nghiệp cho tài khoản thuộc một tenant. AN TOÀN MẶC ĐỊNH: route nào không có trong
 * bảng dưới đây đều bị từ chối. Mỗi route cho phép kiểm tra mọi id/slug nó nhận vào có thuộc tenant không (trả 404, không
 * lộ việc tài nguyên có tồn tại); các route danh sách thì lọc theo tenant ở tầng service (xem common/tenant.ts).
 */
interface Ctx {
  pool: Pool;
  tenantId: string;
  method: string;
  params: Record<string, string>;
  query: Record<string, unknown>;
  body: Record<string, unknown>;
}
type Check = (m: RegExpMatchArray, c: Ctx) => Promise<void> | void;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const notFound = () => new NotFoundException('Không tìm thấy');
const str = (v: unknown) => (typeof v === 'string' && v ? v : null);

async function owned(c: Ctx, sql: string, id: unknown) {
  const { rowCount } = await c.pool.query(sql, [id, c.tenantId]);
  if (!rowCount) throw notFound();
}
const ownsSlug = (c: Ctx, slug: string | null) => (slug ? owned(c, `SELECT 1 FROM collections WHERE slug=$1 AND tenant_id=$2`, slug) : Promise.reject(notFound()));
const optSlug = (c: Ctx, slug: unknown) => (str(slug) ? ownsSlug(c, str(slug)) : undefined);
const needSlug = (c: Ctx, slug: unknown) => ownsSlug(c, str(slug));
const uuid = (id: string) => {
  if (!UUID_RE.test(id)) throw notFound();
  return id;
};

const allow: Check = () => undefined;
const deny: Check = () => {
  throw new ForbiddenException('Tài khoản doanh nghiệp không có quyền thực hiện thao tác này');
};

const RULES: { re: RegExp; check: Check }[] = [
  { re: /^me(\/.*)?$/, check: allow },
  // Nguồn dữ liệu
  { re: /^sources$/, check: allow },
  { re: /^sources\/[^/]+\/storage-limit$/, check: deny }, // hạn mức do quản trị nền tảng đặt
  { re: /^sources\/([^/]+)(\/.*)?$/, check: (m, c) => owned(c, `SELECT 1 FROM sources WHERE source_id=$1 AND tenant_id=$2`, m[1]) },
  { re: /^articles\/(\d+)(\/.*)?$/, check: (m, c) => owned(c, `SELECT 1 FROM articles a JOIN sources s ON s.source_id=a.source_id WHERE a.id=$1 AND s.tenant_id=$2`, m[1]) },
  // Chatbot (collection)
  { re: /^collections$/, check: allow },
  {
    re: /^collections\/([^/]+)$/,
    check: async (m, c) => {
      if (c.method !== 'PUT') return ownsSlug(c, m[1]);
      // PUT là tạo hoặc sửa: slug chưa tồn tại thì được tạo; đã tồn tại thì phải là của mình (không tiết lộ của ai).
      const { rows } = await c.pool.query(`SELECT tenant_id FROM collections WHERE slug=$1`, [m[1]]);
      if (rows[0] && rows[0].tenant_id !== c.tenantId) throw new NotFoundException('Không tìm thấy');
    },
  },
  { re: /^collections\/([^/]+)\/.+$/, check: (m, c) => ownsSlug(c, m[1]) },
  // Hội thoại
  { re: /^chat\/(messages|unanswered|stats)$/, check: (_m, c) => optSlug(c, c.query.slug) },
  { re: /^chat\/conversations\/([^/]+)$/, check: (m, c) => owned(c, `SELECT 1 FROM chat_conversations x JOIN collections k ON k.slug=x.collection_slug WHERE x.id=$1 AND k.tenant_id=$2`, uuid(m[1])) },
  // Huấn luyện
  { re: /^training\/collect$/, check: deny },
  { re: /^training\/(items|counts|insights)$/, check: (_m, c) => (c.method === 'POST' ? needSlug(c, c.body.slug) : optSlug(c, c.query.slug)) },
  {
    re: /^training\/items\/([^/]+)(\/.*)?$/,
    check: async (m, c) => {
      await owned(c, `SELECT 1 FROM training_items t JOIN collections k ON k.slug=t.collection_slug WHERE t.id=$1 AND k.tenant_id=$2`, uuid(m[1]));
      // Tạo FAQ ghi bài vào một nguồn: nguồn đó cũng phải là của doanh nghiệp.
      if (str(c.body.sourceId)) await owned(c, `SELECT 1 FROM sources WHERE source_id=$1 AND tenant_id=$2`, c.body.sourceId);
    },
  },
  // Kiểm thử
  { re: /^evaluation\/cases$/, check: (_m, c) => (c.method === 'POST' ? needSlug(c, c.body.slug) : optSlug(c, c.query.slug)) },
  { re: /^evaluation\/cases\/([^/]+)$/, check: (m, c) => owned(c, `SELECT 1 FROM eval_cases e JOIN collections k ON k.slug=e.collection_slug WHERE e.id=$1 AND k.tenant_id=$2`, uuid(m[1])) },
  { re: /^evaluation\/runs$/, check: (_m, c) => (c.method === 'POST' ? needSlug(c, c.body.slug) : optSlug(c, c.query.slug)) },
  { re: /^evaluation\/runs\/([^/]+)$/, check: (m, c) => owned(c, `SELECT 1 FROM eval_runs e JOIN collections k ON k.slug=e.collection_slug WHERE e.id=$1 AND k.tenant_id=$2`, uuid(m[1])) },
  // Câu hỏi gợi ý (danh sách lọc theo tenant ở service)
  {
    re: /^questions$/,
    check: (_m, c) =>
      c.method === 'POST'
        ? owned(c, `SELECT 1 FROM articles a JOIN sources s ON s.source_id=a.source_id WHERE a.id=$1 AND s.tenant_id=$2`, Number(c.body.articleId) || 0)
        : optSlug(c, c.query.slug),
  },
  { re: /^questions\/articles$/, check: allow },
  { re: /^questions\/(\d+)$/, check: (m, c) => owned(c, `SELECT 1 FROM suggested_questions q JOIN articles a ON a.id=q.article_id JOIN sources s ON s.source_id=a.source_id WHERE q.id=$1 AND s.tenant_id=$2`, m[1]) },
  // Bộ nhớ
  { re: /^memory\/settings$/, check: allow },
  { re: /^memory\/(settings|fields)\/([^/]+)$/, check: (m, c) => ownsSlug(c, m[2]) },
  { re: /^memory\/docs(\/restore)?$/, check: (_m, c) => (c.method === 'GET' ? optSlug(c, c.query.slug) : needSlug(c, c.method === 'DELETE' ? c.query.slug : c.body.slug)) },
  // Thư viện file
  { re: /^media$/, check: allow },
  { re: /^media\/([^/]+)$/, check: (m, c) => owned(c, `SELECT 1 FROM media WHERE id=$1 AND tenant_id=$2`, uuid(m[1])) },
  // Tài khoản của chính công ty (admin công ty tạo, sửa, khóa, xóa; quyền admin đã được requiredRole kiểm ở guard)
  { re: /^users$/, check: allow },
  { re: /^users\/([^/]+)$/, check: (m, c) => owned(c, `SELECT 1 FROM users WHERE id=$1 AND tenant_id=$2`, uuid(m[1])) },
  { re: /^audit$/, check: allow },
  // Thống kê
  { re: /^analytics(\/.*)?$/, check: (_m, c) => optSlug(c, c.query.slug) },
  // Customer Engagement: các service tự lọc theo tenant_id hoặc collection thuộc tenant.
  { re: /^engagement(\/.*)?$/, check: allow },
];

/** Ném 403/404 nếu tài khoản thuộc doanh nghiệp không được phép gọi route này. Tài khoản nền tảng (tenantId null) luôn qua. */
export async function authorizeTenant(
  pool: Pool,
  user: AdminUser,
  req: { method: string; url: string; params?: unknown; query?: unknown; body?: unknown },
): Promise<void> {
  if (!user.tenantId) return;
  const path = req.url.split('?')[0].replace(/\/+$/, '').replace(/^\/api\/v1\/admin\//, '');
  if (path === req.url.split('?')[0].replace(/\/+$/, '')) throw new ForbiddenException(); // không phải route admin
  const rule = RULES.find((r) => r.re.test(path));
  if (!rule) throw new ForbiddenException('Tài khoản doanh nghiệp không có quyền thực hiện thao tác này');
  const m = path.match(rule.re)!;
  await rule.check(m, {
    pool,
    tenantId: user.tenantId,
    method: req.method.toUpperCase(),
    params: (req.params ?? {}) as Record<string, string>,
    query: (req.query ?? {}) as Record<string, unknown>,
    body: (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>,
  });
}
