'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { useConfirm } from '@/components/admin/confirm';
import { FormField } from '@/components/admin/form-field';
import { PageHeader } from '@/components/admin/page-header';
import { RowActions } from '@/components/admin/row-actions';
import { StatusBadge } from '@/components/admin/status-badge';
import { DataTable } from '@/components/data-table/data-table';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { useListParams } from '@/hooks/use-list-params';
import { useMe } from '@/hooks/use-me';
import { api, ROLE_LABEL, type Paginated, type Role, type Tenant, type UserRow } from '@/lib/api';
import { formatRelative } from '@/lib/format';

type Editing = { mode: 'new' } | { mode: 'edit'; user: UserRow } | null;

function UserDialog({ editing, onClose }: { editing: Editing; onClose: () => void }) {
  const qc = useQueryClient();
  const u = editing?.mode === 'edit' ? editing.user : null;
  const me = useMe().data;
  const isPlatform = !!me && !me.tenantId;
  const tenants = useQuery({ queryKey: ['tenants', 'all'], queryFn: () => api<Paginated<Tenant>>('tenants?limit=100'), select: (r) => r.data, enabled: !!editing && isPlatform });
  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => (u ? api(`users/${u.id}`, { method: 'PUT', body }) : api('users', { method: 'POST', body })),
    onSuccess: () => {
      toast.success(u ? 'Đã lưu thay đổi' : 'Đã tạo tài khoản');
      qc.invalidateQueries({ queryKey: ['users'] });
      onClose();
    },
    onError: (e) => toast.error(e.message)
  });

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? '').trim();
    const password = String(f.get('password') ?? '');
    save.mutate({
      ...(u ? {} : { username: text('username') }),
      name: text('name'),
      role: text('role'),
      // Admin công ty không chọn được công ty: server tự gắn tài khoản mới vào công ty của họ.
      ...(isPlatform ? { tenantId: text('tenantId') || null } : {}),
      ...(u ? { active: f.get('active') === 'on' } : {}),
      ...(password ? { password } : {})
    });
  }

  return (
    <Dialog open={!!editing} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>{u ? `Sửa ${u.username}` : 'Thêm người dùng'}</DialogTitle>
          <DialogDescription>Đổi mật khẩu, khóa hoặc đổi vai trò sẽ buộc người đó đăng nhập lại.</DialogDescription>
        </DialogHeader>
        {editing && (
          <form key={u?.id ?? 'new'} onSubmit={submit} className='grid gap-4'>
            {!u && (
              <FormField label='Tên đăng nhập' htmlFor='username' hint='Chữ thường, số, dấu . _ - (3-50 ký tự).'>
                <Input id='username' name='username' autoComplete='off' required />
              </FormField>
            )}
            <FormField label='Tên hiển thị' htmlFor='name'>
              <Input id='name' name='name' defaultValue={u?.name} maxLength={100} />
            </FormField>
            <FormField
              label='Vai trò'
              htmlFor='role'
              hint='Chỉ xem: xem dữ liệu. Biên tập viên: sửa dữ liệu và chatbot. Quản trị viên: thêm cả người dùng, khóa bí mật và xóa.'
            >
              <NativeSelect id='role' name='role' defaultValue={u?.role ?? 'viewer'}>
                {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
                  <NativeSelectOption key={r} value={r}>
                    {ROLE_LABEL[r]}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </FormField>
            {isPlatform && (
            <FormField label='Doanh nghiệp' htmlFor='tenantId' hint='Để trống = quản trị nền tảng (thấy mọi doanh nghiệp). Chọn một doanh nghiệp = chỉ thấy và sửa dữ liệu của doanh nghiệp đó.'>
              <NativeSelect id='tenantId' name='tenantId' defaultValue={u?.tenantId ?? ''}>
                <NativeSelectOption value=''>Quản trị nền tảng</NativeSelectOption>
                {(tenants.data ?? []).map((t) => (
                  <NativeSelectOption key={t.id} value={t.id}>
                    {t.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </FormField>
            )}
            <FormField label={u ? 'Mật khẩu mới' : 'Mật khẩu'} htmlFor='password' optional={!!u} hint='Tối thiểu 8 ký tự.'>
              <Input id='password' name='password' type='password' autoComplete='new-password' minLength={8} required={!u} />
            </FormField>
            {u && (
              <label className='flex items-center gap-2 text-sm'>
                <input type='checkbox' name='active' defaultChecked={u.active} className='size-4' />
                Cho phép đăng nhập
              </label>
            )}
            <DialogFooter>
              <Button type='button' variant='outline' onClick={onClose}>
                Hủy
              </Button>
              <Button type='submit' disabled={save.isPending}>
                {u ? 'Lưu' : 'Tạo tài khoản'}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default function UsersPage() {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const me = useMe().data;
  const list = useListParams({ filterKeys: [] });
  const [editing, setEditing] = useState<Editing>(null);
  const users = useQuery({
    queryKey: ['users', list.query],
    queryFn: () => api<Paginated<UserRow>>(`users?${list.query}`),
    placeholderData: (prev) => prev
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`users/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Đã xóa tài khoản');
      qc.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (e) => toast.error(e.message)
  });

  if (me && me.role !== 'admin') return <p className='text-muted-foreground text-sm'>Chỉ quản trị viên mới xem được trang này.</p>;

  return (
    <>
      <PageHeader
        icon={Icons.user}
        title='Người dùng'
        description='Tài khoản vào trang quản trị và vai trò của từng người.'
        actions={
          <Button onClick={() => setEditing({ mode: 'new' })}>
            <Icons.userPlus />
            Thêm người dùng
          </Button>
        }
      />
      <DataTable
        list={list}
        data={users.data?.data}
        meta={users.data?.meta}
        loading={users.isLoading}
        error={users.error}
        rowKey={(r) => r.id}
        searchPlaceholder='Tìm tên hoặc tên đăng nhập…'
        empty={{ icon: Icons.user, title: 'Chưa có người dùng', description: 'Thêm người dùng để cấp quyền vào trang quản trị.' }}
        columns={[
          {
            id: 'user',
            header: 'Người dùng',
            sortKey: 'username',
            hideable: false,
            cell: (r) => (
              <div className='grid'>
                <span className='font-medium'>{r.name}</span>
                <span className='text-muted-foreground font-mono text-xs'>{r.username}</span>
              </div>
            )
          },
          ...(me && !me.tenantId ? [{ id: 'tenant', header: 'Doanh nghiệp', cell: (r: UserRow) => r.tenantName ?? <span className='text-muted-foreground'>Super admin</span> }] : []),
          { id: 'role', header: 'Vai trò', sortKey: 'role', cell: (r) => <StatusBadge label={ROLE_LABEL[r.role]} tone={r.role === 'admin' ? 'info' : 'neutral'} /> },
          { id: 'active', header: 'Trạng thái', cell: (r) => <StatusBadge label={r.active ? 'Hoạt động' : 'Đã khóa'} tone={r.active ? 'success' : 'neutral'} /> },
          { id: 'login', header: 'Đăng nhập gần nhất', sortKey: 'lastLogin', align: 'right', cell: (r) => <span className='text-muted-foreground'>{r.lastLoginAt ? formatRelative(r.lastLoginAt) : 'Chưa bao giờ'}</span> },
          {
            id: 'actions',
            header: '',
            align: 'right',
            cell: (r) => (
              <RowActions
                actions={[
                  { label: 'Sửa', icon: Icons.edit, onClick: () => setEditing({ mode: 'edit', user: r }) },
                  ...(r.id === me?.id
                    ? []
                    : [
                        'separator' as const,
                        {
                          label: 'Xóa tài khoản',
                          icon: Icons.trash,
                          destructive: true,
                          onClick: async () => {
                            if (await confirm({ title: `Xóa ${r.username}?`, description: 'Tài khoản bị xóa và mọi phiên đăng nhập của họ ngừng hoạt động.', confirmLabel: 'Xóa', destructive: true })) remove.mutate(r.id);
                          }
                        }
                      ])
                ]}
              />
            )
          }
        ]}
      />
      <UserDialog editing={editing} onClose={() => setEditing(null)} />
    </>
  );
}
