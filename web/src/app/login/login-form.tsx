'use client';

import { useActionState } from 'react';
import { FormField } from '@/components/admin/form-field';
import { Icons } from '@/components/icons';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { login, setup, type LoginState } from './actions';

export function LoginForm({ next, needsSetup }: { next?: string; needsSetup?: boolean }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(needsSetup ? setup : login, {});
  return (
    <div className='grid w-full max-w-sm gap-6'>
      <div className='grid gap-2'>
        <div className='bg-primary text-primary-foreground flex size-10 items-center justify-center rounded-xl lg:hidden'>
          <Icons.sparkles className='size-5' />
        </div>
        <h1 className='text-2xl font-semibold tracking-tight'>{needsSetup ? 'Tạo tài khoản quản trị' : 'Đăng nhập'}</h1>
        <p className='text-muted-foreground text-sm'>
          {needsSetup ? 'Chưa có tài khoản nào. Tạo admin đầu tiên để bắt đầu.' : 'Đăng nhập bằng tài khoản được cấp để vào trang quản lý.'}
        </p>
      </div>
      <form action={action} className='grid gap-4'>
        <input type='hidden' name='next' value={next ?? ''} />
        {needsSetup && (
          <FormField label='Khóa quản trị' htmlFor='adminKey' hint='Giá trị ADMIN_API_KEY trong file .env của server, để xác nhận bạn là chủ hệ thống.'>
            <Input id='adminKey' name='adminKey' type='password' autoComplete='off' required className='h-10' />
          </FormField>
        )}
        <FormField label='Tên đăng nhập' htmlFor='username' hint={needsSetup ? 'Chữ thường, số, dấu . _ - (3-50 ký tự).' : undefined}>
          <Input id='username' name='username' autoComplete='username' autoFocus required className='h-10' />
        </FormField>
        {needsSetup && (
          <FormField label='Tên hiển thị' htmlFor='name' optional>
            <Input id='name' name='name' autoComplete='name' className='h-10' />
          </FormField>
        )}
        <FormField label='Mật khẩu' htmlFor='password' hint={needsSetup ? 'Tối thiểu 8 ký tự.' : undefined}>
          <Input id='password' name='password' type='password' autoComplete={needsSetup ? 'new-password' : 'current-password'} required className='h-10' />
        </FormField>
        {needsSetup && (
          <FormField label='Nhập lại mật khẩu' htmlFor='password2'>
            <Input id='password2' name='password2' type='password' autoComplete='new-password' required className='h-10' />
          </FormField>
        )}
        {state.error && (
          <Alert variant='destructive'>
            <Icons.alertCircle />
            <AlertDescription>{state.error}</AlertDescription>
          </Alert>
        )}
        <Button type='submit' size='lg' disabled={pending}>
          {pending ? 'Đang xử lý…' : needsSetup ? 'Tạo tài khoản và đăng nhập' : 'Đăng nhập'}
          {!pending && <Icons.arrowRight />}
        </Button>
      </form>
    </div>
  );
}
