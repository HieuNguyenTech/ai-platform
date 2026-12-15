'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/admin/page-header';
import { StatusBadge } from '@/components/admin/status-badge';
import { CAUSE_ORDER, CAUSES, CauseBadge, SOURCES, STATUS } from '@/components/admin/training/meta';
import { ResolveDialog } from '@/components/admin/training/resolve-dialog';
import { DataTable } from '@/components/data-table/data-table';
import { FilterSelect } from '@/components/data-table/filter-select';
import { Icons } from '@/components/icons';
import { LoadingButton } from '@/components/ui/loading-button';
import { useListParams } from '@/hooks/use-list-params';
import {
  api,
  type Collection,
  type Paginated,
  type TrainingInsight,
  type TrainingItem
} from '@/lib/api';
import { formatNumber, formatRelative } from '@/lib/format';
import { cn } from '@/lib/utils';

/** Backend tự quét log mỗi phút; trang hỏi lại thường xuyên để hiện mục mới mà không cần tải lại (tạm dừng khi tab bị ẩn). */
const REFRESH_MS = 30_000;

/** Hàng đợi huấn luyện bot: câu hỏi bot trả lời chưa tốt, nguyên nhân dự đoán và cách xử lý. */
export default function TrainingPage() {
  const qc = useQueryClient();
  const list = useListParams({ filterKeys: ['slug', 'cause', 'source', 'status'] });
  const [open, setOpen] = useState<TrainingItem | null>(null);

  const collections = useQuery({
    queryKey: ['collections', 'all'],
    queryFn: () => api<Paginated<Collection>>('collections?limit=100'),
    select: (r) => r.data
  });
  const slug = list.filters.slug;
  const insights = useQuery({
    queryKey: ['training', 'insights', slug ?? ''],
    queryFn: () =>
      api<TrainingInsight[]>(`training/insights${slug ? `?slug=${encodeURIComponent(slug)}` : ''}`),
    refetchInterval: REFRESH_MS
  });
  const rows = useQuery({
    queryKey: ['training', 'items', list.query],
    queryFn: () => api<Paginated<TrainingItem>>(`training/items?${list.query}`),
    placeholderData: (prev) => prev,
    refetchInterval: REFRESH_MS
  });
  const nameOf = (s: string) => collections.data?.find((c) => c.slug === s)?.name ?? s;
  const refresh = () => qc.invalidateQueries({ queryKey: ['training'] });

  const collect = useMutation({
    mutationFn: () =>
      api<{ collected: Record<string, number> }>('training/collect', { method: 'POST', body: {} }),
    onSuccess: (r) => {
      const n = Object.values(r.collected).reduce((a, b) => a + b, 0);
      toast.success(
        n ? `Đã quét log, ${n} câu hỏi được thêm hoặc cập nhật` : 'Không có câu hỏi mới cần xử lý'
      );
      refresh();
    },
    onError: (e: Error) => toast.error(e.message)
  });

  const byCause = new Map((insights.data ?? []).map((i) => [i.cause, i]));
  const totalOpen = (insights.data ?? []).reduce((a, i) => a + i.items, 0);

  return (
    <>
      <PageHeader
        title='Huấn luyện bot'
        description='Câu hỏi bot trả lời chưa tốt, thu thập từ đánh giá, lỗi và log tra cứu, gom theo nguyên nhân dự đoán'
        actions={
          <LoadingButton
            loading={collect.isPending}
            loadingLabel='Đang quét log'
            onClick={() => collect.mutate()}
          >
            <Icons.refresh /> Quét ngay
          </LoadingButton>
        }
      />

      {/* Bộ lọc nhanh theo nguyên nhân; bấm lần nữa để bỏ chọn. Giải thích từng nguyên nhân nằm ở tooltip của nhãn. */}
      <div className='grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6'>
        {CAUSE_ORDER.map((c) => {
          const i = byCause.get(c);
          const active = list.filters.cause === c;
          return (
            <button
              key={c}
              type='button'
              title={CAUSES[c].hint}
              onClick={() => list.set({ cause: active ? null : c })}
              aria-pressed={active}
              className={cn(
                'bg-card hover:bg-muted/50 grid gap-1 rounded-xl border px-4 py-3 text-left transition-colors',
                active && 'border-foreground/40 bg-muted/60'
              )}
            >
              <CauseBadge cause={c} />
              <span className='text-2xl font-medium tabular-nums'>
                {formatNumber(i?.items ?? 0)}
              </span>
              <span className='text-muted-foreground text-xs'>
                {i ? `Hỏi ${formatNumber(i.occurrences)} lần` : 'Chưa có'}
              </span>
            </button>
          );
        })}
      </div>

      <DataTable
        list={list}
        data={rows.data?.data}
        meta={rows.data?.meta}
        loading={rows.isLoading}
        error={rows.error}
        rowKey={(r) => r.id}
        onRowClick={setOpen}
        searchPlaceholder='Tìm câu hỏi'
        filters={
          <>
            <FilterSelect
              label='Mọi chatbot'
              items={(collections.data ?? []).map((c) => ({ value: c.slug, label: c.name }))}
              value={list.filters.slug}
              onChange={(v) => list.set({ slug: v })}
            />
            <FilterSelect
              label='Mọi nguyên nhân'
              items={CAUSE_ORDER.map((c) => ({ value: c, label: CAUSES[c].label }))}
              value={list.filters.cause}
              onChange={(v) => list.set({ cause: v })}
            />
            <FilterSelect
              label='Mọi nguồn'
              items={(Object.keys(SOURCES) as TrainingItem['source'][]).map((s) => ({
                value: s,
                label: SOURCES[s]
              }))}
              value={list.filters.source}
              onChange={(v) => list.set({ source: v })}
            />
            <FilterSelect
              label='Chờ xử lý'
              items={[
                { value: 'resolved', label: 'Đã xử lý' },
                { value: 'ignored', label: 'Đã bỏ qua' },
                { value: 'all', label: 'Tất cả trạng thái' }
              ]}
              value={list.filters.status}
              onChange={(v) => list.set({ status: v })}
            />
          </>
        }
        empty={{
          icon: Icons.school,
          title: totalOpen ? 'Không có mục nào khớp bộ lọc' : 'Chưa có câu hỏi cần xử lý',
          description:
            'Các câu bị đánh giá thấp, lỗi hoặc không tìm thấy nội dung sẽ tự xuất hiện ở đây, cập nhật mỗi phút'
        }}
        columns={[
          {
            id: 'q',
            header: 'Câu hỏi',
            hideable: false,
            className: 'max-w-md',
            cell: (r) => (
              <span className='block truncate font-medium' title={r.query}>
                {r.query}
              </span>
            )
          },
          { id: 'bot', header: 'Chatbot', cell: (r) => nameOf(r.slug) },
          { id: 'cause', header: 'Nguyên nhân', cell: (r) => <CauseBadge cause={r.cause} /> },
          {
            id: 'src',
            header: 'Phát hiện qua',
            cell: (r) => <span className='text-muted-foreground'>{SOURCES[r.source]}</span>
          },
          {
            id: 'count',
            header: 'Số lần',
            sortKey: 'occurrences',
            align: 'right',
            cell: (r) => <span className='tabular-nums'>{formatNumber(r.occurrences)}</span>
          },
          {
            id: 'status',
            header: 'Trạng thái',
            cell: (r) => <StatusBadge label={STATUS[r.status].label} tone={STATUS[r.status].tone} />
          },
          {
            id: 'last',
            header: 'Lần cuối',
            sortKey: 'last',
            align: 'right',
            cell: (r) => (
              <span className='text-muted-foreground'>{formatRelative(r.lastSeenAt)}</span>
            )
          }
        ]}
      />

      <ResolveDialog
        item={open}
        botName={open ? nameOf(open.slug) : ''}
        onClose={() => setOpen(null)}
        onDone={refresh}
      />
    </>
  );
}
