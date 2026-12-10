'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { useConfirm } from '@/components/admin/confirm';
import { CodeBlock } from '@/components/admin/copy';
import { DataTable } from '@/components/data-table/data-table';
import { useListParams } from '@/hooks/use-list-params';
import { PageHeader } from '@/components/admin/page-header';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { api, type FailedJob, type Paginated } from '@/lib/api';
import { formatRelative } from '@/lib/format';

export default function JobsPage() {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [lookup, setLookup] = useState<string | null>(null);
  const list = useListParams();
  const failed = useQuery({
    queryKey: ['jobs-failed', list.query],
    queryFn: () => api<Paginated<FailedJob>>(`jobs-failed?${list.query}`),
    placeholderData: (prev) => prev
  });
  const job = useQuery({
    queryKey: ['job', lookup],
    queryFn: () => api<Record<string, unknown>>(`jobs/${lookup}`),
    enabled: !!lookup,
    retry: false
  });
  const reindex = useMutation({
    mutationFn: () => api<{ queued: number }>('reindex', { method: 'POST' }),
    onSuccess: (r) => toast.success(`Đã đưa ${r.queued} bài vào hàng đợi xử lý lại`),
    onError: (e) => toast.error(e.message),
    onSettled: () => qc.invalidateQueries({ queryKey: ['jobs-failed'] })
  });

  return (
    <>
      <PageHeader
        icon={Icons.warning}
        title='Job lỗi'
        description='Các lần xử lý bài (chia đoạn, tạo embedding) thất bại sau khi đã thử lại. Sửa nguyên nhân rồi bấm “Xử lý lại”.'
        actions={
          <Button
            variant='outline'
            disabled={reindex.isPending || !failed.data?.meta.total}
            onClick={async () => {
              if (await confirm({ title: 'Xử lý lại các bài lỗi?', confirmLabel: 'Xử lý lại' })) reindex.mutate();
            }}
          >
            <Icons.refresh />
            Xử lý lại
          </Button>
        }
      />

      <DataTable
        list={list}
        data={failed.data?.data}
        meta={failed.data?.meta}
        searchPlaceholder='Tìm mã bài hoặc nội dung lỗi…'
        loading={failed.isLoading}
        error={failed.error}
        rowKey={(j) => j.id}
        onRowClick={(j) => setLookup(j.id)}
        empty={{ icon: Icons.check, title: 'Không có job lỗi', description: 'Mọi bài gửi sang đều được xử lý thành công.' }}
        columns={[
          { id: 'time', header: 'Thời gian', sortKey: 'createdAt', cell: (j) => <span className='text-muted-foreground whitespace-nowrap'>{formatRelative(j.created_at)}</span> },
          {
            id: 'src',
            header: 'Bài',
            cell: (j) => (
              <div className='grid'>
                <Link href={`/dashboard/sources/${encodeURIComponent(j.source_id)}`} onClick={(e) => e.stopPropagation()} className='font-medium hover:underline'>
                  {j.source_id}
                </Link>
                <span className='text-muted-foreground font-mono text-xs'>{j.external_id}</span>
              </div>
            )
          },
          { id: 'att', header: 'Lần thử', sortKey: 'attempts', align: 'right', cell: (j) => j.attempts },
          {
            id: 'err',
            header: 'Lỗi',
            className: 'max-w-md',
            cell: (j) => (
              <span className='text-destructive block truncate' title={j.error_message ?? ''}>
                {j.error_message}
              </span>
            )
          }
        ]}
      />

      <Dialog open={!!lookup} onOpenChange={(o) => !o && setLookup(null)}>
        <DialogContent className='sm:max-w-2xl'>
          <DialogHeader>
            <DialogTitle>Chi tiết job</DialogTitle>
            <DialogDescription className='font-mono text-xs'>{lookup}</DialogDescription>
          </DialogHeader>
          {job.error && <p className='text-destructive text-sm'>{job.error.message}</p>}
          {job.isLoading && <p className='text-muted-foreground text-sm'>Đang tải…</p>}
          {job.data && <CodeBlock label='job.json' code={JSON.stringify(job.data, null, 2)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
