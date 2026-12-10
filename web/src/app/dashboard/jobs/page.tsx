'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { PageHeader } from '@/components/admin/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/components/ui/table';
import { api, formatDate, type FailedJob } from '@/lib/api';

export default function JobsPage() {
  const [lookup, setLookup] = useState('');
  const failed = useQuery({ queryKey: ['jobs-failed'], queryFn: () => api<FailedJob[]>('jobs-failed') });
  const job = useQuery({
    queryKey: ['job', lookup],
    queryFn: () => api<Record<string, unknown>>(`jobs/${lookup}`),
    enabled: !!lookup,
    retry: false
  });

  return (
    <>
      <PageHeader title='Job lỗi' description='100 job xử lý lỗi gần nhất. Reindex ở trang Tổng quan sẽ chạy lại các bài lỗi.' />
      <Card>
        <CardHeader>
          <CardTitle>Tra cứu job</CardTitle>
        </CardHeader>
        <CardContent className='grid gap-3'>
          <form
            className='flex gap-2'
            onSubmit={(e) => {
              e.preventDefault();
              setLookup(String(new FormData(e.currentTarget).get('id')).trim());
            }}
          >
            <Input name='id' placeholder='Mã job (UUID)' className='max-w-md font-mono' />
            <Button type='submit' variant='outline'>Xem</Button>
          </form>
          {job.error && <p className='text-destructive text-sm'>{job.error.message}</p>}
          {job.data && (
            <pre className='bg-muted overflow-x-auto rounded-md p-3 text-xs'>{JSON.stringify(job.data, null, 2)}</pre>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Thời gian</TableHead>
                <TableHead>Nguồn</TableHead>
                <TableHead>Mã bài</TableHead>
                <TableHead className='text-right'>Lần thử</TableHead>
                <TableHead>Lỗi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {failed.data?.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className='text-muted-foreground text-center'>Không có job lỗi</TableCell>
                </TableRow>
              )}
              {failed.data?.map((j) => (
                <TableRow key={j.id} className='cursor-pointer' onClick={() => setLookup(j.id)}>
                  <TableCell className='whitespace-nowrap'>{formatDate(j.created_at)}</TableCell>
                  <TableCell>{j.source_id}</TableCell>
                  <TableCell className='font-mono text-xs'>{j.external_id}</TableCell>
                  <TableCell className='text-right tabular-nums'>{j.attempts}</TableCell>
                  <TableCell className='max-w-md truncate' title={j.error_message ?? ''}>{j.error_message}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {failed.error && <p className='text-destructive mt-2 text-sm'>{failed.error.message}</p>}
        </CardContent>
      </Card>
    </>
  );
}
