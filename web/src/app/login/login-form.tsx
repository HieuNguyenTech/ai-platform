'use client';

import { useActionState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { login, type LoginState } from './actions';

export function LoginForm({ next }: { next?: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, {});
  return (
    <Card className='w-full max-w-sm'>
      <CardHeader>
        <CardTitle>GST AI Platform</CardTitle>
        <CardDescription>Đăng nhập bằng khóa quản trị (ADMIN_API_KEY).</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={action} className='grid gap-4'>
          <input type='hidden' name='next' value={next ?? ''} />
          <div className='grid gap-2'>
            <Label htmlFor='key'>Khóa quản trị</Label>
            <Input id='key' name='key' type='password' autoComplete='current-password' autoFocus />
          </div>
          {state.error && (
            <Alert variant='destructive'>
              <AlertDescription>{state.error}</AlertDescription>
            </Alert>
          )}
          <Button type='submit' disabled={pending}>
            {pending ? 'Đang kiểm tra…' : 'Đăng nhập'}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
