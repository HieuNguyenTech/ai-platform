'use client';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

const input = 'h-10 rounded-lg border bg-background px-3 text-sm';
const API = process.env.NEXT_PUBLIC_API_URL ?? 'https://api-platform.vietnamseed.com.vn';
type OA = { id: string; name: string; active: boolean; channel?: string; credentials?: Record<string, string>; settings?: { collectionSlug?: string } };

export function ZaloConnectionForm({ slug }: { slug: string }) {
  const qc = useQueryClient();
  const [id, setId] = useState('new');
  const [editorVisible, setEditorVisible] = useState(false);
  const [step, setStep] = useState(1);
  const [name, setName] = useState('');
  const [appId, setAppId] = useState('');
  const [appSecret, setAppSecret] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [refreshToken, setRefreshToken] = useState('');
  const [oaSecretKey, setOaSecretKey] = useState('');
  const [active, setActive] = useState(true);
  const [showSecret, setShowSecret] = useState(false);
  const q = useQuery({ queryKey: ['engagement-channels', slug], queryFn: () => api<OA[]>('engagement/channels'), select: xs => xs.filter(x => x.channel === 'zalo' && x.settings?.collectionSlug === slug) });
  const current = q.data?.find(x => x.id === id);
  useEffect(() => { if (!current) return; setName(current.name); setActive(current.active !== false); setAppId(current.credentials?.appId ?? ''); setAppSecret(current.credentials?.appSecret ?? ''); setAccessToken(current.credentials?.accessToken ?? ''); setRefreshToken(current.credentials?.refreshToken ?? ''); setOaSecretKey(current.credentials?.oaSecretKey ?? ''); }, [current]);
  const save = useMutation({ mutationFn: () => api<OA>(current ? `engagement/channels/${id}` : 'engagement/channels', { method: current ? 'PUT' : 'POST', body: { channel: 'zalo', name, active, credentials: JSON.stringify({ appId, appSecret, accessToken, refreshToken, oaSecretKey }), settings: { collectionSlug: slug } } }), onSuccess: r => { qc.invalidateQueries({ queryKey: ['engagement-channels'] }); setId(r.id); setEditorVisible(true); setStep(2); toast.success('Đã lưu kết nối Zalo'); }, onError: e => toast.error((e as Error).message) });
  const remove = useMutation({ mutationFn: () => api(`engagement/channels/${id}`, { method: 'DELETE' }), onSuccess: () => { setId('new'); setEditorVisible(false); qc.invalidateQueries({ queryKey: ['engagement-channels'] }); toast.success('Đã xóa OA'); } });
  const newOA = () => { setId('new'); setEditorVisible(true); setStep(1); setName(''); setAppId(''); setAppSecret(''); setAccessToken(''); setRefreshToken(''); setOaSecretKey(''); setActive(true); };
  return <div className='grid gap-5'>
    <div className='flex items-center justify-between'><div><h3 className='text-lg font-semibold'>Zalo Official Account</h3><p className='text-muted-foreground mt-1 text-sm'>Quản lý OA và cấu hình webhook nhận tin nhắn.</p></div><Button onClick={newOA}>+ Thêm OA</Button></div>
    <div className='grid gap-2'>{(q.data ?? []).map(x => <button type='button' key={x.id} onClick={() => { setId(x.id); setEditorVisible(true); setStep(1); }} className={`flex items-center justify-between rounded-xl border p-4 text-left ${id === x.id ? 'border-primary bg-primary/5' : 'bg-card hover:bg-muted/40'}`}><span><span className='block font-medium'>{x.name}</span><span className={x.active ? 'text-xs text-green-600' : 'text-muted-foreground text-xs'}>{x.active ? 'Đang hoạt động' : 'Đang tắt'}</span></span><span className='text-muted-foreground text-xs'>Chỉnh sửa ›</span></button>)}{!q.data?.length && <div className='rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground'>Chưa có Zalo OA nào. Bấm “+ Thêm OA” để bắt đầu.</div>}</div>
    {!editorVisible ? <div className='rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground'>Chọn một OA để chỉnh sửa hoặc bấm “+ Thêm OA”.</div> : <Card className='p-5'>
      <div className='mb-5 flex items-center gap-2'><button type='button' onClick={() => setStep(1)} className={`rounded-lg px-3 py-2 text-sm ${step === 1 ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>1. Thông tin ứng dụng</button><div className='h-px flex-1 bg-border' /><button type='button' disabled={!current} onClick={() => setStep(2)} className={`rounded-lg px-3 py-2 text-sm ${step === 2 ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>2. Webhook</button></div>
      {step === 1 ? <div className='grid gap-4 sm:grid-cols-2'>
        <label className='grid gap-1.5 text-sm'>Tên OA<input className={input} value={name} onChange={e => setName(e.target.value)} placeholder='Zalo OA goldseedtech' /></label>
        <label className='grid gap-1.5 text-sm'>App ID<input className={input} value={appId} onChange={e => setAppId(e.target.value)} /></label>
        <label className='grid gap-1.5 text-sm'>App Secret<input className={input} type='password' value={appSecret} onChange={e => setAppSecret(e.target.value)} /></label>
        <label className='grid gap-1.5 text-sm'>Access Token<input className={input} type='password' value={accessToken} onChange={e => setAccessToken(e.target.value)} /></label>
        <label className='grid gap-1.5 text-sm'>Refresh Token<input className={input} type='password' value={refreshToken} onChange={e => setRefreshToken(e.target.value)} /></label>
        <label className='grid gap-1.5 text-sm'>OA Secret Key<input className={input} type='password' value={oaSecretKey} onChange={e => setOaSecretKey(e.target.value)} /></label>
        <div className='flex items-center justify-between rounded-xl border p-3 sm:col-span-2'><div><p className='text-sm font-medium'>Kích hoạt kết nối</p><p className='text-muted-foreground text-xs'>{active ? 'Đang bật' : 'Đang tắt'}</p></div><button type='button' role='switch' aria-checked={active} onClick={() => setActive(value => !value)} className={`relative h-6 w-11 rounded-full transition-colors ${active ? 'bg-primary' : 'bg-muted-foreground/30'}`}><span className={`absolute top-1 size-4 rounded-full bg-white shadow transition-transform ${active ? 'left-6' : 'left-1'}`} /></button></div>
        <div className='flex gap-2 sm:col-span-2'><Button onClick={() => save.mutate()} disabled={save.isPending || !name || !appId}>{save.isPending ? 'Đang lưu...' : 'Lưu thông tin OA'}</Button>{current && <Button variant='destructive' onClick={() => remove.mutate()}>Xóa OA</Button>}</div>
      </div> : <div className='grid gap-4'><div><p className='text-sm font-medium'>Webhook URL</p><code className='mt-2 block break-all rounded-lg bg-muted p-3 text-sm'>{API}/api/v1/webhooks/zalo/{id}</code></div><div><p className='text-sm font-medium'>OA Secret Key</p><div className='mt-2 flex gap-2'><code className='min-w-0 flex-1 break-all rounded-lg bg-muted p-3 text-sm'>{showSecret ? (current?.credentials?.oaSecretKey || 'Chưa cấu hình') : '••••••••••••••••'}</code><Button variant='outline' onClick={() => setShowSecret(value => !value)}>{showSecret ? 'Ẩn' : 'Hiện'}</Button><Button variant='outline' onClick={() => navigator.clipboard.writeText(current?.credentials?.oaSecretKey ?? '')}>Sao chép</Button></div></div><p className='text-muted-foreground text-sm'>Sao chép URL và OA Secret Key này vào Zalo Developer, sau đó đăng ký sự kiện tin nhắn.</p><div className='flex gap-2'><Button onClick={() => navigator.clipboard.writeText(`${API}/api/v1/webhooks/zalo/${id}`)}>Sao chép URL</Button><Button variant='outline' onClick={() => setStep(1)}>Chỉnh sửa thông tin</Button></div></div>}
    </Card>}
  </div>;
}
