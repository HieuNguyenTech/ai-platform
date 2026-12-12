'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Icons } from '@/components/icons';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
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
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { api, type ChatSettings, type WidgetConfig } from '@/lib/api';
import { formatBytes } from '@/lib/format';
import { useConfirm } from './confirm';
import { CopyField } from './copy';
import { FormField, splitList } from './form-field';
import { AvatarUpload } from './media-upload';

type SaveBody = {
  enabled: boolean;
  difyAppKey?: string;
  allowedOrigins: string[];
  widget: WidgetConfig;
  limits: { storageBytes: number; dailyMessages: number; monthlyTokens: number };
  systemPrompt: string;
};

const DEFAULT_COLOR = '#16a34a';
const DEFAULT_SUBTITLE = 'Trực tuyến · trả lời ngay';

/** Khối nội dung có tiêu đề nhỏ, dùng để chia các phần trong một tab. */
function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className='grid gap-4'>
      <div>
        <h3 className='text-sm font-semibold'>{title}</h3>
        {description && <p className='text-muted-foreground text-xs'>{description}</p>}
      </div>
      {children}
    </section>
  );
}

/** Ảnh đại diện bot, không có ảnh thì dùng biểu tượng robot như widget. */
function BotAvatar({ src, color, className }: { src?: string; color: string; className?: string }) {
  return (
    <Avatar className={className ?? 'size-10 rounded-xl after:rounded-xl'}>
      {src && <AvatarImage src={src} alt='' className='rounded-[inherit]' />}
      <AvatarFallback className='rounded-[inherit] text-white [&>svg]:size-1/2' style={{ background: color }}>
        <Icons.robot />
      </AvatarFallback>
    </Avatar>
  );
}

/** Bản xem trước phần đầu khung chat và một tin nhắn, cập nhật theo các ô đang sửa. */
function WidgetPreview({ title, subtitle, avatarUrl, color }: { title: string; subtitle: string; avatarUrl: string; color: string }) {
  return (
    <div className='bg-muted/40 overflow-hidden rounded-xl border'>
      <div className='flex items-center gap-3 px-4 py-3 text-white' style={{ background: color }}>
        <BotAvatar src={avatarUrl} color='rgba(255,255,255,.2)' className='size-9 rounded-xl after:rounded-xl' />
        <div className='min-w-0'>
          <p className='truncate text-sm font-semibold'>{title}</p>
          <p className='truncate text-xs opacity-85'>{subtitle}</p>
        </div>
      </div>
      <div className='flex items-end gap-2 p-4'>
        <BotAvatar src={avatarUrl} color={color} className='size-7 rounded-lg after:rounded-lg' />
        <div className='grid gap-1'>
          <span className='text-muted-foreground px-1 text-xs font-medium'>{title}</span>
          <div className='bg-background rounded-2xl rounded-bl-md border px-3 py-2 text-sm'>Xin chào! Tôi có thể giúp gì cho bạn?</div>
        </div>
      </div>
    </div>
  );
}

function SettingsForm({ settings, onDone }: { settings: ChatSettings; onDone: () => void }) {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const w = settings.widget;
  const [enabled, setEnabled] = useState(settings.chatEnabled);
  const [color, setColor] = useState(w.color ?? DEFAULT_COLOR);
  const [avatarUrl, setAvatarUrl] = useState(w.avatarUrl ?? '');
  const [title, setTitle] = useState(w.title ?? '');
  const [subtitle, setSubtitle] = useState(w.subtitle ?? '');
  const key = ['chat-settings', settings.slug];
  const path = `collections/${encodeURIComponent(settings.slug)}/chat`;

  const save = useMutation({
    mutationFn: (body: SaveBody) => api<ChatSettings>(path, { method: 'PUT', body }),
    onSuccess: (s) => {
      qc.setQueryData(key, s);
      toast.success('Đã lưu cấu hình chat');
    },
    onError: (e) => toast.error(e.message)
  });
  const rotate = useMutation({
    mutationFn: () => api<ChatSettings>(`${path}/public-key`, { method: 'POST' }),
    onSuccess: (s) => {
      qc.setQueryData(key, s);
      toast.success('Đã cấp khóa công khai mới. Cập nhật lại mã nhúng trên website.');
    },
    onError: (e) => toast.error(e.message)
  });

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? '').trim();
    const difyAppKey = text('difyAppKey');
    save.mutate({
      enabled,
      ...(difyAppKey ? { difyAppKey } : {}),
      allowedOrigins: splitList(text('allowedOrigins')),
      systemPrompt: String(f.get('systemPrompt') ?? ''),
      // Ô trống hoặc 0 = không giới hạn
      limits: {
        storageBytes: Math.round(Number(text('limStorage') || 0) * 1048576),
        dailyMessages: Math.round(Number(text('limDaily') || 0)),
        monthlyTokens: Math.round(Number(text('limTokens') || 0) * 1000)
      },
      widget: {
        title,
        subtitle,
        avatarUrl,
        greeting: text('greeting'),
        placeholder: text('placeholder'),
        suggestions: text('suggestions')
          .split('\n')
          .map((x) => x.trim())
          .filter(Boolean),
        color,
        position: f.get('position') === 'left' ? 'left' : 'right'
      }
    });
  }

  const shownTitle = title || settings.name;

  return (
    <form onSubmit={submit} className='flex min-h-0 flex-1 flex-col'>
      <Tabs defaultValue='connect' className='flex min-h-0 flex-1 flex-col gap-0'>
        <div className='border-b px-6 pb-3'>
          <TabsList className='w-full'>
            <TabsTrigger value='connect'>
              <Icons.plug />
              Kết nối
            </TabsTrigger>
            <TabsTrigger value='look'>
              <Icons.media />
              Giao diện
            </TabsTrigger>
            <TabsTrigger value='limits'>
              <Icons.sparkles />
              Giới hạn
            </TabsTrigger>
            <TabsTrigger value='embed'>
              <Icons.code />
              Nhúng website
            </TabsTrigger>
          </TabsList>
        </div>

        <div className='min-h-0 flex-1 overflow-y-auto px-6 py-5'>
          {/* keepMounted: ô ở tab đang ẩn vẫn nằm trong form để FormData đọc được */}
          <TabsContent value='connect' keepMounted className='grid gap-6'>
            {!settings.difyConfigured && (
              <Alert variant='destructive'>
                <Icons.warning />
                <AlertDescription>Server chưa đặt DIFY_BASE_URL nên chưa chat được.</AlertDescription>
              </Alert>
            )}
            <Label className='hover:bg-muted/50 flex cursor-pointer items-center justify-between gap-4 rounded-xl border p-4 font-normal transition-colors'>
              <span className='grid gap-0.5'>
                <span className='font-medium'>Bật chat</span>
                <span className='text-muted-foreground text-xs'>Tắt thì widget và API chat trả lỗi, dữ liệu vẫn giữ.</span>
              </span>
              <Switch checked={enabled} onCheckedChange={setEnabled} />
            </Label>
            <Section title='App Dify' description='Platform gọi Dify phía sau, người dùng không thấy khóa này.'>
              <FormField
                label='Khóa API của app Dify'
                htmlFor='difyAppKey'
                hint='Trong Dify: mở app, chọn API Access, tạo API Key. Khóa được mã hóa và không hiển thị lại.'
              >
                <Input
                  id='difyAppKey'
                  name='difyAppKey'
                  type='password'
                  autoComplete='off'
                  placeholder={settings.hasDifyKey ? 'Đã lưu (mã hóa). Để trống để giữ nguyên' : 'app-…'}
                />
              </FormField>
            </Section>
            <Section
              title='Prompt hệ thống'
              description='Soạn prompt tại đây thay vì trong Dify. Platform gửi sang Dify ở mỗi lượt chat qua biến system_prompt.'
            >
              <FormField
                label='Prompt'
                htmlFor='systemPrompt'
                optional
                hint='Để trống thì Dify dùng prompt đặt sẵn trong app. Cần cài đặt một lần trong Dify: thêm biến system_prompt (kiểu Paragraph, không bắt buộc, độ dài tối đa đủ lớn) và chèn {{system_prompt}} vào prompt của app.'
              >
                <Textarea
                  id='systemPrompt'
                  name='systemPrompt'
                  rows={10}
                  maxLength={20000}
                  className='font-mono text-sm'
                  defaultValue={settings.systemPrompt ?? ''}
                  placeholder={'Bạn là trợ lý của GST. Chỉ trả lời dựa trên tài liệu được cung cấp. Nếu không có thông tin, hãy nói chưa có dữ liệu.'}
                />
              </FormField>
            </Section>
            <Section title='Bảo mật' description='Chỉ các website trong danh sách mới dùng được khóa công khai.'>
              <FormField label='Website được phép nhúng' htmlFor='allowedOrigins' hint='Mỗi dòng một địa chỉ, gồm cả http/https. Dùng *. cho mọi tên miền con.'>
                <Textarea
                  id='allowedOrigins'
                  name='allowedOrigins'
                  rows={3}
                  className='font-mono text-sm'
                  defaultValue={settings.allowedOrigins.join('\n')}
                  placeholder={'https://gst.vn\nhttps://*.gst.vn'}
                />
              </FormField>
            </Section>
          </TabsContent>

          <TabsContent value='look' keepMounted className='grid gap-6'>
            <WidgetPreview title={shownTitle} subtitle={subtitle || DEFAULT_SUBTITLE} avatarUrl={avatarUrl} color={color} />

            <Section title='Nhận diện bot'>
              <FormField label='Ảnh đại diện' optional>
                <AvatarUpload value={avatarUrl} onChange={setAvatarUrl} />
              </FormField>
              <div className='grid gap-4 sm:grid-cols-2'>
                <FormField label='Tên bot' htmlFor='title' hint='Hiện ở đầu khung chat và trên mỗi tin nhắn của bot.'>
                  <Input id='title' value={title} onChange={(e) => setTitle(e.target.value)} placeholder={settings.name} maxLength={80} />
                </FormField>
                <FormField label='Dòng mô tả' htmlFor='subtitle' optional>
                  <Input id='subtitle' value={subtitle} onChange={(e) => setSubtitle(e.target.value)} placeholder={DEFAULT_SUBTITLE} maxLength={120} />
                </FormField>
              </div>
            </Section>

            <Section title='Hội thoại'>
              <FormField label='Lời chào' htmlFor='greeting'>
                <Textarea id='greeting' name='greeting' rows={2} defaultValue={w.greeting} placeholder='Xin chào! Tôi có thể giúp gì cho bạn?' />
              </FormField>
              <FormField label='Câu hỏi gợi ý' htmlFor='suggestions' optional hint='Mỗi dòng một câu, tối đa 6. Hiện thành nút bấm khi người dùng chưa hỏi gì.'>
                <Textarea
                  id='suggestions'
                  name='suggestions'
                  rows={3}
                  defaultValue={w.suggestions?.join('\n')}
                  placeholder={'Gieo mạ khi nào là tốt nhất?\nCách bón phân cho ngô?'}
                />
              </FormField>
              <FormField label='Chữ gợi ý trong ô nhập' htmlFor='placeholder'>
                <Input id='placeholder' name='placeholder' defaultValue={w.placeholder} placeholder='Nhập câu hỏi…' />
              </FormField>
            </Section>

            <Section title='Hiển thị'>
              <div className='grid gap-4 sm:grid-cols-2'>
                <FormField label='Màu chủ đạo' htmlFor='color'>
                  <div className='flex gap-2'>
                    <Input type='color' value={color} onChange={(e) => setColor(e.target.value)} className='w-12 shrink-0 p-1' aria-label='Chọn màu' />
                    <Input id='color' value={color} onChange={(e) => setColor(e.target.value)} className='font-mono' />
                  </div>
                </FormField>
                <FormField label='Vị trí nút chat' htmlFor='position'>
                  <NativeSelect id='position' name='position' defaultValue={w.position ?? 'right'}>
                    <NativeSelectOption value='right'>Góc phải</NativeSelectOption>
                    <NativeSelectOption value='left'>Góc trái</NativeSelectOption>
                  </NativeSelect>
                </FormField>
              </div>
            </Section>
          </TabsContent>

          <TabsContent value='limits' keepMounted className='grid gap-6'>
            <Section title='Dung lượng dữ liệu' description='Tính theo mức chiếm DB thực tế (bài, đoạn, vector) của các bài chatbot này đọc. Hết hạn mức thì các nguồn liên quan không nhận thêm bài.'>
              <p className='text-sm'>
                Đang dùng <span className='font-semibold'>{formatBytes(settings.usedBytes ?? 0)}</span>
                {settings.limits.storageBytes ? ` / ${formatBytes(settings.limits.storageBytes)}` : ' (không giới hạn)'}
              </p>
              <FormField label='Giới hạn dung lượng (MB)' htmlFor='limStorage' optional hint='Để trống hoặc 0 = không giới hạn.'>
                <Input id='limStorage' name='limStorage' type='number' min={0} defaultValue={settings.limits.storageBytes ? Math.round(settings.limits.storageBytes / 1048576) : ''} />
              </FormField>
            </Section>
            <Section title='Mức sử dụng chat' description='Chặn khi vượt hạn mức để tránh tốn chi phí ngoài ý muốn. Người dùng thấy thông báo hết lượt.'>
              <div className='grid gap-4 sm:grid-cols-2'>
                <FormField label='Số câu trả lời mỗi ngày' htmlFor='limDaily' optional>
                  <Input id='limDaily' name='limDaily' type='number' min={0} defaultValue={settings.limits.dailyMessages ?? ''} />
                </FormField>
                <FormField label='Token mỗi tháng (nghìn)' htmlFor='limTokens' optional hint='Ví dụ 500 = 500.000 token.'>
                  <Input id='limTokens' name='limTokens' type='number' min={0} defaultValue={settings.limits.monthlyTokens ? Math.round(settings.limits.monthlyTokens / 1000) : ''} />
                </FormField>
              </div>
            </Section>
          </TabsContent>

          <TabsContent value='embed' keepMounted className='grid gap-6'>
            {settings.embedSnippet ? (
              <>
                <CopyField
                  label='Mã nhúng vào website'
                  value={settings.embedSnippet}
                  multiline
                  hint='Dán trước thẻ đóng </body> trên các website đã khai báo ở tab Kết nối.'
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
                <Alert>
                  <Icons.info />
                  <AlertDescription>
                    Máy chủ khác gọi chat qua API: <code className='font-mono'>POST /api/v1/chat/{settings.slug}</code> với khóa Knowledge của chatbot.
                  </AlertDescription>
                </Alert>
              </>
            ) : (
              <div className='text-muted-foreground flex flex-col items-center gap-2 rounded-xl border border-dashed p-8 text-center text-sm'>
                <Icons.code className='size-6' />
                Bật chat, nhập khóa Dify và bấm Lưu để nhận mã nhúng website.
              </div>
            )}
          </TabsContent>
        </div>
      </Tabs>

      <DialogFooter className='m-0 px-6 py-4'>
        <Button type='button' variant='outline' onClick={onDone}>
          Đóng
        </Button>
        <Button type='submit' disabled={save.isPending}>
          {save.isPending && <Icons.spinner className='animate-spin' />}
          Lưu thay đổi
        </Button>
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
  const s = settings.data;
  return (
    <Dialog open={!!slug} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className='flex max-h-[90dvh] flex-col gap-0 p-0 sm:max-w-2xl'>
        <DialogHeader className='flex-row items-center gap-3 p-6 pb-4'>
          {s && <BotAvatar src={s.widget.avatarUrl} color={s.widget.color ?? DEFAULT_COLOR} />}
          <div className='grid min-w-0 gap-1 text-left'>
            <DialogTitle className='flex items-center gap-2'>
              <span className='truncate'>{s?.widget.title || s?.name || 'Chat và nhúng website'}</span>
              {s && <Badge variant={s.chatEnabled ? 'default' : 'secondary'}>{s.chatEnabled ? 'Đang bật' : 'Đang tắt'}</Badge>}
            </DialogTitle>
            <DialogDescription>
              Chatbot <span className='font-mono'>{slug}</span>. Người dùng chỉ thấy platform, Dify chạy phía sau.
            </DialogDescription>
          </div>
        </DialogHeader>
        {settings.isLoading && (
          <div className='grid gap-3 px-6 pb-6'>
            <Skeleton className='h-9 w-full' />
            <Skeleton className='h-20 w-full' />
            <Skeleton className='h-32 w-full' />
          </div>
        )}
        {settings.error && <p className='text-destructive px-6 pb-6 text-sm'>{settings.error.message}</p>}
        {s && <SettingsForm key={s.slug} settings={s} onDone={onClose} />}
      </DialogContent>
    </Dialog>
  );
}
