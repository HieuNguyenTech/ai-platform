'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

type Connection = {
  id: string;
  name: string;
  active: boolean;
  channel: string;
  external_account_id?: string | null;
  settings?: { collectionSlug?: string };
  credentials?: Record<string, string>;
};

const inputClass = 'h-10 rounded-lg border bg-background px-3 text-sm';
const API = process.env.NEXT_PUBLIC_API_URL ?? 'https://api-platform.vietnamseed.com.vn';

export function FacebookConnectionForm({ slug }: { slug: string }) {
  const queryClient = useQueryClient();
  const [id, setId] = useState('new');
  const [visible, setVisible] = useState(false);
  const [name, setName] = useState('');
  const [pageId, setPageId] = useState('');
  const [appId, setAppId] = useState('');
  const [appSecret, setAppSecret] = useState('');
  const [pageToken, setPageToken] = useState('');
  const [userToken, setUserToken] = useState('');
  const [verifyToken, setVerifyToken] = useState('');
  const [active, setActive] = useState(true);

  const connections = useQuery({
    queryKey: ['engagement-channels', slug],
    queryFn: () => api<Connection[]>('engagement/channels'),
    select: (items) => items.filter((item) => item.channel === 'facebook' && item.settings?.collectionSlug === slug)
  });
  const current = connections.data?.find((item) => item.id === id);

  useEffect(() => {
    if (!current) return;
    const credentials = current.credentials ?? {};
    setName(current.name);
    setPageId(current.external_account_id ?? '');
    setAppId(credentials.appId ?? '');
    setAppSecret(credentials.appSecret ?? '');
    setPageToken(credentials.pageAccessToken ?? '');
    setUserToken(credentials.userAccessToken ?? '');
    setVerifyToken(credentials.verifyToken ?? '');
    setActive(current.active !== false);
  }, [current]);

  const save = useMutation({
    mutationFn: () => api<Connection>(current ? `engagement/channels/${id}` : 'engagement/channels', {
      method: current ? 'PUT' : 'POST',
      body: {
        channel: 'facebook',
        name,
        externalAccountId: pageId,
        active,
        credentials: JSON.stringify({ appId, appSecret, pageAccessToken: pageToken, userAccessToken: userToken, verifyToken }),
        settings: { collectionSlug: slug }
      }
    }),
    onSuccess: (result) => {
      setId(result.id);
      setVisible(true);
      queryClient.invalidateQueries({ queryKey: ['engagement-channels'] });
      toast.success('Đã lưu kết nối Facebook');
    },
    onError: (error) => toast.error((error as Error).message)
  });

  const test = useMutation({
    mutationFn: () => api<{ ok: boolean; missing: string[]; error?: string; page?: { id: string; name?: string } }>(`engagement/channels/${id}/test`, { method: 'POST' }),
    onSuccess: (result) => result.ok
      ? toast.success(`Facebook OK: ${result.page?.name ?? result.page?.id ?? 'Page hợp lệ'}`)
      : toast.error(result.error ?? (result.missing.length ? `Thiếu: ${result.missing.join(', ')}` : 'Facebook không xác thực được kết nối')),
    onError: (error) => toast.error((error as Error).message)
  });

  const remove = useMutation({
    mutationFn: () => api(`engagement/channels/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setId('new');
      setVisible(false);
      queryClient.invalidateQueries({ queryKey: ['engagement-channels'] });
      toast.success('Đã xóa kết nối Facebook');
    }
  });

  function createNew() {
    setId('new');
    setVisible(true);
    setName(''); setPageId(''); setAppId(''); setAppSecret(''); setPageToken(''); setUserToken(''); setVerifyToken('');
    setActive(true);
  }

  return (
    <div className='grid gap-5'>
      <div className='flex items-center justify-between'>
        <div>
          <h3 className='text-lg font-semibold'>Facebook Messenger</h3>
          <p className='text-muted-foreground mt-1 text-sm'>Quản lý Facebook Page và webhook Messenger.</p>
        </div>
        <Button onClick={createNew}>+ Thêm Facebook Page</Button>
      </div>

      <div className='grid gap-2'>
        {(connections.data ?? []).map((item) => (
          <button key={item.id} type='button' onClick={() => { setId(item.id); setVisible(true); }} className={`flex items-center justify-between rounded-xl border p-4 text-left ${id === item.id ? 'border-primary bg-primary/5' : 'bg-card hover:bg-muted/40'}`}>
            <span><span className='block font-medium'>{item.name}</span><span className={item.active ? 'text-xs text-green-600' : 'text-muted-foreground text-xs'}>{item.active ? 'Đang hoạt động' : 'Đang tắt'}</span></span>
            <span className='text-muted-foreground text-xs'>Chỉnh sửa ›</span>
          </button>
        ))}
      </div>

      {visible && <Card className='p-5'>
        <h3 className='font-semibold'>{current ? 'Chỉnh sửa kết nối' : 'Thêm kết nối Facebook'}</h3>
        <div className='mt-5 grid gap-4 sm:grid-cols-2'>
          {[
            ['Tên kết nối', name, setName, false], ['Page ID', pageId, setPageId, false], ['App ID', appId, setAppId, false],
            ['App Secret', appSecret, setAppSecret, true], ['User Access Token (dùng để tự gia hạn)', userToken, setUserToken, true], ['Page Access Token', pageToken, setPageToken, true], ['Verify Token', verifyToken, setVerifyToken, false]
          ].map(([label, value, setter, secret]) => <label key={label as string} className='grid gap-1.5 text-sm'>{label as string}<input className={inputClass} required type={secret ? 'password' : 'text'} value={value as string} onChange={(event) => (setter as (value: string) => void)(event.target.value)} /></label>)}
          <p className='text-muted-foreground text-xs sm:col-span-2'>User Access Token được dùng để tự động cấp lại Page Access Token khi token hiện tại hết hạn. Không chia sẻ token này ở frontend hoặc nơi công khai.</p>
          <div className='flex items-center justify-between rounded-xl border p-3 sm:col-span-2'><div><p className='text-sm font-medium'>Kích hoạt kết nối</p><p className='text-muted-foreground text-xs'>{active ? 'Đang bật' : 'Đang tắt'}</p></div><button type='button' role='switch' aria-checked={active} onClick={() => setActive((value) => !value)} className={`relative h-6 w-11 rounded-full ${active ? 'bg-primary' : 'bg-muted-foreground/30'}`}><span className={`absolute top-1 size-4 rounded-full bg-white shadow ${active ? 'left-6' : 'left-1'}`} /></button></div>
          <div className='flex flex-wrap gap-2 sm:col-span-2'><Button onClick={() => save.mutate()} disabled={save.isPending}>{save.isPending ? 'Đang lưu...' : 'Lưu kết nối'}</Button>{current && <Button variant='outline' onClick={() => test.mutate()} disabled={test.isPending}>{test.isPending ? 'Đang kiểm tra...' : 'Test kết nối'}</Button>}{current && <Button variant='destructive' onClick={() => remove.mutate()}>Xóa kết nối</Button>}<Button variant='outline' onClick={() => setVisible(false)}>Đóng</Button></div>
        </div>
      </Card>}

      {current && <Card className='p-5'><p className='text-sm font-medium'>Webhook URL</p><code className='mt-2 block break-all rounded-lg bg-muted p-3 text-sm'>{API}/api/v1/webhooks/facebook/{current.id}</code><p className='text-muted-foreground mt-2 text-xs'>Dùng URL này trong Meta Webhooks cùng Verify Token đã lưu.</p></Card>}
    </div>
  );
}
