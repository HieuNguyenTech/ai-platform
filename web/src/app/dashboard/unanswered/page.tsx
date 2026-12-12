'use client';

import { useQuery } from '@tanstack/react-query';
import { DataTable } from '@/components/data-table/data-table';
import { FilterSelect } from '@/components/data-table/filter-select';
import { PageHeader } from '@/components/admin/page-header';
import { Icons } from '@/components/icons';
import { useListParams } from '@/hooks/use-list-params';
import { api, type Collection, type Paginated, type UnansweredQuestion } from '@/lib/api';
import { formatNumber, formatRelative } from '@/lib/format';

/** Câu hỏi 30 ngày qua mà chatbot không tìm thấy nội dung đủ giống: gợi ý tài liệu cần bổ sung. */
export default function UnansweredPage() {
  const list = useListParams({ filterKeys: ['slug'] });
  const collections = useQuery({ queryKey: ['collections', 'all'], queryFn: () => api<Paginated<Collection>>('collections?limit=100'), select: (r) => r.data });
  const rows = useQuery({
    queryKey: ['unanswered', list.query],
    queryFn: () => api<Paginated<UnansweredQuestion>>(`chat/unanswered?${list.query}`),
    placeholderData: (prev) => prev
  });
  const nameOf = (s: string) => collections.data?.find((c) => c.slug === s)?.name ?? s;

  return (
    <>
      <PageHeader
        icon={Icons.help}
        title='Câu hỏi chưa trả lời được'
        description='Các câu hỏi không có nội dung phù hợp trong kho (không có kết quả hoặc độ giống thấp). Bổ sung tài liệu cho các câu hỏi lặp lại nhiều lần.'
      />
      <DataTable
        list={list}
        data={rows.data?.data}
        meta={rows.data?.meta}
        loading={rows.isLoading}
        error={rows.error}
        rowKey={(r) => `${r.slug}|${r.query}`}
        searchPlaceholder='Tìm câu hỏi…'
        filters={
          <FilterSelect
            label='Mọi chatbot'
            items={(collections.data ?? []).map((c) => ({ value: c.slug, label: c.name }))}
            value={list.filters.slug}
            onChange={(slug) => list.set({ slug })}
          />
        }
        empty={{ icon: Icons.help, title: 'Chưa có câu hỏi nào bị bỏ sót', description: 'Khi người dùng hỏi điều kho dữ liệu chưa có, câu hỏi sẽ hiện ở đây.' }}
        columns={[
          { id: 'q', header: 'Câu hỏi', hideable: false, className: 'max-w-lg', cell: (r) => <span className='block truncate font-medium' title={r.query}>{r.query}</span> },
          { id: 'bot', header: 'Chatbot', cell: (r) => nameOf(r.slug) },
          { id: 'count', header: 'Số lần hỏi', sortKey: 'count', align: 'right', cell: (r) => formatNumber(r.count) },
          { id: 'top', header: 'Độ giống cao nhất', sortKey: 'top', align: 'right', cell: (r) => (r.bestSimilarity == null ? 'Không có kết quả' : r.bestSimilarity.toFixed(2)) },
          { id: 'last', header: 'Lần cuối', sortKey: 'last', align: 'right', cell: (r) => <span className='text-muted-foreground'>{formatRelative(r.lastAt)}</span> }
        ]}
      />
    </>
  );
}
