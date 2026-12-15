'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { useConfirm } from '@/components/admin/confirm';
import { FormField } from '@/components/admin/form-field';
import { PageHeader } from '@/components/admin/page-header';
import { StatusBadge } from '@/components/admin/status-badge';
import { DataTable } from '@/components/data-table/data-table';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { LoadingButton } from '@/components/ui/loading-button';
import { useListParams } from '@/hooks/use-list-params';
import { useMe } from '@/hooks/use-me';
import { api, type Paginated, type Tenant, type TenantKind, type TenantResources } from '@/lib/api';
import { formatRelative } from '@/lib/format';

/** Doanh nghiệp (tenant): mỗi doanh nghiệp có tài khoản, nguồn dữ liệu và chatbot riêng, không thấy dữ liệu của nhau. */
export default function TenantsPage() {
  const me = useMe().data;
  const [editing, setEditing] = useState<Tenant | 'new' | null>(null);
  const [assigning, setAssigning] = useState<Tenant | null>(null);
  const list = useListParams({ filterKeys: [], prefix: 'tn_' });
  const rows = useQuery({ queryKey: ['tenants', 'list', list.query], queryFn: () => api<Paginated<Tenant>>(`tenants?${list.query}`), placeholderData: (prev) => prev });
  if (me && (me.role !== 'admin' || me.tenantId)) return <p className='text-muted-foreground text-sm'>Chỉ quản trị viên nền tảng mới xem được trang này.</p>;

  return (
    <>
      <PageHeader
        icon={Icons.building}
        title='Doanh nghiệp'
        description='Mỗi doanh nghiệp có tài khoản, nguồn dữ liệu và chatbot riêng và không thấy dữ liệu của nhau. Tạo doanh nghiệp, gán chatbot và nguồn cho họ, rồi tạo tài khoản thuộc doanh nghiệp đó ở trang Người dùng.'
        actions={
          <Button onClick={() => setEditing('new')}>
            <Icons.add /> Thêm doanh nghiệp
          </Button>
        }
      />
      <DataTable
        list={list}
        data={rows.data?.data}
        meta={rows.data?.meta}
        loading={rows.isLoading}
        error={rows.error}
        rowKey={(r) => r.id}
        onRowClick={setEditing}
        searchPlaceholder='Tìm doanh nghiệp…'
        empty={{ icon: Icons.building, title: 'Chưa có doanh nghiệp nào', description: 'Dữ liệu hiện có chưa thuộc doanh nghiệp nào (chỉ quản trị nền tảng thấy). Tạo doanh nghiệp rồi gán chatbot và nguồn cho họ.' }}
        columns={[
          {
            id: 'name',
            header: 'Doanh nghiệp',
            hideable: false,
            sortKey: 'name',
            cell: (r) => (
              <div className='grid'>
                <span className='font-medium'>{r.name}</span>
                {r.kind === 'individual' && <span className='text-muted-foreground text-xs'>Cá nhân</span>}
                {r.taxCode && <span className='text-muted-foreground text-xs'>MST {r.taxCode}</span>}
              </div>
            )
          },
          {
            id: 'contact',
            header: 'Liên hệ',
            cell: (r) =>
              r.contactName || r.phone || r.email ? (
                <div className='grid'>
                  {r.contactName && <span>{r.contactName}</span>}
                  <span className='text-muted-foreground text-xs'>{[r.phone, r.email].filter(Boolean).join(' · ')}</span>
                </div>
              ) : (
                <span className='text-muted-foreground'>—</span>
              )
          },
          { id: 'users', header: 'Tài khoản', align: 'right', cell: (r) => r.users },
          { id: 'bots', header: 'Chatbot', align: 'right', cell: (r) => r.collections },
          { id: 'sources', header: 'Nguồn', align: 'right', cell: (r) => r.sources },
          { id: 'active', header: 'Trạng thái', cell: (r) => <StatusBadge label={r.active ? 'Hoạt động' : 'Đã khóa'} tone={r.active ? 'success' : 'neutral'} /> },
          { id: 'created', header: 'Tạo lúc', sortKey: 'createdAt', align: 'right', cell: (r) => <span className='text-muted-foreground'>{formatRelative(r.createdAt)}</span> }
        ]}
      />
      <TenantDialog target={editing} onClose={() => setEditing(null)} onAssign={(t) => { setEditing(null); setAssigning(t); }} />
      <AssignDialog tenant={assigning} onClose={() => setAssigning(null)} />
    </>
  );
}

function TenantDialog({ target, onClose, onAssign }: { target: Tenant | 'new' | null; onClose: () => void; onAssign: (t: Tenant) => void }) {
  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className='max-h-[90vh] overflow-y-auto sm:max-w-lg'>{target && <TenantForm key={target === 'new' ? 'new' : target.id} target={target} onClose={onClose} onAssign={onAssign} />}</DialogContent>
    </Dialog>
  );
}

function TenantForm({ target, onClose, onAssign }: { target: Tenant | 'new'; onClose: () => void; onAssign: (t: Tenant) => void }) {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const t = target === 'new' ? null : target;
  const [kind, setKind] = useState<TenantKind>(t?.kind ?? 'company');
  const person = kind === 'individual';
  const [name, setName] = useState(t?.name ?? '');
  const [info, setInfo] = useState({ taxCode: t?.taxCode ?? '', address: t?.address ?? '', phone: t?.phone ?? '', email: t?.email ?? '', website: t?.website ?? '', contactName: t?.contactName ?? '', note: t?.note ?? '' });
  const set = (k: keyof typeof info) => (e: { target: { value: string } }) => setInfo((v) => ({ ...v, [k]: e.target.value }));
  const [active, setActive] = useState(t?.active ?? true);
  const [adminUser, setAdminUser] = useState('');
  const [adminPass, setAdminPass] = useState('');
  const done = (msg: string) => {
    toast.success(msg);
    qc.invalidateQueries({ queryKey: ['tenants'] });
    onClose();
  };
  const save = useMutation({
    mutationFn: () => (t ? api(`tenants/${t.id}`, { method: 'PUT', body: { name: name.trim(), kind, active, ...info } }) : api('tenants', { method: 'POST', body: { name: name.trim(), kind, ...info, ...(adminUser.trim() ? { admin: { username: adminUser.trim(), password: adminPass } } : {}) } })),
    onSuccess: () => done(t ? 'Đã lưu.' : 'Đã tạo doanh nghiệp.'),
    onError: (e: Error) => toast.error(e.message)
  });
  const remove = useMutation({
    mutationFn: () => api(`tenants/${t!.id}`, { method: 'DELETE' }),
    onSuccess: () => done('Đã xóa doanh nghiệp.'),
    onError: (e: Error) => toast.error(e.message)
  });

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t ? t.name : 'Thêm doanh nghiệp'}</DialogTitle>
        <DialogDescription>{t ? 'Khóa doanh nghiệp thì mọi tài khoản của họ bị đăng xuất và không đăng nhập được.' : 'Sau khi tạo, gán chatbot và nguồn dữ liệu cho doanh nghiệp.'}</DialogDescription>
      </DialogHeader>
      <div className='grid gap-4'>
        <div className='inline-flex w-fit rounded-md border p-0.5 text-sm'>
          {(['company', 'individual'] as const).map((k) => (
            <button key={k} type='button' onClick={() => setKind(k)} className={`rounded px-3 py-1 ${kind === k ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'}`}>
              {k === 'company' ? 'Doanh nghiệp' : 'Cá nhân'}
            </button>
          ))}
        </div>
        <FormField label={person ? 'Họ và tên' : 'Tên doanh nghiệp'} htmlFor='tn-name'>
          <Input id='tn-name' value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
        </FormField>
        <div className='grid gap-4 sm:grid-cols-2'>
          <FormField label={person ? 'Mã số thuế cá nhân' : 'Mã số thuế'} htmlFor='tn-tax'>
            <Input id='tn-tax' value={info.taxCode} maxLength={20} className='font-mono' onChange={set('taxCode')} />
          </FormField>
          {!person && (
            <FormField label='Website' htmlFor='tn-web'>
              <Input id='tn-web' value={info.website} maxLength={200} placeholder='https://' onChange={set('website')} />
            </FormField>
          )}
        </div>
        <FormField label='Địa chỉ' htmlFor='tn-addr'>
          <Input id='tn-addr' value={info.address} maxLength={255} onChange={set('address')} />
        </FormField>
        <div className={`grid gap-4 ${person ? 'sm:grid-cols-2' : 'sm:grid-cols-3'}`}>
          {!person && (
            <FormField label='Người liên hệ' htmlFor='tn-contact'>
              <Input id='tn-contact' value={info.contactName} maxLength={120} onChange={set('contactName')} />
            </FormField>
          )}
          <FormField label='Điện thoại' htmlFor='tn-phone'>
            <Input id='tn-phone' value={info.phone} maxLength={30} onChange={set('phone')} />
          </FormField>
          <FormField label='Email' htmlFor='tn-email'>
            <Input id='tn-email' type='email' value={info.email} maxLength={120} onChange={set('email')} />
          </FormField>
        </div>
        <FormField label='Ghi chú' htmlFor='tn-note'>
          <textarea id='tn-note' value={info.note} maxLength={2000} rows={2} onChange={set('note')} className='border-input bg-background w-full rounded-md border px-3 py-2 text-sm' />
        </FormField>
        {!t && (
          <div className='grid gap-3 rounded-md border border-dashed p-3'>
            <p className='text-sm font-medium'>Admin đầu tiên <span className='text-muted-foreground font-normal'>(tùy chọn)</span></p>
            <p className='text-muted-foreground text-xs'>Admin công ty có đầy đủ quyền trong công ty và tự tạo tài khoản cho nhân viên của họ. Có thể bỏ trống rồi tạo sau ở trang Người dùng.</p>
            <FormField label='Tên đăng nhập' htmlFor='tn-admin-user'>
              <Input id='tn-admin-user' value={adminUser} onChange={(e) => setAdminUser(e.target.value)} autoComplete='off' maxLength={50} />
            </FormField>
            <FormField label='Mật khẩu' htmlFor='tn-admin-pass' hint='Tối thiểu 8 ký tự. Gửi cho họ qua kênh riêng và nhắc đổi mật khẩu.'>
              <Input id='tn-admin-pass' type='password' value={adminPass} onChange={(e) => setAdminPass(e.target.value)} autoComplete='new-password' />
            </FormField>
          </div>
        )}
        {t && (
          <label className='flex items-center gap-2 text-sm'>
            <input type='checkbox' checked={active} onChange={(e) => setActive(e.target.checked)} className='size-4' />
            Đang hoạt động
          </label>
        )}
        {t && (
          <Button variant='outline' onClick={() => onAssign(t)}>
            Gán chatbot và nguồn dữ liệu…
          </Button>
        )}
      </div>
      <DialogFooter className='gap-2 sm:justify-between'>
        {t ? (
          <Button
            variant='ghost'
            className='text-destructive'
            disabled={remove.isPending}
            onClick={async () => {
              if (await confirm({ title: `Xóa ${t.name}?`, description: 'Chỉ xóa được khi doanh nghiệp không còn tài khoản, chatbot, nguồn hay file nào.', confirmLabel: 'Xóa', destructive: true })) remove.mutate();
            }}
          >
            <Icons.trash /> Xóa
          </Button>
        ) : (
          <span />
        )}
        <LoadingButton loading={save.isPending} disabled={!name.trim() || (!t && !!adminUser.trim() && adminPass.length < 8)} onClick={() => save.mutate()}>
          {t ? 'Lưu' : 'Tạo'}
        </LoadingButton>
      </DialogFooter>
    </>
  );
}

/** Chọn chatbot và nguồn thuộc doanh nghiệp. Mục đang thuộc doanh nghiệp khác được ghi chú và chuyển sang khi lưu. */
function AssignDialog({ tenant, onClose }: { tenant: Tenant | null; onClose: () => void }) {
  return (
    <Dialog open={!!tenant} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className='max-h-[90vh] overflow-y-auto sm:max-w-xl'>{tenant && <AssignForm key={tenant.id} tenant={tenant} onClose={onClose} />}</DialogContent>
    </Dialog>
  );
}

function AssignForm({ tenant, onClose }: { tenant: Tenant; onClose: () => void }) {
  const qc = useQueryClient();
  const res = useQuery({ queryKey: ['tenants', 'resources'], queryFn: () => api<TenantResources>('tenants/resources') });
  const tenants = useQuery({ queryKey: ['tenants', 'all'], queryFn: () => api<Paginated<Tenant>>('tenants?limit=100'), select: (r) => r.data });
  const [bots, setBots] = useState<Set<string> | null>(null);
  const [srcs, setSrcs] = useState<Set<string> | null>(null);
  const ownerName = (id: string | null) => (id && id !== tenant.id ? (tenants.data?.find((t) => t.id === id)?.name ?? 'doanh nghiệp khác') : null);
  const chosenBots = bots ?? new Set((res.data?.collections ?? []).filter((c) => c.tenantId === tenant.id).map((c) => c.slug));
  const chosenSrcs = srcs ?? new Set((res.data?.sources ?? []).filter((s) => s.tenantId === tenant.id).map((s) => s.sourceId));
  const toggle = (set: Set<string>, v: string, on: boolean) => {
    const n = new Set(set);
    if (on) n.add(v);
    else n.delete(v);
    return n;
  };

  const save = useMutation({
    mutationFn: async () => {
      const r = res.data!;
      // Chỉ gửi phần thay đổi: mục vừa chọn thì gán cho doanh nghiệp này, mục vừa bỏ chọn thì trả về nền tảng.
      const was = (list: { tenantId: string | null }[], i: number) => list[i].tenantId === tenant.id;
      const addBots = r.collections.filter((c, i) => chosenBots.has(c.slug) && !was(r.collections, i)).map((c) => c.slug);
      const dropBots = r.collections.filter((c, i) => !chosenBots.has(c.slug) && was(r.collections, i)).map((c) => c.slug);
      const addSrcs = r.sources.filter((s, i) => chosenSrcs.has(s.sourceId) && !was(r.sources, i)).map((s) => s.sourceId);
      const dropSrcs = r.sources.filter((s, i) => !chosenSrcs.has(s.sourceId) && was(r.sources, i)).map((s) => s.sourceId);
      if (addBots.length || addSrcs.length) await api('tenants/assign', { method: 'PUT', body: { tenantId: tenant.id, collections: addBots, sources: addSrcs } });
      if (dropBots.length || dropSrcs.length) await api('tenants/assign', { method: 'PUT', body: { tenantId: null, collections: dropBots, sources: dropSrcs } });
    },
    onSuccess: () => {
      toast.success('Đã cập nhật.');
      qc.invalidateQueries({ queryKey: ['tenants'] });
      qc.invalidateQueries({ queryKey: ['collections'] });
      qc.invalidateQueries({ queryKey: ['sources'] });
      onClose();
    },
    onError: (e: Error) => toast.error(e.message)
  });

  return (
    <>
      <DialogHeader>
        <DialogTitle>Gán cho {tenant.name}</DialogTitle>
        <DialogDescription>
          Chatbot của doanh nghiệp chỉ đọc được dữ liệu của các nguồn thuộc doanh nghiệp đó. Gán chatbot mà không gán nguồn thì chatbot sẽ không tìm thấy gì. Bỏ chọn một mục sẽ trả nó về nền tảng.
        </DialogDescription>
      </DialogHeader>
      {res.isLoading && <p className='text-muted-foreground text-sm'>Đang tải…</p>}
      {res.data && (
        <div className='grid gap-5'>
          <fieldset className='grid gap-1'>
            <legend className='mb-1 text-sm font-medium'>Chatbot</legend>
            {res.data.collections.length === 0 && <p className='text-muted-foreground text-xs'>Chưa có chatbot nào.</p>}
            {res.data.collections.map((c) => (
              <label key={c.slug} className='flex items-center gap-2 text-sm'>
                <input type='checkbox' className='size-4' checked={chosenBots.has(c.slug)} onChange={(e) => setBots(toggle(chosenBots, c.slug, e.target.checked))} />
                {c.name} <span className='text-muted-foreground font-mono text-xs'>{c.slug}</span>
                {ownerName(c.tenantId) && <span className='text-warning text-xs'>đang thuộc {ownerName(c.tenantId)}</span>}
              </label>
            ))}
          </fieldset>
          <fieldset className='grid gap-1'>
            <legend className='mb-1 text-sm font-medium'>Nguồn dữ liệu</legend>
            {res.data.sources.length === 0 && <p className='text-muted-foreground text-xs'>Chưa có nguồn nào.</p>}
            {res.data.sources.map((s) => (
              <label key={s.sourceId} className='flex items-center gap-2 text-sm'>
                <input type='checkbox' className='size-4' checked={chosenSrcs.has(s.sourceId)} onChange={(e) => setSrcs(toggle(chosenSrcs, s.sourceId, e.target.checked))} />
                {s.name} <span className='text-muted-foreground font-mono text-xs'>{s.sourceId}</span>
                {ownerName(s.tenantId) && <span className='text-warning text-xs'>đang thuộc {ownerName(s.tenantId)}</span>}
              </label>
            ))}
          </fieldset>
        </div>
      )}
      <DialogFooter>
        <LoadingButton loading={save.isPending} disabled={!res.data} onClick={() => save.mutate()}>
          Lưu
        </LoadingButton>
      </DialogFooter>
    </>
  );
}
