'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Icons } from '@/components/icons';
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
import { CopyField } from './copy';
import { useConfirm } from './confirm';
import { FormField, splitList } from './form-field';
import { api, type ChatSettings, type WidgetConfig } from '@/lib/api';


function SettingsForm({ settings, onDone }: { settings: ChatSettings; onDone: () => void }) {
  const qc = useQueryClient();
  const confirm = useConfirm();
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
          allowedOrigins: splitList(String(f.get('allowedOrigins') ?? '')),
          widget: {
            title: String(f.get('title') ?? ''),
            subtitle: String(f.get('subtitle') ?? ''),
            suggestions: String(f.get('suggestions') ?? '')
              .split('\n')
              .map((x) => x.trim())
              .filter(Boolean),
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
      <FormField label='Khóa API của app Dify' htmlFor='difyAppKey' hint={"Lấy trong Dify: mở app, chọn API Access, tạo API Key. Khóa được mã hóa và không bao giờ hiển thị lại."}>
        <Input
          id='difyAppKey'
          name='difyAppKey'
          type='password'
          autoComplete='off'
          placeholder={settings.hasDifyKey ? 'Đã lưu (mã hóa). Để trống để giữ nguyên' : 'app-…'}
        />
      </FormField>
      <FormField label='Website được phép nhúng' htmlFor='allowedOrigins' hint={"Mỗi dòng một địa chỉ, gồm cả http/https. Trang khác dùng khóa công khai sẽ bị từ chối."}>
        <Textarea
          id='allowedOrigins'
          name='allowedOrigins'
          rows={3}
          defaultValue={settings.allowedOrigins.join('\n')}
          placeholder={'https://gst.vn\nhttps://*.gst.vn'}
        />
      </FormField>
      <Separator />
      <div className='grid gap-3 sm:grid-cols-2'>
        <FormField label='Tiêu đề khung chat' htmlFor='title'>
          <Input id='title' name='title' defaultValue={settings.widget.title} placeholder={settings.name} />
        </FormField>
        <FormField label='Dòng mô tả dưới tiêu đề' htmlFor='subtitle' optional>
          <Input id='subtitle' name='subtitle' defaultValue={settings.widget.subtitle} placeholder='Trực tuyến · trả lời ngay' />
        </FormField>
        <FormField label='Gợi ý ô nhập' htmlFor='placeholder'>
          <Input id='placeholder' name='placeholder' defaultValue={settings.widget.placeholder} placeholder='Nhập câu hỏi…' />
        </FormField>
        <FormField label='Lời chào' htmlFor='greeting' className='sm:col-span-2'>
          <Textarea id='greeting' name='greeting' rows={2} defaultValue={settings.widget.greeting} placeholder='Xin chào! Tôi có thể giúp gì cho bạn?' />
        </FormField>
        <FormField
          label='Câu hỏi gợi ý'
          htmlFor='suggestions'
          optional
          className='sm:col-span-2'
          hint='Mỗi dòng một câu, tối đa 6. Hiện thành nút bấm khi người dùng chưa hỏi gì.'
        >
          <Textarea
            id='suggestions'
            name='suggestions'
            rows={3}
            defaultValue={settings.widget.suggestions?.join('\n')}
            placeholder={'Gieo mạ khi nào là tốt nhất?\nCách bón phân cho ngô?'}
          />
        </FormField>
        <FormField label='Màu chủ đạo' htmlFor='color'>
          <div className='flex gap-2'>
            <Input type='color' value={color} onChange={(e) => setColor(e.target.value)} className='w-12 p-1' aria-label='Chọn màu' />
            <Input id='color' value={color} onChange={(e) => setColor(e.target.value)} className='font-mono' />
          </div>
        </FormField>
        <FormField label='Vị trí nút chat' htmlFor='position'>
          <NativeSelect id='position' name='position' defaultValue={settings.widget.position ?? 'right'}>
            <NativeSelectOption value='right'>Góc phải</NativeSelectOption>
            <NativeSelectOption value='left'>Góc trái</NativeSelectOption>
          </NativeSelect>
        </FormField>
      </div>
      <Separator />
      {settings.embedSnippet ? (
        <CopyField
          label='Mã nhúng vào website'
          value={settings.embedSnippet}
          multiline
          hint={<>Dán trước thẻ đóng body. Máy chủ khác gọi API thì dùng POST /api/v1/chat/{settings.slug} với khóa Knowledge của chatbot.</>}
          actions={
            <Button
              type='button'
              size='sm'
              variant='outline'
              disabled={rotate.isPending}
              onClick={async () => {
                if (
                  await confirm({
                    title: 'Cấp khóa công khai mới?',
                    description: 'Mã nhúng cũ trên các website sẽ ngừng hoạt động cho đến khi thay mã mới.',
                    confirmLabel: 'Cấp khóa mới',
                    destructive: true
                  })
                )
                  rotate.mutate();
              }}
            >
              <Icons.refresh />
              Khóa mới
            </Button>
          }
        />
      ) : (
        <p className='text-muted-foreground bg-muted/50 rounded-lg p-3 text-sm'>Bật chat, nhập khóa Dify và bấm Lưu để nhận mã nhúng website.</p>
      )}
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
          <DialogTitle>Chat và nhúng website</DialogTitle>
          <DialogDescription>Chatbot <span className='font-mono'>{slug}</span>. Người dùng chỉ thấy platform, Dify chạy phía sau.</DialogDescription>
        </DialogHeader>
        {settings.isLoading && <p className='text-muted-foreground text-sm'>Đang tải…</p>}
        {settings.error && <p className='text-destructive text-sm'>{settings.error.message}</p>}
        {settings.data && <SettingsForm key={settings.data.slug} settings={settings.data} onDone={onClose} />}
      </DialogContent>
    </Dialog>
  );
}
