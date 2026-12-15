'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { useConfirm } from '@/components/admin/confirm';
import { FormField } from '@/components/admin/form-field';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { LoadingButton } from '@/components/ui/loading-button';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Textarea } from '@/components/ui/textarea';
import { api, type Tenant, type TenantKind } from '@/lib/api';
import { cn } from '@/lib/utils';

export type TenantRef = { id: string; name: string };

const KINDS: { value: TenantKind; title: string; description: string }[] = [
  { value: 'company', title: 'Doanh nghiệp', description: 'Có mã số thuế, người liên hệ, website' },
  { value: 'individual', title: 'Cá nhân', description: 'Chỉ cần họ tên và thông tin liên lạc' }
];

const MIN_PASSWORD = 8;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className='grid gap-3'>
      <h3 className='text-sm font-medium'>{title}</h3>
      {children}
    </section>
  );
}

/** Thêm hoặc sửa một doanh nghiệp (hoặc khách hàng cá nhân). `target = 'new'` là thêm mới. */
export function TenantDialog({
  target,
  onClose,
  onAssign
}: {
  target: Tenant | 'new' | null;
  onClose: () => void;
  /** Mở hộp thoại gán chatbot và nguồn: từ nút trong form sửa, hoặc ngay sau khi tạo mới nếu được chọn. */
  onAssign: (t: TenantRef) => void;
}) {
  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className='max-h-[90vh] gap-5 overflow-y-auto sm:max-w-xl'>
        {/* key: đổi mục thì form được tạo mới, không giữ chữ đã nhập của mục trước */}
        {target && (
          <TenantForm
            key={target === 'new' ? 'new' : target.id}
            target={target}
            onClose={onClose}
            onAssign={onAssign}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function TenantForm({
  target,
  onClose,
  onAssign
}: {
  target: Tenant | 'new';
  onClose: () => void;
  onAssign: (t: TenantRef) => void;
}) {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const t = target === 'new' ? null : target;

  const [kind, setKind] = useState<TenantKind>(t?.kind ?? 'company');
  const person = kind === 'individual';
  const [name, setName] = useState(t?.name ?? '');
  const [info, setInfo] = useState({
    taxCode: t?.taxCode ?? '',
    address: t?.address ?? '',
    phone: t?.phone ?? '',
    email: t?.email ?? '',
    website: t?.website ?? '',
    contactName: t?.contactName ?? '',
    note: t?.note ?? ''
  });
  const set = (k: keyof typeof info) => (e: { target: { value: string } }) =>
    setInfo((v) => ({ ...v, [k]: e.target.value }));
  const [active, setActive] = useState(t?.active ?? true);
  // Chỉ khi tạo mới
  const [createAdmin, setCreateAdmin] = useState(false);
  const [adminUser, setAdminUser] = useState('');
  const [adminPass, setAdminPass] = useState('');
  const [assignAfter, setAssignAfter] = useState(true);
  const [taxError, setTaxError] = useState<string | null>(null);

  const emailError =
    info.email.trim() && !EMAIL_RE.test(info.email.trim()) ? 'Email chưa đúng định dạng' : null;
  const passError =
    createAdmin && adminPass.length > 0 && adminPass.length < MIN_PASSWORD
      ? `Mật khẩu tối thiểu ${MIN_PASSWORD} ký tự`
      : null;
  const adminReady = !createAdmin || (!!adminUser.trim() && adminPass.length >= MIN_PASSWORD);
  const valid = !!name.trim() && !emailError && adminReady;

  const finish = (message: string) => {
    toast.success(message);
    qc.invalidateQueries({ queryKey: ['tenants'] });
    onClose();
  };
  const fail = (e: Error) => {
    // Lỗi trùng mã số thuế hiện ngay dưới ô mã số thuế, các lỗi còn lại hiện thành thông báo.
    if (/mã số thuế/i.test(e.message)) setTaxError(e.message);
    else toast.error(e.message);
  };

  const save = useMutation({
    mutationFn: () =>
      t
        ? api<{ id: string }>(`tenants/${t.id}`, {
            method: 'PUT',
            body: { name: name.trim(), kind, active, ...info }
          })
        : api<{ id: string; name: string }>('tenants', {
            method: 'POST',
            body: {
              name: name.trim(),
              kind,
              ...info,
              ...(createAdmin && adminUser.trim()
                ? { admin: { username: adminUser.trim(), password: adminPass } }
                : {})
            }
          }),
    onSuccess: (r) => {
      if (t) return finish('Đã lưu');
      finish('Đã tạo doanh nghiệp');
      if (assignAfter) onAssign({ id: r.id, name: name.trim() });
    },
    onError: fail
  });
  const remove = useMutation({
    mutationFn: () => api(`tenants/${t!.id}`, { method: 'DELETE' }),
    onSuccess: () => finish('Đã xóa doanh nghiệp'),
    onError: (e: Error) => toast.error(e.message)
  });

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t ? t.name : 'Thêm doanh nghiệp'}</DialogTitle>
        <DialogDescription>
          {t
            ? 'Cập nhật thông tin và trạng thái của doanh nghiệp'
            : 'Nhập thông tin cơ bản, các phần còn lại có thể bổ sung sau'}
        </DialogDescription>
      </DialogHeader>

      <RadioGroup
        value={kind}
        onValueChange={(v) => setKind(v as TenantKind)}
        aria-label='Loại khách hàng'
        className='grid-cols-2'
      >
        {KINDS.map((k) => (
          <label
            key={k.value}
            htmlFor={`tn-kind-${k.value}`}
            className={cn(
              'hover:bg-muted/40 flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors',
              kind === k.value && 'border-foreground/40 bg-muted/50'
            )}
          >
            <RadioGroupItem id={`tn-kind-${k.value}`} value={k.value} className='mt-0.5' />
            <span className='grid gap-0.5'>
              <span className='text-sm font-medium'>{k.title}</span>
              <span className='text-muted-foreground text-xs'>{k.description}</span>
            </span>
          </label>
        ))}
      </RadioGroup>

      <Group title='Thông tin chung'>
        <FormField label={person ? 'Họ và tên' : 'Tên doanh nghiệp'} htmlFor='tn-name'>
          <Input
            id='tn-name'
            value={name}
            maxLength={120}
            autoFocus={!t}
            onChange={(e) => setName(e.target.value)}
          />
        </FormField>
        <div className={cn('grid gap-3', !person && 'sm:grid-cols-2')}>
          <FormField
            label={person ? 'Mã số thuế cá nhân' : 'Mã số thuế'}
            htmlFor='tn-tax'
            optional
            hint={taxError ?? undefined}
          >
            <Input
              id='tn-tax'
              value={info.taxCode}
              maxLength={20}
              className='font-mono'
              aria-invalid={!!taxError}
              onChange={(e) => {
                setTaxError(null);
                set('taxCode')(e);
              }}
            />
          </FormField>
          {!person && (
            <FormField label='Website' htmlFor='tn-web' optional>
              <Input
                id='tn-web'
                value={info.website}
                maxLength={200}
                placeholder='https://'
                onChange={set('website')}
              />
            </FormField>
          )}
        </div>
        <FormField label='Địa chỉ' htmlFor='tn-addr' optional>
          <Input id='tn-addr' value={info.address} maxLength={255} onChange={set('address')} />
        </FormField>
      </Group>

      <Group title='Liên hệ'>
        <div className={cn('grid gap-3', person ? 'sm:grid-cols-2' : 'sm:grid-cols-3')}>
          {!person && (
            <FormField label='Người liên hệ' htmlFor='tn-contact' optional>
              <Input
                id='tn-contact'
                value={info.contactName}
                maxLength={120}
                onChange={set('contactName')}
              />
            </FormField>
          )}
          <FormField label='Điện thoại' htmlFor='tn-phone' optional>
            <Input
              id='tn-phone'
              type='tel'
              value={info.phone}
              maxLength={30}
              onChange={set('phone')}
            />
          </FormField>
          <FormField label='Email' htmlFor='tn-email' optional hint={emailError ?? undefined}>
            <Input
              id='tn-email'
              type='email'
              value={info.email}
              maxLength={120}
              aria-invalid={!!emailError}
              onChange={set('email')}
            />
          </FormField>
        </div>
        <FormField label='Ghi chú' htmlFor='tn-note' optional>
          <Textarea
            id='tn-note'
            value={info.note}
            maxLength={2000}
            rows={2}
            onChange={set('note')}
          />
        </FormField>
      </Group>

      {t ? (
        <Group title='Trạng thái'>
          <label htmlFor='tn-active' className='flex items-start gap-2 text-sm'>
            <Checkbox
              id='tn-active'
              className='mt-0.5'
              checked={active}
              onCheckedChange={(v) => setActive(v === true)}
            />
            <span className='grid gap-0.5'>
              <span>Đang hoạt động</span>
              <span className='text-muted-foreground text-xs'>
                Bỏ chọn để khóa: mọi tài khoản của họ bị đăng xuất và không đăng nhập được
              </span>
            </span>
          </label>
          <Button
            variant='outline'
            className='w-fit'
            onClick={() => onAssign({ id: t.id, name: t.name })}
          >
            Gán chatbot và nguồn dữ liệu
          </Button>
        </Group>
      ) : (
        <Group title='Sau khi tạo'>
          <label htmlFor='tn-admin' className='flex items-start gap-2 text-sm'>
            <Checkbox
              id='tn-admin'
              className='mt-0.5'
              checked={createAdmin}
              onCheckedChange={(v) => setCreateAdmin(v === true)}
            />
            <span className='grid gap-0.5'>
              <span>Tạo luôn tài khoản admin cho {person ? 'khách hàng' : 'doanh nghiệp'}</span>
              <span className='text-muted-foreground text-xs'>
                Admin có đầy đủ quyền trong phạm vi của họ và tự tạo tài khoản cho nhân viên. Có thể
                tạo sau ở trang Người dùng
              </span>
            </span>
          </label>
          {createAdmin && (
            <div className='grid gap-3 rounded-lg border p-3 sm:grid-cols-2'>
              <FormField label='Tên đăng nhập' htmlFor='tn-admin-user'>
                <Input
                  id='tn-admin-user'
                  value={adminUser}
                  onChange={(e) => setAdminUser(e.target.value)}
                  autoComplete='off'
                  maxLength={50}
                />
              </FormField>
              <FormField
                label='Mật khẩu'
                htmlFor='tn-admin-pass'
                hint={
                  passError ??
                  `Tối thiểu ${MIN_PASSWORD} ký tự, gửi qua kênh riêng và nhắc đổi mật khẩu`
                }
              >
                <Input
                  id='tn-admin-pass'
                  type='password'
                  value={adminPass}
                  aria-invalid={!!passError}
                  onChange={(e) => setAdminPass(e.target.value)}
                  autoComplete='new-password'
                />
              </FormField>
            </div>
          )}
          <label htmlFor='tn-assign' className='flex items-start gap-2 text-sm'>
            <Checkbox
              id='tn-assign'
              className='mt-0.5'
              checked={assignAfter}
              onCheckedChange={(v) => setAssignAfter(v === true)}
            />
            <span className='grid gap-0.5'>
              <span>Gán chatbot và nguồn dữ liệu ngay sau khi tạo</span>
              <span className='text-muted-foreground text-xs'>
                Chatbot của doanh nghiệp chỉ đọc được nguồn thuộc về họ
              </span>
            </span>
          </label>
        </Group>
      )}

      <DialogFooter className='items-center gap-2 sm:justify-between'>
        {t ? (
          <Button
            variant='ghost'
            className='text-destructive'
            disabled={remove.isPending}
            onClick={async () => {
              if (
                await confirm({
                  title: `Xóa ${t.name}?`,
                  description:
                    'Chỉ xóa được khi doanh nghiệp không còn tài khoản, chatbot, nguồn hay file nào',
                  confirmLabel: 'Xóa',
                  destructive: true
                })
              )
                remove.mutate();
            }}
          >
            <Icons.trash /> Xóa
          </Button>
        ) : (
          <span />
        )}
        <div className='flex gap-2'>
          <Button variant='ghost' onClick={onClose}>
            Hủy
          </Button>
          <LoadingButton loading={save.isPending} disabled={!valid} onClick={() => save.mutate()}>
            {t ? 'Lưu' : 'Tạo doanh nghiệp'}
          </LoadingButton>
        </div>
      </DialogFooter>
    </>
  );
}
