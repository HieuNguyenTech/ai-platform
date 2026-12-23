'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { CodeBlock } from '@/components/admin/copy';

export function ZaloConnectionForm({ slug }: { slug: string }) {
  const qc = useQueryClient();
  const [name, setName] = useState('Zalo OA chính');
  const [appId, setAppId] = useState('');
  const [appSecret, setAppSecret] = useState('');
  const [refresh, setRefresh] = useState('');
  const [oaSecret, setOaSecret] = useState('');
  const [created, setCreated] = useState<any>(null);
  const existing = useQuery({
    queryKey: ['engagement-channels', slug],
    queryFn: () => api<any[]>('engagement/channels'),
    select: (items) => items.find((item) => item.channel === 'zalo' && item.settings?.collectionSlug === slug)
  });
  const saved = existing.data;
  const create = useMutation({
    mutationFn: () => api<any>('engagement/channels', { method: 'POST', body: { channel: 'zalo', name, credentials: JSON.stringify({ appId, appSecret, refreshToken: refresh, oaSecretKey: oaSecret }), settings: { collectionSlug: slug } } }),
    onSuccess: (result) => { setCreated(result); qc.invalidateQueries({ queryKey: ['engagement-channels'] }); toast.success('Đã lưu kết nối Zalo OA'); },
    onError: (error) => toast.error((error as Error).message)
  });
  const field = 'h-10 rounded-lg border bg-background px-3 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15';
  return <div className='grid gap-5'>
    {saved && <Card className='border-success/30 bg-success/5 p-4'><div className='flex items-center justify-between gap-3'><div><p className='text-sm font-semibold'>Đã có cấu hình Zalo được lưu</p><p className='text-muted-foreground mt-1 text-xs'>Kết nối: {saved.name} · Secret được bảo mật và không hiển thị lại.</p></div><span className='rounded-full bg-success/15 px-2.5 py-1 text-xs text-success'>{saved.active ? 'Đang hoạt động' : 'Đã lưu'}</span></div></Card>}
    <Card className='p-5'><div className='mb-5'><h3 className='font-semibold'>API và Webhook</h3><p className='text-muted-foreground mt-1 text-sm'>Các endpoint để hệ thống bên ngoài nhận sự kiện Zalo và gửi phản hồi về cuộc hội thoại.</p></div><div className='grid gap-5'>
      <div><p className='mb-2 text-sm font-medium'>Webhook nhận sự kiện từ Zalo</p><CodeBlock label='POST' code={`${typeof window !== 'undefined' ? window.location.origin : ''}/api/v1/webhooks/zalo/${saved?.id ?? '<connectionId>'}`} /><p className='text-muted-foreground mt-2 text-xs'>Dán URL này vào Zalo Developers → Official Account → Webhook. Header chữ ký: <code>x-zevent-signature</code>.</p></div>
      <div><p className='mb-2 text-sm font-medium'>Gửi tin nhắn nhân viên vào hội thoại</p><CodeBlock label='POST · yêu cầu X-API-Key' code={`${typeof window !== 'undefined' ? window.location.origin : ''}/api/v1/public/conversations/<conversationId>/messages`} /><CodeBlock label='JSON body' code={'{\n  "content": "Nội dung phản hồi của nhân viên"\n}'} /></div>
    </div></Card>}
    <Card className='overflow-hidden'>
      <div className='border-b bg-gradient-to-r from-blue-50 to-background px-5 py-5 dark:from-blue-950/30'><div className='flex items-start gap-3'><div className='flex size-11 shrink-0 items-center justify-center rounded-xl bg-[#0068ff] text-lg font-bold text-white'>Z</div><div><h3 className='font-semibold'>Kết nối Zalo Official Account</h3><p className='text-muted-foreground mt-1 text-sm'>Nhận tin nhắn từ Zalo và đưa về hộp thư CSKH để bot hoặc nhân viên xử lý.</p></div><span className='ml-auto rounded-full border bg-background px-2.5 py-1 text-xs text-muted-foreground'>Chưa kiểm tra</span></div></div>
      <div className='grid gap-3 border-b px-5 py-4 sm:grid-cols-3'>{[['01','Tạo Zalo App','Lấy App ID và App Secret'],['02','Cấu hình Webhook','Dán URL vào Zalo Developers'],['03','Hoàn tất kết nối','Nhập OA Secret Key và lưu']].map(([number,title,hint]) => <div key={number} className='flex gap-3 rounded-lg bg-muted/40 p-3'><span className='text-primary text-xs font-semibold'>{number}</span><div><p className='text-sm font-medium'>{title}</p><p className='text-muted-foreground mt-0.5 text-xs'>{hint}</p></div></div>)}</div>
      <form className='grid gap-5 px-5 py-5' onSubmit={(event) => { event.preventDefault(); create.mutate(); }}><div><h4 className='text-sm font-semibold'>Thông tin ứng dụng</h4><p className='text-muted-foreground mt-1 text-xs'>Thông tin được mã hóa và dùng để xác thực webhook với Zalo.</p></div><div className='grid gap-4 sm:grid-cols-2'>
        <label className='grid gap-1.5 text-sm'>Tên kết nối<input className={field} value={name} onChange={(e) => setName(e.target.value)} required placeholder='Ví dụ: OA cửa hàng chính' /></label>
        <label className='grid gap-1.5 text-sm'>App ID<input className={field} value={appId} onChange={(e) => setAppId(e.target.value)} required placeholder='Nhập App ID' /></label>
        <label className='grid gap-1.5 text-sm'>App Secret<input className={field} type='password' value={appSecret} onChange={(e) => setAppSecret(e.target.value)} required placeholder='Nhập App Secret' /></label>
        <label className='grid gap-1.5 text-sm'>Refresh Token<input className={field} type='password' value={refresh} onChange={(e) => setRefresh(e.target.value)} required placeholder='Nhập Refresh Token' /></label>
        <label className='grid gap-1.5 text-sm sm:col-span-2'>OA Secret Key <span className='text-muted-foreground text-xs font-normal'>Có thể bổ sung sau khi cấu hình webhook</span><input className={field} type='password' value={oaSecret} onChange={(e) => setOaSecret(e.target.value)} placeholder='Để trống nếu chưa có' /></label>
      </div><div className='flex justify-end border-t pt-4'><Button type='submit' disabled={create.isPending}>{create.isPending ? 'Đang lưu...' : 'Lưu kết nối Zalo'}</Button></div></form>
    </Card>
    {created?.webhookUrl && <Card className='border-blue-200 bg-blue-50/50 p-5 dark:border-blue-900 dark:bg-blue-950/20'><h3 className='font-semibold'>Cấu hình Webhook trên Zalo Developers</h3><p className='text-muted-foreground mt-1 text-sm'>Sao chép URL bên dưới vào Official Account → Webhook, sau đó lấy OA Secret Key để cập nhật lại kết nối.</p><code className='mt-4 block break-all rounded-lg border bg-background px-3 py-3 text-xs'>{typeof window !== 'undefined' ? window.location.origin : ''}{created.webhookUrl}</code><p className='text-muted-foreground mt-3 text-xs'>Sau khi Zalo xác thực webhook, tin nhắn mới sẽ xuất hiện trong Hộp thư CSKH.</p></Card>}
  </div>;
}
