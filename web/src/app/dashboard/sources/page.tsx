'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { DataTable } from '@/components/data-table/data-table';
import { FilterSelect } from '@/components/data-table/filter-select';
import { useListParams } from '@/hooks/use-list-params';
import { FormField } from '@/components/admin/form-field';
import { PageHeader } from '@/components/admin/page-header';
import { SecretDialog } from '@/components/admin/secret-dialog';
import { RowActions } from '@/components/admin/row-actions';
import { StatusBadge } from '@/components/admin/status-badge';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { api, type Paginated, type Source } from '@/lib/api';
import { formatBytes, formatDate, formatNumber } from '@/lib/format';
import { SLUG_PATTERN, slugify } from '@/lib/slug';

export default function SourcesPage() {
  const qc = useQueryClient();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [created, setCreated] = useState<{ sourceId: string; secret: string } | null>(null);
  const [deleting, setDeleting] = useState<Source | null>(null);
  const [deleteText, setDeleteText] = useState('');
  const [editing, setEditing] = useState<Source | null>(null);
  const [editName, setEditName] = useState('');
  const list = useListParams({ filterKeys: ['status'] });
  const sources = useQuery({
    queryKey: ['sources', list.query],
    queryFn: () => api<Paginated<Source>>(`sources?${list.query}`),
    placeholderData: (prev) => prev
  });
  const create = useMutation({
    mutationFn: (body: { sourceId: string; name: string }) =>
      api<Source & { secret: string }>('sources', { method: 'POST', body }),
    onSuccess: (r) => {
      setOpen(false);
      setCreated({ sourceId: r.sourceId, secret: r.secret });
    },
    onError: (e) => toast.error(e.message),
    onSettled: () => qc.invalidateQueries({ queryKey: ['sources'] })
  });
  const changeStatus = useMutation({
    mutationFn: (s: Source) => api(`sources/${encodeURIComponent(s.sourceId)}/status`, { method: 'PUT', body: { status: s.status === 'active' ? 'disabled' : 'active' } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['sources'] }),
    onError: (e) => toast.error(e.message)
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`sources/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: () => { setDeleting(null); setDeleteText(''); toast.success('Đã xóa nguồn'); qc.invalidateQueries({ queryKey: ['sources'] }); },
    onError: (e) => toast.error(e.message)
  });
  const rename = useMutation({
    mutationFn: (source: Source) => api(`sources/${encodeURIComponent(source.sourceId)}`, { method: 'PUT', body: { name: editName.trim() } }),
    onSuccess: () => { setEditing(null); toast.success('Đã cập nhật tên nguồn'); qc.invalidateQueries({ queryKey: ['sources'] }); },
    onError: (e) => toast.error(e.message)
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
            header: 'Tên nguồn',
            sortKey: 'name',
            hideable: false,
            cell: (s) => <Link className='font-medium hover:underline' href={`/dashboard/sources/${encodeURIComponent(s.sourceId)}`} onClick={(e) => e.stopPropagation()}>{s.name}</Link>
          },
          { id: 'sourceId', header: 'Mã nguồn', sortKey: 'sourceId', cell: (s) => <span>{s.sourceId}</span> },
          { id: 'articles', header: 'Số bài', sortKey: 'articles', align: 'right', cell: (s) => formatNumber(s.articleCount) },
          { id: 'size', header: 'Dung lượng', sortKey: 'size', align: 'right', cell: (s) => (s.storageLimitBytes ? `${formatBytes(s.sizeBytes)} / ${formatBytes(s.storageLimitBytes)}` : formatBytes(s.sizeBytes)) },
          { id: 'status', header: 'Trạng thái', cell: (s) => <StatusBadge status={s.status} /> },
          { id: 'created', header: 'Ngày tạo', sortKey: 'createdAt', cell: (s) => <span className='text-muted-foreground'>{formatDate(s.createdAt)}</span> },
          {
            id: 'actions',
            header: '',
            hideable: false,
            align: 'right',
            cell: (s) => <RowActions actions={[
              { label: 'Chi tiết', icon: Icons.chevronRight, onClick: () => router.push(`/dashboard/sources/${encodeURIComponent(s.sourceId)}`) },
              { label: 'Sửa', icon: Icons.edit, onClick: () => { setEditName(s.name); setEditing(s); } },
              { label: s.status === 'active' ? 'Ngừng hoạt động' : 'Kích hoạt', onClick: () => changeStatus.mutate(s) },
              'separator',
              { label: 'Xóa nguồn', icon: Icons.trash, destructive: true, onClick: () => { setDeleteText(''); setDeleting(s); } }
            ]} />
          }
        ]}
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className='gap-0 p-0 sm:max-w-lg'>
          {open && <SourceForm pending={create.isPending} onCancel={() => setOpen(false)} onSubmit={(body) => create.mutate(body)} />}
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleting} onOpenChange={(value) => !value && setDeleting(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Xóa nguồn dữ liệu</DialogTitle><DialogDescription>Nhập chính xác mã nguồn <b>{deleting?.sourceId}</b> để xác nhận.</DialogDescription></DialogHeader>
          <Input value={deleteText} onChange={(e) => setDeleteText(e.target.value)} placeholder={deleting?.sourceId} />
          <DialogFooter><Button variant='outline' onClick={() => setDeleting(null)}>Hủy</Button><Button variant='destructive' disabled={!deleting || deleteText !== deleting.sourceId || remove.isPending} onClick={() => deleting && remove.mutate(deleting.sourceId)}>Xóa nguồn</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!editing} onOpenChange={(value) => !value && setEditing(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Sửa tên nguồn</DialogTitle><DialogDescription>Mã nguồn <b>{editing?.sourceId}</b> không thể thay đổi.</DialogDescription></DialogHeader>
          <Input value={editName} onChange={(e) => setEditName(e.target.value)} autoFocus />
          <DialogFooter><Button variant='outline' onClick={() => setEditing(null)}>Hủy</Button><Button disabled={!editName.trim() || rename.isPending} onClick={() => editing && rename.mutate(editing)}>Lưu</Button></DialogFooter>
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

/** Form thêm nguồn: mã tự tạo theo tên, xem trước header mà hệ thống nguồn sẽ gửi. */
function SourceForm({
  pending,
  onCancel,
  onSubmit
}: {
  pending: boolean;
  onCancel: () => void;
  onSubmit: (body: { sourceId: string; name: string }) => void;
}) {
  const [name, setName] = useState('');
  const [sourceId, setSourceId] = useState('');
  const [touched, setTouched] = useState(false);
  const valid = name.trim() && new RegExp(`^${SLUG_PATTERN}$`).test(sourceId);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) onSubmit({ sourceId, name: name.trim() });
      }}
    >
      <DialogHeader className='flex-row items-center gap-3 border-b p-6 pb-4'>
        <span className='bg-muted text-muted-foreground grid size-10 shrink-0 place-items-center rounded-xl [&>svg]:size-5'>
          <Icons.plug />
        </span>
        <div className='grid gap-0.5 text-left'>
          <DialogTitle>Thêm nguồn dữ liệu</DialogTitle>
          <DialogDescription>Mỗi hệ thống gửi bài sang (CMS, website, ERP…) là một nguồn.</DialogDescription>
        </div>
      </DialogHeader>
      <div className='grid gap-5 px-6 py-5'>
        <FormField label='Tên hiển thị' htmlFor='name'>
          <Input
            id='name'
            autoFocus
            required
            value={name}
            placeholder='Blog GST'
            onChange={(e) => {
              setName(e.target.value);
              if (!touched) setSourceId(slugify(e.target.value));
            }}
          />
        </FormField>
        <FormField label='Mã nguồn' htmlFor='sourceId' hint='Tự tạo theo tên, có thể sửa. Chữ thường, số, dấu gạch; không đổi được sau khi tạo.'>
          <Input
            id='sourceId'
            required
            value={sourceId}
            pattern={SLUG_PATTERN}
            placeholder='gst-cms'
            className='font-mono'
            onChange={(e) => {
              setTouched(true);
              setSourceId(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '-'));
            }}
          />
        </FormField>
        <div className='bg-muted/50 grid gap-2 rounded-xl border p-4 text-sm'>
          <span className='flex items-center gap-2 font-medium'>
            <Icons.key className='size-4' />
            Sau khi tạo
          </span>
          <ol className='text-muted-foreground grid list-decimal gap-1 pl-5 text-xs'>
            <li>Bạn nhận <b className='text-foreground'>secret</b>, chỉ hiện một lần, hãy lưu lại.</li>
            <li>
              Hệ thống nguồn gửi header <code className='bg-background rounded px-1 font-mono'>X-Source-Id: {sourceId || 'gst-cms'}</code> và ký request bằng secret.
            </li>
            <li>Chọn nguồn này trong chatbot để bot đọc bài của nó.</li>
          </ol>
        </div>
      </div>
      <DialogFooter className='m-0 px-6 py-4'>
        <Button type='button' variant='outline' onClick={onCancel}>
          Hủy
        </Button>
        <Button type='submit' disabled={!valid || pending}>
          {pending && <Icons.spinner className='animate-spin' />}
          Tạo nguồn
        </Button>
      </DialogFooter>
    </form>
  );
}
