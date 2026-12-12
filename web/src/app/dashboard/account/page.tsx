'use client';

import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { FormField } from '@/components/admin/form-field';
import { PageHeader } from '@/components/admin/page-header';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useMe } from '@/hooks/use-me';
import { api, ROLE_LABEL } from '@/lib/api';

export default function AccountPage() {
  const me = useMe().data;
  const change = useMutation({
    mutationFn: (body: { oldPassword: string; newPassword: string }) => api('me/password', { method: 'POST', body }),
    onSuccess: () => {
      toast.success('Đã đổi mật khẩu. Đang đăng xuất để đăng nhập lại…');
      setTimeout(() => (window.location.href = '/login'), 1200);
    },
    onError: (e) => toast.error(e.message)
  });

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const newPassword = String(f.get('new') ?? '');
    if (newPassword !== String(f.get('new2') ?? '')) return toast.error('Hai mật khẩu mới không giống nhau');
    change.mutate({ oldPassword: String(f.get('old') ?? ''), newPassword });
  }

  return (
    <>
      <PageHeader icon={Icons.lock} title='Tài khoản của tôi' description={me ? `${me.name} (${me.username}) · ${ROLE_LABEL[me.role]}` : undefined} />
      {me?.id ? (
        <form onSubmit={submit} className='grid max-w-sm gap-4'>
          <h2 className='text-sm font-semibold'>Đổi mật khẩu</h2>
          <FormField label='Mật khẩu hiện tại' htmlFor='old'>
            <Input id='old' name='old' type='password' autoComplete='current-password' required />
          </FormField>
          <FormField label='Mật khẩu mới' htmlFor='new' hint='Tối thiểu 8 ký tự. Đổi xong sẽ phải đăng nhập lại.'>
            <Input id='new' name='new' type='password' autoComplete='new-password' minLength={8} required />
          </FormField>
          <FormField label='Nhập lại mật khẩu mới' htmlFor='new2'>
            <Input id='new2' name='new2' type='password' autoComplete='new-password' minLength={8} required />
          </FormField>
          <Button type='submit' disabled={change.isPending} className='w-fit'>
            Đổi mật khẩu
          </Button>
        </form>
      ) : (
        <p className='text-muted-foreground text-sm'>Phiên này không gắn với tài khoản nên không có mật khẩu để đổi.</p>
      )}
    </>
  );
}
