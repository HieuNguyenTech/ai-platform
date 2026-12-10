'use client';

import { useActionState } from 'react';
import { FormField } from '@/components/admin/form-field';
import { Icons } from '@/components/icons';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { login, type LoginState } from './actions';

export function LoginForm({ next }: { next?: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, {});
  return (
    <div className='grid w-full max-w-sm gap-6'>
      <div className='grid gap-2'>
        <div className='bg-primary text-primary-foreground flex size-10 items-center justify-center rounded-xl lg:hidden'>
          <Icons.sparkles className='size-5' />
        </div>
        <h1 className='text-2xl font-semibold tracking-tight'>Đăng nhập</h1>
        <p className='text-muted-foreground text-sm'>Nhập khóa quản trị để vào trang quản lý.</p>
      </div>
      <form action={action} className='grid gap-4'>
        <input type='hidden' name='next' value={next ?? ''} />
        <FormField label='Khóa quản trị' htmlFor='key' hint='Giá trị ADMIN_API_KEY trong file .env của server.'>
          <Input id='key' name='key' type='password' autoComplete='current-password' autoFocus required className='h-10' />
        </FormField>
        {state.error && (
          <Alert variant='destructive'>
            <Icons.alertCircle />
            <AlertDescription>{state.error}</AlertDescription>
          </Alert>
        )}
        <Button type='submit' size='lg' disabled={pending}>
          {pending ? 'Đang kiểm tra…' : 'Đăng nhập'}
          {!pending && <Icons.arrowRight />}
        </Button>
      </form>
    </div>
  );
}
