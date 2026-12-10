'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { PageHeader } from '@/components/admin/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/components/ui/table';
import { api, formatDate, type StatusCount, type Status } from '@/lib/api';

function total(list: StatusCount[], status?: string) {
  return list.filter((s) => !status || s.status === status).reduce((n, s) => n + s.count, 0);
}

export default function OverviewPage() {
  const qc = useQueryClient();
  const status = useQuery({
    queryKey: ['status'],
    queryFn: () => api<Status>('status'),
    refetchInterval: 15_000
  });
  const reindex = useMutation({
    mutationFn: () => api<{ queued: number }>('reindex', { method: 'POST' }),
    onSuccess: (r) => toast.success(`Đã xếp ${r.queued} bài vào hàng đợi`),
    onError: (e) => toast.error(e.message),
    onSettled: () => qc.invalidateQueries({ queryKey: ['status'] })
  });
  const data = status.data;

  const stats = data
    ? [
        { label: 'Bài viết', value: total(data.articles), hint: `${total(data.articles, 'indexed')} đã index` },
        { label: 'Bài lỗi', value: total(data.articles, 'failed'), hint: 'cần xem lại hoặc reindex' },
        { label: 'Job đang chờ', value: total(data.jobs, 'pending') + total(data.jobs, 'processing'), hint: 'pending + processing' },
        { label: 'Job lỗi', value: total(data.jobs, 'failed'), hint: 'xem trang Job lỗi' }
      ]
    : [];

  return (
    <>
      <PageHeader
        title='Tổng quan'
        description='Tình trạng dữ liệu và hàng đợi xử lý, tự làm mới mỗi 15 giây.'
        action={
          <Button variant='outline' disabled={reindex.isPending} onClick={() => reindex.mutate()}>
            {reindex.isPending ? 'Đang xếp hàng…' : 'Reindex bài cũ và bài lỗi'}
          </Button>
        }
      />
      {status.error && <p className='text-destructive text-sm'>{status.error.message}</p>}
      <div className='grid gap-4 sm:grid-cols-2 lg:grid-cols-4'>
        {status.isLoading
          ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className='h-28' />)
          : stats.map((s) => (
              <Card key={s.label}>
                <CardHeader>
                  <CardDescription>{s.label}</CardDescription>
                  <CardTitle className='text-3xl tabular-nums'>{s.value.toLocaleString('vi-VN')}</CardTitle>
                </CardHeader>
                <CardContent className='text-muted-foreground text-xs'>{s.hint}</CardContent>
              </Card>
            ))}
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Theo nguồn</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nguồn</TableHead>
                <TableHead>Trạng thái</TableHead>
                <TableHead className='text-right'>Số bài</TableHead>
                <TableHead>Cập nhật gần nhất</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data?.perSource.length === 0 && (
                <TableRow>
                  <TableCell colSpan={4} className='text-muted-foreground text-center'>
                    Chưa có dữ liệu
                  </TableCell>
                </TableRow>
              )}
              {data?.perSource.map((r) => (
                <TableRow key={`${r.sourceId}-${r.status}`}>
                  <TableCell className='font-medium'>{r.sourceId}</TableCell>
                  <TableCell>
                    <Badge variant={r.status === 'failed' ? 'destructive' : 'secondary'}>{r.status}</Badge>
                  </TableCell>
                  <TableCell className='text-right tabular-nums'>{r.count}</TableCell>
                  <TableCell>{formatDate(r.lastUpdated)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </>
  );
}
