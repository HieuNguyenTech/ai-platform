'use client';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

export function ChannelConnectionSettings({ slug }: { slug: string }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['engagement-channels', slug], queryFn: () => api<any[]>('engagement/channels') });
  const [channel, setChannel] = useState('zalo');
  const [name, setName] = useState(''); const [oa, setOa] = useState('');
  const [appId, setAppId] = useState(''); const [appSecret, setAppSecret] = useState('');
  const [oaSecret, setOaSecret] = useState(''); const [accessToken, setAccessToken] = useState('');
  const [refreshToken, setRefreshToken] = useState(''); const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) { e.preventDefault(); setBusy(true); try {
    const credentials = channel === 'zalo' ? JSON.stringify({ appId, appSecret, accessToken, refreshToken, oaSecretKey: oaSecret }) : token;
    await api('engagement/channels', { method: 'POST', body: { channel, name, externalAccountId: oa, credentials, settings: { collectionSlug: slug } } });
    toast.success('Đã lưu kết nối'); qc.invalidateQueries({ queryKey: ['engagement-channels'] });
  } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); } }
  return <Card className='p-5'><h3 className='font-medium'>Kết nối kênh</h3>
    <div className='mt-5 grid gap-3 sm:grid-cols-3'>{['zalo', 'facebook', 'telegram'].map(x => <div className='rounded-lg border p-3' key={x}><div className='flex justify-between'><span className='font-medium capitalize'>{x}</span><span className='text-muted-foreground text-xs'>{q.data?.some(c => c.channel === x) ? 'Đã kết nối' : 'Chưa kết nối'}</span></div></div>)}</div>
    <form onSubmit={save} className='mt-6 grid gap-4 border-t pt-5'><div className='grid gap-4 sm:grid-cols-2'>
      <label className='grid gap-1 text-sm'>Kênh<select className='h-9 rounded-md border bg-transparent px-2' value={channel} onChange={e => setChannel(e.target.value)}><option value='zalo'>Zalo OA</option><option value='facebook'>Facebook Messenger</option><option value='telegram'>Telegram</option></select></label>
      <label className='grid gap-1 text-sm'>Tên kết nối<input className='h-9 rounded-md border bg-transparent px-2' required value={name} onChange={e => setName(e.target.value)} /></label>
      {channel === 'zalo' ? <><label className='grid gap-1 text-sm'>Zalo App ID<input className='h-9 rounded-md border bg-transparent px-2' required value={appId} onChange={e => setAppId(e.target.value)} /></label><label className='grid gap-1 text-sm'>App Secret<input type='password' className='h-9 rounded-md border bg-transparent px-2' required value={appSecret} onChange={e => setAppSecret(e.target.value)} /></label><label className='grid gap-1 text-sm'>Access Token<input type='password' className='h-9 rounded-md border bg-transparent px-2' value={accessToken} onChange={e => setAccessToken(e.target.value)} /></label><label className='grid gap-1 text-sm'>Refresh Token<input type='password' className='h-9 rounded-md border bg-transparent px-2' value={refreshToken} onChange={e => setRefreshToken(e.target.value)} /></label><label className='grid gap-1 text-sm'>OA Secret Key<input type='password' className='h-9 rounded-md border bg-transparent px-2' required value={oaSecret} onChange={e => setOaSecret(e.target.value)} /></label></> : <label className='grid gap-1 text-sm'>Access token<input type='password' className='h-9 rounded-md border bg-transparent px-2' required value={token} onChange={e => setToken(e.target.value)} /></label>}
    </div><Button type='submit' disabled={busy}>{busy ? 'Đang lưu...' : 'Lưu kết nối'}</Button></form></Card>;
}
