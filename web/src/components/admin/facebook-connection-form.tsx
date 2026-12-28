'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

type Connection = { id: string; name: string; active: boolean; channel: string; external_account_id?: string | null; settings?: { collectionSlug?: string }; credentials?: unknown };

export function FacebookConnectionForm({ slug }: { slug: string }) {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ['engagement-channels', slug],
    queryFn: () => api<Connection[]>('engagement/channels'),
    select: (items) => items.filter((item) => item.channel === 'facebook' && item.settings?.collectionSlug === slug)
  });
  const toggle = useMutation({
    mutationFn: (item: Connection) => api(`engagement/channels/${item.id}`, {
      method: 'PUT',
      body: { name: item.name, active: !item.active, credentials: typeof item.credentials === 'string' ? item.credentials : JSON.stringify(item.credentials ?? {}) }
    }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['engagement-channels'] }); toast.success('Đã cập nhật trạng thái Facebook'); },
    onError: (error) => toast.error((error as Error).message)
  });
  return <Card className='p-5'>
    <div className='flex items-center justify-between gap-3'>
      <div><h3 className='font-medium'>Facebook Messenger</h3><p className='text-muted-foreground mt-1 text-sm'>Bật hoặc tắt nhận tin nhắn từ Facebook Page.</p></div>
      <span className='text-muted-foreground text-xs'>{query.data?.length ?? 0} kết nối</span>
    </div>
    <div className='mt-4 grid gap-3'>
      {(query.data ?? []).map((item) => <div key={item.id} className='flex items-center justify-between rounded-lg border p-3'>
        <div><p className='font-medium'>{item.name}</p><p className={item.active ? 'text-xs text-green-600' : 'text-muted-foreground text-xs'}>{item.active ? 'Đang bật' : 'Đang tắt'}</p></div>
        <Button size='sm' variant={item.active ? 'outline' : 'default'} disabled={toggle.isPending} onClick={() => toggle.mutate(item)}>{item.active ? 'Tắt kết nối' : 'Bật kết nối'}</Button>
      </div>)}
      {!query.data?.length && <p className='text-muted-foreground text-sm'>Chưa có kết nối Facebook cho collection này.</p>}
    </div>
  </Card>;
}
