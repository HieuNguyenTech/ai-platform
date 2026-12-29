'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { DataTable } from '@/components/data-table/data-table';
import { FilterSelect } from '@/components/data-table/filter-select';
import { Icons } from '@/components/icons';
import { useListParams } from '@/hooks/use-list-params';
import { api, type ArticleRow, type Paginated } from '@/lib/api';
import { formatBytes, formatRelative } from '@/lib/format';
import { StatusBadge } from './status-badge';
import { RowActions } from './row-actions';
import { useConfirm } from './confirm';
import { toast } from 'sonner';

export type ArticleKind = 'sync' | 'crawl' | 'manual' | 'faq';

/** Loại tài liệu suy ra từ sourceType: web = crawl, manual = nhập thủ công, còn lại = đồng bộ từ hệ thống khác. */
export const kindOf = (sourceType: string): ArticleKind => (sourceType === 'web' ? 'crawl' : sourceType === 'manual' ? 'manual' : sourceType === 'faq' ? 'faq' : 'sync');
export const KIND_LABEL: Record<ArticleKind, { label: string; tone: 'info' | 'success' | 'neutral' }> = {
  sync: { label: 'Đồng bộ', tone: 'info' },
  crawl: { label: 'Crawl', tone: 'success' },
  manual: { label: 'Thủ công', tone: 'neutral' },
  faq: { label: 'FAQ', tone: 'info' }
};

/** Danh sách bài của một nguồn: tìm kiếm, lọc loại/trạng thái, sắp xếp, phân trang (trên URL). */
export function SourceArticles({ sourceId, counts }: { sourceId: string; counts?: Record<ArticleKind, number> }) {
  const router = useRouter();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const list = useListParams({ filterKeys: ['kind', 'status'] });
  const articles = useQuery({
    queryKey: ['articles', sourceId, list.query],
    queryFn: () => api<Paginated<ArticleRow>>(`sources/${encodeURIComponent(sourceId)}/articles?${list.query}`),
    placeholderData: (prev) => prev
  });
  const remove = useMutation({
    mutationFn: (articleId: number) => api(`articles/${articleId}`, { method: 'DELETE' }),
    onSuccess: () => { toast.success('Đã xóa tài liệu'); qc.invalidateQueries({ queryKey: ['articles', sourceId] }); qc.invalidateQueries({ queryKey: ['article-counts', sourceId] }); },
    onError: (e) => toast.error(e.message)
  });
  const changeVisibility = useMutation({
    mutationFn: (article: ArticleRow) => api(`articles/${article.id}`, { method: 'PUT', body: { visibility: article.visibility === 'public' ? 'private' : 'public' } }),
    onSuccess: () => { toast.success('Đã cập nhật trạng thái hiển thị'); qc.invalidateQueries({ queryKey: ['articles', sourceId] }); },
    onError: (e) => toast.error(e.message)
  });

  return (
    <DataTable
      list={list}
      data={articles.data?.data}
      meta={articles.data?.meta}
      loading={articles.isLoading}
      error={articles.error}
      rowKey={(a) => String(a.id)}
      searchPlaceholder='Tìm tiêu đề hoặc mã bài…'
      filters={
        <>
          <FilterSelect
            label='Mọi loại'
            items={(Object.keys(KIND_LABEL) as ArticleKind[]).map((k) => ({
              value: k,
              label: counts ? `${KIND_LABEL[k].label} (${(counts[k] ?? 0).toLocaleString('vi-VN')})` : KIND_LABEL[k].label
            }))}
            value={list.filters.kind}
            onChange={(kind) => list.set({ kind })}
          />
          <FilterSelect
            label='Mọi trạng thái'
            items={[
              { value: 'indexed', label: 'Đã xử lý' },
              { value: 'pending', label: 'Chờ xử lý' },
              { value: 'failed', label: 'Lỗi' },
              { value: 'deleted', label: 'Đã xóa' }
            ]}
            value={list.filters.status}
            onChange={(status) => list.set({ status })}
          />
        </>
      }
      empty={{ icon: Icons.post, title: 'Nguồn này chưa có tài liệu nào', description: 'Lấy từ website, nhập thủ công hoặc tích hợp đồng bộ ở tab “Khóa và tài liệu”.' }}
      columns={[
        {
          id: 'title',
          header: 'Bài viết',
          sortKey: 'title',
          hideable: false,
          className: 'max-w-md',
          cell: (a) => (
            <div className='grid min-w-0'>
              <span className='truncate font-medium' title={a.title}>
                <Link href={`/dashboard/sources/${encodeURIComponent(sourceId)}/articles/${a.id}`} onClick={(e) => e.stopPropagation()} className='hover:underline'>
                  {a.title}
                </Link>
              </span>
              <span className='text-muted-foreground truncate font-mono text-xs'>
                {kindOf(a.sourceType) === 'crawl' && a.url ? a.url : `${a.externalId} · ${a.sourceType}`}
                {a.category ? ` · ${a.category}` : ''}
              </span>
            </div>
          )
        },
        {
          id: 'kind',
          header: 'Loại',
          cell: (a) => {
            const k = KIND_LABEL[kindOf(a.sourceType)];
            return <StatusBadge label={k.label} tone={k.tone} />;
          }
        },
        { id: 'status', header: 'Trạng thái', sortKey: 'status', cell: (a) => <StatusBadge status={a.status} /> },
        {
          id: 'vis',
          header: 'Hiển thị',
          cell: (a) => <StatusBadge label={a.visibility === 'public' ? 'Công khai' : a.visibility} tone={a.visibility === 'public' ? 'info' : 'neutral'} />
        },
        { id: 'chunks', header: 'Số đoạn', sortKey: 'chunks', align: 'right', cell: (a) => a.chunkCount },
        { id: 'size', header: 'Dung lượng', sortKey: 'size', align: 'right', cell: (a) => <span className='tabular-nums'>{formatBytes(a.sizeBytes)}</span> },
        { id: 'upd', header: 'Cập nhật', sortKey: 'updatedAt', align: 'right', cell: (a) => <span className='text-muted-foreground'>{formatRelative(a.updatedAt)}</span> }
        ,{
          id: 'actions',
          header: '',
          hideable: false,
          align: 'right',
          cell: (a) => <RowActions actions={[
            { label: 'Sửa', icon: Icons.edit, onClick: () => router.push(`/dashboard/sources/${encodeURIComponent(sourceId)}/articles/${a.id}`) },
            { label: a.visibility === 'public' ? 'Ẩn tài liệu' : 'Công khai tài liệu', onClick: () => changeVisibility.mutate(a) },
            'separator',
            { label: 'Xóa', icon: Icons.trash, destructive: true, onClick: async () => { if (await confirm({ title: 'Xóa tài liệu?', description: a.title, confirmLabel: 'Xóa', destructive: true })) remove.mutate(a.id); } }
          ]} />
        }
      ]}
    />
  );
}
