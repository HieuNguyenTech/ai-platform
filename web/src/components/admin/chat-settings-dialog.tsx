'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { api, type ChatSettings, type WidgetConfig } from '@/lib/api';

function copy(text: string) {
  void navigator.clipboard.writeText(text);
  toast.success('Đã sao chép');
}

function SettingsForm({ settings, onDone }: { settings: ChatSettings; onDone: () => void }) {
  const qc = useQueryClient();
  const [enabled, setEnabled] = useState(settings.chatEnabled);
  const [color, setColor] = useState(settings.widget.color ?? '#16a34a');
  const key = ['chat-settings', settings.slug];

  const save = useMutation({
    mutationFn: (body: {
      enabled: boolean;
      difyAppKey?: string;
      allowedOrigins: string[];
      widget: WidgetConfig;
    }) => api<ChatSettings>(`collections/${encodeURIComponent(settings.slug)}/chat`, { method: 'PUT', body }),
    onSuccess: (s) => {
      qc.setQueryData(key, s);
      toast.success('Đã lưu cấu hình chat');
    },
    onError: (e) => toast.error(e.message)
  });
  const rotate = useMutation({
    mutationFn: () =>
      api<ChatSettings>(`collections/${encodeURIComponent(settings.slug)}/chat/public-key`, { method: 'POST' }),
    onSuccess: (s) => {
      qc.setQueryData(key, s);
      toast.success('Đã cấp khóa công khai mới. Cập nhật lại mã nhúng trên website.');
    },
    onError: (e) => toast.error(e.message)
  });

  return (
    <form
      className='grid gap-4'
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const difyAppKey = String(f.get('difyAppKey') ?? '').trim();
        save.mutate({
          enabled,
          ...(difyAppKey ? { difyAppKey } : {}),
          allowedOrigins: String(f.get('allowedOrigins') ?? '')
            .split(/[\n,]/)
            .map((s) => s.trim())
            .filter(Boolean),
          widget: {
            title: String(f.get('title') ?? ''),
            greeting: String(f.get('greeting') ?? ''),
            placeholder: String(f.get('placeholder') ?? ''),
            color,
            position: f.get('position') === 'left' ? 'left' : 'right'
          }
        });
      }}
    >
      {!settings.difyConfigured && (
        <Alert variant='destructive'>
          <AlertDescription>Server chưa đặt DIFY_BASE_URL nên chưa chat được.</AlertDescription>
        </Alert>
      )}
      <Label className='flex items-center justify-between gap-4 font-normal'>
        <span>
          <span className='block font-medium'>Bật chat</span>
          <span className='text-muted-foreground text-xs'>Tắt thì widget và API chat trả lỗi, dữ liệu vẫn giữ.</span>
        </span>
        <Switch checked={enabled} onCheckedChange={setEnabled} />
      </Label>
      <div className='grid gap-2'>
        <Label htmlFor='difyAppKey'>Khóa API của app Dify</Label>
        <Input
          id='difyAppKey'
          name='difyAppKey'
          type='password'
          autoComplete='off'
          placeholder={settings.hasDifyKey ? 'Đã lưu (mã hóa). Để trống để giữ nguyên' : 'app-…'}
        />
        <p className='text-muted-foreground text-xs'>
          Lấy trong Dify: mở app, chọn API Access, tạo API Key. Khóa được mã hóa và không bao giờ hiển thị lại.
        </p>
      </div>
      <div className='grid gap-2'>
        <Label htmlFor='allowedOrigins'>Website được phép nhúng</Label>
        <Textarea
          id='allowedOrigins'
          name='allowedOrigins'
          rows={3}
          defaultValue={settings.allowedOrigins.join('\n')}
          placeholder={'https://gst.vn\nhttps://*.gst.vn'}
        />
        <p className='text-muted-foreground text-xs'>Mỗi dòng một địa chỉ, gồm cả http/https. Trang khác dùng khóa công khai sẽ bị từ chối.</p>
      </div>
      <Separator />
      <div className='grid gap-3 sm:grid-cols-2'>
        <div className='grid gap-2'>
          <Label htmlFor='title'>Tiêu đề khung chat</Label>
          <Input id='title' name='title' defaultValue={settings.widget.title} placeholder={settings.name} />
        </div>
        <div className='grid gap-2'>
          <Label htmlFor='placeholder'>Gợi ý ô nhập</Label>
          <Input id='placeholder' name='placeholder' defaultValue={settings.widget.placeholder} placeholder='Nhập câu hỏi…' />
        </div>
        <div className='grid gap-2 sm:col-span-2'>
          <Label htmlFor='greeting'>Lời chào</Label>
          <Textarea id='greeting' name='greeting' rows={2} defaultValue={settings.widget.greeting} placeholder='Xin chào! Tôi có thể giúp gì cho bạn?' />
        </div>
        <div className='grid gap-2'>
          <Label htmlFor='color'>Màu chủ đạo</Label>
          <div className='flex gap-2'>
            <Input type='color' value={color} onChange={(e) => setColor(e.target.value)} className='w-12 p-1' aria-label='Chọn màu' />
            <Input id='color' value={color} onChange={(e) => setColor(e.target.value)} className='font-mono' />
          </div>
        </div>
        <div className='grid gap-2'>
          <Label htmlFor='position'>Vị trí nút chat</Label>
          <NativeSelect id='position' name='position' defaultValue={settings.widget.position ?? 'right'}>
            <NativeSelectOption value='right'>Góc phải</NativeSelectOption>
            <NativeSelectOption value='left'>Góc trái</NativeSelectOption>
          </NativeSelect>
        </div>
      </div>
      <Separator />
      <div className='grid gap-2'>
        <div className='flex items-center justify-between gap-2'>
          <Label>Mã nhúng vào website</Label>
          <div className='flex gap-2'>
            {settings.embedSnippet && (
              <Button type='button' size='sm' variant='outline' onClick={() => copy(settings.embedSnippet!)}>
                Sao chép
              </Button>
            )}
            {settings.publicKey && (
              <Button
                type='button'
                size='sm'
                variant='outline'
                disabled={rotate.isPending}
                onClick={() => {
                  if (confirm('Cấp khóa công khai mới? Mã nhúng cũ sẽ ngừng hoạt động.')) rotate.mutate();
                }}
              >
                Cấp khóa mới
              </Button>
            )}
          </div>
        </div>
        {settings.embedSnippet ? (
          <code className='bg-muted block rounded-md p-3 text-xs break-all'>{settings.embedSnippet}</code>
        ) : (
          <p className='text-muted-foreground text-sm'>Bật chat và lưu để nhận mã nhúng.</p>
        )}
        <p className='text-muted-foreground text-xs'>
          Dán trước thẻ đóng body. Server khác gọi API thì dùng POST /api/v1/chat/{settings.slug} với khóa bí mật của chatbot.
        </p>
      </div>
      <DialogFooter>
        <Button type='button' variant='outline' onClick={onDone}>Đóng</Button>
        <Button type='submit' disabled={save.isPending}>Lưu</Button>
      </DialogFooter>
    </form>
  );
}

export function ChatSettingsDialog({ slug, onClose }: { slug: string | null; onClose: () => void }) {
  const settings = useQuery({
    queryKey: ['chat-settings', slug],
    queryFn: () => api<ChatSettings>(`collections/${encodeURIComponent(slug!)}/chat`),
    enabled: !!slug
  });
  return (
    <Dialog open={!!slug} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className='max-h-[90dvh] overflow-y-auto sm:max-w-xl'>
        <DialogHeader>
          <DialogTitle>Chat và widget: {slug}</DialogTitle>
          <DialogDescription>Người dùng chỉ thấy platform; Dify chạy phía sau.</DialogDescription>
        </DialogHeader>
        {settings.isLoading && <p className='text-muted-foreground text-sm'>Đang tải…</p>}
        {settings.error && <p className='text-destructive text-sm'>{settings.error.message}</p>}
        {settings.data && <SettingsForm key={settings.data.slug} settings={settings.data} onDone={onClose} />}
      </DialogContent>
    </Dialog>
  );
}
