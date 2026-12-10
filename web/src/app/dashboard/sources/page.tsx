'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/admin/page-header';
import { SecretDialog } from '@/components/admin/secret-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/components/ui/table';
import { api, formatDate, type Source } from '@/lib/api';

const splitList = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);

export default function SourcesPage() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const sources = useQuery({ queryKey: ['sources'], queryFn: () => api<Source[]>('sources') });
  const create = useMutation({
    mutationFn: (body: { sourceId: string; name: string; allowedTypes: string[] }) =>
      api<Source & { secret: string }>('sources', { method: 'POST', body }),
    onSuccess: (r) => {
      setOpen(false);
      setSecret(r.secret);
    },
    onError: (e) => toast.error(e.message),
    onSettled: () => qc.invalidateQueries({ queryKey: ['sources'] })
  });

  return (
    <>
      <PageHeader
        title='Nguồn dữ liệu'
        description='Mỗi hệ thống đẩy bài vào platform là một nguồn, có secret HMAC riêng.'
        action={<Button onClick={() => setOpen(true)}>Thêm nguồn</Button>}
      />
      <Card>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Mã nguồn</TableHead>
                <TableHead>Tên</TableHead>
                <TableHead>Loại được phép</TableHead>
                <TableHead>Trạng thái</TableHead>
                <TableHead>Ngày tạo</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {sources.isLoading && (
                <TableRow>
                  <TableCell colSpan={6} className='text-muted-foreground text-center'>Đang tải…</TableCell>
                </TableRow>
              )}
              {sources.data?.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className='text-muted-foreground text-center'>Chưa có nguồn nào</TableCell>
                </TableRow>
              )}
              {sources.data?.map((s) => (
                <TableRow key={s.sourceId}>
                  <TableCell className='font-mono text-sm'>{s.sourceId}</TableCell>
                  <TableCell>{s.name}</TableCell>
                  <TableCell>{s.allowedTypes?.join(', ') || 'Tất cả'}</TableCell>
                  <TableCell>
                    <Badge variant={s.status === 'active' ? 'secondary' : 'outline'}>{s.status}</Badge>
                  </TableCell>
                  <TableCell>{formatDate(s.createdAt)}</TableCell>
                  <TableCell className='text-right'>
                    <Button size='sm' variant='outline' nativeButton={false} render={<Link href={`/dashboard/sources/${encodeURIComponent(s.sourceId)}`} />}>
                      Key và tài liệu
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {sources.error && <p className='text-destructive mt-2 text-sm'>{sources.error.message}</p>}
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <form
            className='grid gap-4'
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              create.mutate({
                sourceId: String(f.get('sourceId')).trim(),
                name: String(f.get('name')).trim(),
                allowedTypes: splitList(String(f.get('allowedTypes')))
              });
            }}
          >
            <DialogHeader>
              <DialogTitle>Thêm nguồn</DialogTitle>
              <DialogDescription>Secret HMAC sẽ hiện một lần sau khi tạo.</DialogDescription>
            </DialogHeader>
            <div className='grid gap-2'>
              <Label htmlFor='sourceId'>Mã nguồn</Label>
              <Input id='sourceId' name='sourceId' placeholder='blog' required pattern='[a-z0-9][a-z0-9_\-]{1,99}' />
              <p className='text-muted-foreground text-xs'>Chữ thường, số, gạch ngang, gạch dưới. Không đổi được sau khi tạo.</p>
            </div>
            <div className='grid gap-2'>
              <Label htmlFor='name'>Tên</Label>
              <Input id='name' name='name' placeholder='Blog GST' required />
            </div>
            <div className='grid gap-2'>
              <Label htmlFor='allowedTypes'>Loại được phép</Label>
              <Input id='allowedTypes' name='allowedTypes' placeholder='article, product' />
              <p className='text-muted-foreground text-xs'>Cách nhau bằng dấu phẩy. Để trống là cho phép mọi loại.</p>
            </div>
            <DialogFooter>
              <Button type='button' variant='outline' onClick={() => setOpen(false)}>Hủy</Button>
              <Button type='submit' disabled={create.isPending}>Tạo</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <SecretDialog
        title='Secret HMAC của nguồn'
        value={secret}
        onClose={() => setSecret(null)}
        extra={<p className='text-muted-foreground text-sm'>Xem lại secret và tài liệu tích hợp ở nút Key và tài liệu của nguồn.</p>}
      />
    </>
  );
}
