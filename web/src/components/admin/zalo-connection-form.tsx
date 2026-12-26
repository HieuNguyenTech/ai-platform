'use client';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
const input = 'h-10 rounded-lg border bg-background px-3 text-sm';
export function ZaloConnectionForm({ slug }: { slug: string }) {
  const qc = useQueryClient(); const [id, setId] = useState('new');
  const [name, setName] = useState('Zalo OA chính'); const [appId, setAppId] = useState(''); const [appSecret, setAppSecret] = useState('');
  const [accessToken, setAccessToken] = useState(''); const [refreshToken, setRefreshToken] = useState(''); const [oaSecretKey, setOaSecretKey] = useState('');
  const q = useQuery({ queryKey: ['engagement-channels', slug], queryFn: () => api<any[]>('engagement/channels'), select: x => x.filter(i => i.channel === 'zalo' && i.settings?.collectionSlug === slug) });
  const current = q.data?.find(x => x.id === id);
  useEffect(() => { if (current) { setName(current.name ?? 'Zalo OA chính'); setAppId(current.credentials?.appId ?? ''); setAppSecret(current.credentials?.appSecret ?? ''); setAccessToken(current.credentials?.accessToken ?? ''); setRefreshToken(current.credentials?.refreshToken ?? ''); setOaSecretKey(current.credentials?.oaSecretKey ?? ''); } }, [current]);
  const save = useMutation({ mutationFn: () => api<any>(current ? `engagement/channels/${id}` : 'engagement/channels', { method: current ? 'PUT' : 'POST', body: { channel: 'zalo', name, credentials: JSON.stringify({ appId, appSecret, accessToken, refreshToken, oaSecretKey }), settings: { collectionSlug: slug } } }), onSuccess: r => { qc.invalidateQueries({ queryKey: ['engagement-channels'] }); if (!current) setId(r.id); toast.success('Đã lưu kết nối Zalo'); }, onError: e => toast.error((e as Error).message) });
  const remove = useMutation({ mutationFn: () => api(`engagement/channels/${id}`, { method: 'DELETE' }), onSuccess: () => { setId('new'); qc.invalidateQueries({ queryKey: ['engagement-channels'] }); toast.success('Đã xóa OA'); } });
  return <Card className='p-5'><h3 className='text-lg font-semibold'>Kết nối Zalo OA</h3><div className='mt-5 flex flex-wrap gap-2'>{(q.data ?? []).map(x => <button type='button' key={x.id} onClick={() => setId(x.id)} className={`rounded-lg px-3 py-2 text-sm ${id === x.id ? 'bg-primary text-primary-foreground' : 'bg-muted'}`}>{x.name}</button>)}<button type='button' onClick={() => setId('new')} className='rounded-lg bg-muted px-3 py-2 text-sm'>+ Thêm OA</button></div>
    <div className='mt-5 grid gap-4 sm:grid-cols-2'><label className='grid gap-1'>Tên kết nối<input className={input} value={name} onChange={e => setName(e.target.value)} /></label><label className='grid gap-1'>App ID<input className={input} value={appId} onChange={e => setAppId(e.target.value)} /></label><label className='grid gap-1'>App Secret<input className={input} type='password' value={appSecret} onChange={e => setAppSecret(e.target.value)} /></label><label className='grid gap-1'>Access Token<input className={input} type='password' value={accessToken} onChange={e => setAccessToken(e.target.value)} /></label><label className='grid gap-1'>Refresh Token<input className={input} type='password' value={refreshToken} onChange={e => setRefreshToken(e.target.value)} /></label><label className='grid gap-1'>OA Secret Key<input className={input} type='password' value={oaSecretKey} onChange={e => setOaSecretKey(e.target.value)} /></label></div>
    <div className='mt-5 flex gap-2'><Button onClick={() => save.mutate()} disabled={save.isPending}>Lưu kết nối</Button>{current && <Button variant='destructive' onClick={() => remove.mutate()}>Xóa OA</Button>}</div></Card>;
}
