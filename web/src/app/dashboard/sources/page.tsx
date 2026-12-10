'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { DataTable } from '@/components/data-table/data-table';
import { FilterSelect } from '@/components/data-table/filter-select';
import { useListParams } from '@/hooks/use-list-params';
import { Badge } from '@/components/ui/badge';
import { FormField, splitList } from '@/components/admin/form-field';
import { PageHeader } from '@/components/admin/page-header';
import { SecretDialog } from '@/components/admin/secret-dialog';
import { StatusBadge } from '@/components/admin/status-badge';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { api, type Paginated, type Source } from '@/lib/api';
import { formatDate, formatNumber } from '@/lib/format';

export default function SourcesPage() {
  const qc = useQueryClient();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [created, setCreated] = useState<{ sourceId: string; secret: string } | null>(null);
  const list = useListParams({ filterKeys: ['status'] });
  const sources = useQuery({
    queryKey: ['sources', list.query],
    queryFn: () => api<Paginated<Source>>(`sources?${list.query}`),
    placeholderData: (prev) => prev
  });
  const create = useMutation({
    mutationFn: (body: { sourceId: string; name: string; allowedTypes: string[] }) =>
      api<Source & { secret: string }>('sources', { method: 'POST', body }),
    onSuccess: (r) => {
      setOpen(false);
      setCreated({ sourceId: r.sourceId, secret: r.secret });
    },
    onError: (e) => toast.error(e.message),
    onSettled: () => qc.invalidateQueries({ queryKey: ['sources'] })
  });

  const addButton = (
    <Button onClick={() => setOpen(true)}>
      <Icons.add />
      Thêm nguồn
    </Button>
  );

  return (
    <>
      <PageHeader
        icon={Icons.plug}
        title='Nguồn dữ liệu'
        description='Mỗi hệ thống gửi bài sang platform (CMS, website, ERP…) là một nguồn, có khóa ký riêng. Bài được gửi một lần và dùng chung cho mọi chatbot.'
        actions={addButton}
      />
      <DataTable
        list={list}
        data={sources.data?.data}
        meta={sources.data?.meta}
        loading={sources.isLoading}
        error={sources.error}
        rowKey={(s) => s.sourceId}
        onRowClick={(s) => router.push(`/dashboard/sources/${encodeURIComponent(s.sourceId)}`)}
        searchPlaceholder='Tìm tên hoặc mã nguồn…'
        filters={
          <FilterSelect
            label='Mọi trạng thái'
            items={[
              { value: 'active', label: 'Hoạt động' },
              { value: 'disabled', label: 'Đang tắt' }
            ]}
            value={list.filters.status}
            onChange={(status) => list.set({ status })}
          />
        }
        empty={{
          icon: Icons.plug,
          title: 'Chưa có nguồn nào',
          description: 'Tạo nguồn đầu tiên để nhận khóa và tài liệu tích hợp cho hệ thống gửi bài.',
          action: addButton
        }}
        columns={[
          {
            id: 'name',
            header: 'Nguồn',
            sortKey: 'name',
            hideable: false,
            cell: (s) => (
              <div className='grid'>
                <span className='font-medium'>{s.name}</span>
                <span className='text-muted-foreground font-mono text-xs'>{s.sourceId}</span>
              </div>
            )
          },
          {
            id: 'types',
            header: 'Loại nội dung',
            cell: (s) =>
              s.allowedTypes?.length ? (
                <div className='flex flex-wrap gap-1'>
                  {s.allowedTypes.map((t) => (
                    <Badge key={t} variant='outline' className='font-mono'>
                      {t}
                    </Badge>
                  ))}
                </div>
              ) : (
                <span className='text-muted-foreground'>Mọi loại</span>
              )
          },
          { id: 'articles', header: 'Số bài', sortKey: 'articles', align: 'right', cell: (s) => formatNumber(s.articleCount) },
          { id: 'status', header: 'Trạng thái', cell: (s) => <StatusBadge status={s.status} /> },
          { id: 'created', header: 'Ngày tạo', sortKey: 'createdAt', cell: (s) => <span className='text-muted-foreground'>{formatDate(s.createdAt)}</span> },
          {
            id: 'actions',
            header: '',
            hideable: false,
            align: 'right',
            cell: (s) => (
              <Button size='sm' variant='ghost' nativeButton={false} render={<Link href={`/dashboard/sources/${encodeURIComponent(s.sourceId)}`} />}>
                Chi tiết
                <Icons.chevronRight />
              </Button>
            )
          }
        ]}
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <form
            className='grid gap-5'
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
              <DialogTitle>Thêm nguồn dữ liệu</DialogTitle>
              <DialogDescription>Sau khi tạo, bạn nhận secret để hệ thống nguồn ký request.</DialogDescription>
            </DialogHeader>
            <FormField label='Tên hiển thị' htmlFor='name'>
              <Input id='name' name='name' placeholder='Blog GST' required />
            </FormField>
            <FormField label='Mã nguồn' htmlFor='sourceId' hint='Chữ thường, số, dấu gạch. Dùng trong header X-Source-Id, không đổi được sau khi tạo.'>
              <Input id='sourceId' name='sourceId' placeholder='gst-cms' required pattern='[a-z0-9][a-z0-9_\-]{1,99}' className='font-mono' />
            </FormField>
            <FormField label='Loại nội dung được phép' htmlFor='allowedTypes' optional hint='Cách nhau bằng dấu phẩy. Để trống là cho phép mọi loại.'>
              <Input id='allowedTypes' name='allowedTypes' placeholder='article, product' />
            </FormField>
            <DialogFooter>
              <Button type='button' variant='outline' onClick={() => setOpen(false)}>Hủy</Button>
              <Button type='submit' disabled={create.isPending}>Tạo nguồn</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <SecretDialog
        title='Đã tạo nguồn'
        description='Secret HMAC dùng để ký mọi request từ hệ thống nguồn.'
        value={created?.secret ?? null}
        onClose={() => {
          const id = created?.sourceId;
          setCreated(null);
          if (id) router.push(`/dashboard/sources/${encodeURIComponent(id)}`);
        }}
        extra={<p className='text-muted-foreground text-sm'>Bấm “Tôi đã lưu” để mở trang tài liệu tích hợp của nguồn này. Bạn có thể xem lại secret ở đó.</p>}
      />
    </>
  );
}
