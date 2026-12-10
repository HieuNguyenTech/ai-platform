import { BadRequestException } from '@nestjs/common';

/** Dạng trả về chung của mọi API danh sách (giống template dashboard). */
export interface Paginated<T> {
  data: T[];
  meta: { total: number; page: number; limit: number; totalPages: number };
}

export interface ListParams {
  page: number;
  limit: number;
  offset: number;
  /** Mẫu ILIKE đã escape (`%từ khóa%`), null khi không tìm kiếm. */
  like: string | null;
  /** Mệnh đề ORDER BY an toàn, chỉ lấy từ danh sách cột cho phép. */
  orderBy: string;
}

export const MAX_LIMIT = 100;

/**
 * Đọc `page`, `limit`, `search`, `sort` từ query.
 * `sort` dạng `cot.asc` hoặc `cot.desc`; `cot` phải nằm trong `sortable` (tên public -> biểu thức SQL).
 */
export function parseList(
  q: Record<string, unknown>,
  sortable: Record<string, string>,
  defaultSort: string,
  tieBreaker = 'id DESC',
): ListParams {
  const page = Math.max(1, Math.floor(Number(q.page) || 1));
  const limit = Math.min(MAX_LIMIT, Math.max(1, Math.floor(Number(q.limit) || 10)));
  const search = typeof q.search === 'string' ? q.search.trim() : '';
  const like = search ? `%${search.replace(/[\\%_]/g, (c) => '\\' + c)}%` : null;

  const raw = typeof q.sort === 'string' && q.sort ? q.sort : defaultSort;
  const [field, dir = 'asc'] = raw.split('.');
  if (!sortable[field] || !['asc', 'desc'].includes(dir)) {
    throw new BadRequestException(`sort phải là một trong: ${Object.keys(sortable).map((k) => `${k}.asc|desc`).join(', ')}`);
  }
  const orderBy = `${sortable[field]} ${dir.toUpperCase()} NULLS LAST, ${tieBreaker}`;
  return { page, limit, offset: (page - 1) * limit, like, orderBy };
}

export function paginated<T>(data: T[], total: number, p: Pick<ListParams, 'page' | 'limit'>): Paginated<T> {
  return { data, meta: { total, page: p.page, limit: p.limit, totalPages: Math.max(1, Math.ceil(total / p.limit)) } };
}

/** Giá trị query dạng chuỗi, rỗng -> null. */
export const qs = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
