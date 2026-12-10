'use client';

import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { api, type ArticleRow } from '@/lib/api';
import { formatNumber, formatRelative } from '@/lib/format';
import { DataTable } from './data-table';
import { Section } from './section';
import { StatusBadge } from './status-badge';

const PAGE = 20;

/** Danh sách bài của một nguồn: tìm kiếm, lọc trạng thái/ngôn ngữ, phân trang. */
export function SourceArticles({ sourceId }: { sourceId: string }) {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [language, setLanguage] = useState('');
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => {
      setQuery(q);
      setOffset(0);
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  const params = new URLSearchParams({ limit: String(PAGE), offset: String(offset) });
  if (query) params.set('q', query);
  if (status) params.set('status', status);
  if (language) params.set('language', language);
  const list = useQuery({
    queryKey: ['articles', sourceId, params.toString()],
    queryFn: () => api<{ items: ArticleRow[]; total: number }>(`sources/${encodeURIComponent(sourceId)}/articles?${params}`),
    placeholderData: (prev) => prev
  });
  const total = list.data?.total ?? 0;
  const open = (a: ArticleRow) => router.push(`/dashboard/sources/${encodeURIComponent(sourceId)}/articles/${a.id}`);

  return (
    <Section
      flush
      title='Bài viết'
      description={`${formatNumber(total)} bài. Bấm một bài để xem nội dung, các đoạn đã tạo embedding và sửa.`}
      action={
        <div className='flex flex-wrap gap-2'>
          <div className='relative'>
            <Icons.search className='text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2' />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder='Tìm tiêu đề hoặc mã bài' className='w-60 ps-8' />
          </div>
          <NativeSelect value={status} onChange={(e) => (setStatus(e.target.value), setOffset(0))} aria-label='Trạng thái'>
            <NativeSelectOption value=''>Mọi trạng thái</NativeSelectOption>
            <NativeSelectOption value='indexed'>Đã xử lý</NativeSelectOption>
            <NativeSelectOption value='pending'>Chờ xử lý</NativeSelectOption>
            <NativeSelectOption value='failed'>Lỗi</NativeSelectOption>
            <NativeSelectOption value='deleted'>Đã xóa</NativeSelectOption>
          </NativeSelect>
          <NativeSelect value={language} onChange={(e) => (setLanguage(e.target.value), setOffset(0))} aria-label='Ngôn ngữ'>
            <NativeSelectOption value=''>Mọi ngôn ngữ</NativeSelectOption>
            <NativeSelectOption value='vi'>Tiếng Việt</NativeSelectOption>
            <NativeSelectOption value='en'>English</NativeSelectOption>
          </NativeSelect>
        </div>
      }
    >
      <DataTable
        rows={list.data?.items}
        loading={list.isLoading}
        error={list.error}
        rowKey={(a) => String(a.id)}
        onRowClick={open}
        empty={{
          icon: Icons.post,
          title: query || status || language ? 'Không có bài khớp bộ lọc' : 'Nguồn này chưa gửi bài nào',
          description: query || status || language ? 'Thử bỏ bớt điều kiện lọc.' : 'Xem tab “Khóa và tài liệu” để tích hợp gửi bài.'
        }}
        columns={[
          {
            key: 'title',
            header: 'Bài viết',
            className: 'max-w-md',
            cell: (a) => (
              <div className='grid min-w-0'>
                <span className='truncate font-medium' title={a.title}>{a.title}</span>
                <span className='text-muted-foreground truncate font-mono text-xs'>
                  {a.externalId} · {a.sourceType}
                  {a.category ? ` · ${a.category}` : ''}
                </span>
              </div>
            )
          },
          { key: 'lang', header: 'Ngôn ngữ', cell: (a) => <span className='uppercase'>{a.language}</span> },
          { key: 'status', header: 'Trạng thái', cell: (a) => <StatusBadge status={a.status} /> },
          {
            key: 'vis',
            header: 'Hiển thị',
            cell: (a) => <StatusBadge label={a.visibility === 'public' ? 'Công khai' : a.visibility} tone={a.visibility === 'public' ? 'info' : 'neutral'} />
          },
          { key: 'chunks', header: 'Số đoạn', align: 'right', cell: (a) => a.chunkCount },
          { key: 'upd', header: 'Cập nhật', align: 'right', cell: (a) => <span className='text-muted-foreground'>{formatRelative(a.updatedAt)}</span> }
        ]}
      />
      {total > PAGE && (
        <div className='flex items-center justify-between border-t px-6 py-3 text-sm'>
          <span className='text-muted-foreground'>
            {offset + 1}–{Math.min(offset + PAGE, total)} / {formatNumber(total)}
          </span>
          <div className='flex gap-2'>
            <Button size='sm' variant='outline' disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>
              <Icons.chevronLeft />
              Trước
            </Button>
            <Button size='sm' variant='outline' disabled={offset + PAGE >= total} onClick={() => setOffset(offset + PAGE)}>
              Sau
              <Icons.chevronRight />
            </Button>
          </div>
        </div>
      )}
    </Section>
  );
}
