'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Icons } from '@/components/icons';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Switch } from '@/components/ui/switch';
import { TabsContent } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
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
  citationMinSimilarity: number | null;
};

export const DEFAULT_COLOR = '#16a34a';
const DEFAULT_SUBTITLE = 'Trực tuyến · trả lời ngay';

/** Khối nội dung có tiêu đề nhỏ, dùng để chia các phần trong một tab. */
function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className='grid gap-4'>
      <div>
        <h3 className='text-sm font-medium'>{title}</h3>
        {description && <p className='text-muted-foreground text-xs'>{description}</p>}
      </div>
      {children}
    </section>
  );
}

/** Ảnh đại diện bot, không có ảnh thì dùng biểu tượng robot như widget. */
/** Các tab cấu hình chat; trang chi tiết đặt thanh tab, form này chứa phần nội dung. */
export const CHAT_TABS = [
  { value: 'connect', label: 'Prompt và kết nối', icon: Icons.plug },
  { value: 'look', label: 'Giao diện', icon: Icons.media },
  { value: 'limits', label: 'Giới hạn', icon: Icons.sparkles },
  { value: 'embed', label: 'Nhúng website', icon: Icons.code }
] as const;

export function BotAvatar({ src, color, className }: { src?: string; color: string; className?: string }) {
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
          <p className='truncate text-sm font-medium'>{title}</p>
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

/** Cấu hình chat của chatbot: kết nối Dify và prompt, giao diện widget, giới hạn, mã nhúng. */
export function ChatSettingsForm({ settings, hidden }: { settings: ChatSettings; hidden?: boolean }) {
  const [dirty, setDirty] = useState(false);
  const qc = useQueryClient();
  const confirm = useConfirm();
  const w = settings.widget;
  const [enabled, setEnabled] = useState(settings.chatEnabled);
  const [followUps, setFollowUps] = useState(!!w.followUps);
  const [color, setColor] = useState(w.color ?? DEFAULT_COLOR);
  const [avatarUrl, setAvatarUrl] = useState(w.avatarUrl ?? '');
  const [title, setTitle] = useState(w.title ?? '');
  const [subtitle, setSubtitle] = useState(w.subtitle ?? '');
  const [suggestions, setSuggestions] = useState<string[]>(w.suggestions?.length ? w.suggestions : ['']);
  const key = ['chat-settings', settings.slug];
  const path = `collections/${encodeURIComponent(settings.slug)}/chat`;

  const save = useMutation({
    mutationFn: (body: SaveBody) => api<ChatSettings>(path, { method: 'PUT', body }),
    onSuccess: (s) => {
      qc.setQueryData(key, s);
      setDirty(false);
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
      citationMinSimilarity: text('citeMin') ? Number(text('citeMin')) : null,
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
        suggestions: suggestions.map((x) => x.trim()).filter(Boolean),
        followUps,
        color,
        position: f.get('position') === 'left' ? 'left' : 'right'
      }
    });
  }

  return (
    <form onSubmit={submit} onInput={() => setDirty(true)} className={cn('grid gap-4', hidden && 'hidden')}>
          {/* keepMounted: ô ở tab đang ẩn vẫn nằm trong form để FormData đọc được */}
          <TabsContent value='connect' keepMounted className='bg-card grid gap-6 rounded-[var(--console-radius-card)] border p-5'>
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
              <Switch checked={enabled} onCheckedChange={(v) => { setEnabled(v); setDirty(true); }} />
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
            <Section title='Dòng nguồn' description='Cuối câu trả lời, bot dẫn các bài đã dùng kèm đường link.'>
              <FormField
                label='Độ khớp tối thiểu'
                htmlFor='citeMin'
                optional
                hint='Từ 0.3 đến 0.95, để trống dùng mặc định 0.65. Cao hơn thì ít nguồn hơn nhưng đúng hơn; câu hỏi cụt thường khớp nhầm ở khoảng 0.5 đến 0.6.'
              >
                <Input
                  id='citeMin'
                  name='citeMin'
                  type='number'
                  inputMode='decimal'
                  min={0.3}
                  max={0.95}
                  step={0.05}
                  className='w-32'
                  defaultValue={settings.citationMinSimilarity ?? ''}
                  placeholder='0.65'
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

          <TabsContent value='look' keepMounted className='bg-card grid gap-6 rounded-[var(--console-radius-card)] border p-5'>

            <Section title='Nhận diện bot'>
              <FormField label='Ảnh đại diện' optional>
                <AvatarUpload value={avatarUrl} onChange={(v) => { setAvatarUrl(v); setDirty(true); }} />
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
                <div className='grid gap-2'>
                  {suggestions.map((suggestion, index) => (
                    <div key={index} className='flex items-center gap-2'>
                      <Input value={suggestion} placeholder={index === 0 ? 'Gieo mạ khi nào là tốt nhất?' : 'Nhập câu hỏi gợi ý...'} onChange={(e) => setSuggestions((items) => items.map((item, i) => i === index ? e.target.value : item))} maxLength={200} aria-label={`Câu hỏi gợi ý ${index + 1}`} />
                      <Button type='button' variant='ghost' size='icon-sm' aria-label='Xóa câu hỏi gợi ý' onClick={() => setSuggestions((items) => items.length > 1 ? items.filter((_, i) => i !== index) : [''])}>
                        <Icons.trash />
                      </Button>
                    </div>
                  ))}
                  <Button type='button' variant='outline' size='sm' className='w-fit' disabled={suggestions.length >= 6} onClick={() => setSuggestions((items) => [...items, ''])}>
                    <Icons.add /> Thêm câu hỏi
                  </Button>
                </div>
              </FormField>
              <Label className='hover:bg-muted/50 flex cursor-pointer items-center justify-between gap-4 rounded-xl border p-4 font-normal transition-colors'>
                <span className='grid gap-0.5'>
                  <span className='font-medium'>Gợi ý sau mỗi câu trả lời</span>
                  <span className='text-muted-foreground text-xs'>Câu hỏi liên quan soạn sẵn từ tài liệu. Quản lý ở trang Câu hỏi gợi ý.</span>
                </span>
                <Switch checked={followUps} onCheckedChange={(v) => { setFollowUps(v); setDirty(true); }} />
              </Label>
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

          <TabsContent value='limits' keepMounted className='bg-card grid gap-6 rounded-[var(--console-radius-card)] border p-5'>
            <Section title='Dung lượng dữ liệu' description='Tính theo mức chiếm DB thực tế (bài, đoạn, vector) của các bài chatbot này đọc. Hết hạn mức thì các nguồn liên quan không nhận thêm bài.'>
              <p className='text-sm'>
                Đang dùng <span className='font-medium'>{formatBytes(settings.usedBytes ?? 0)}</span>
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

          <TabsContent value='embed' keepMounted className='bg-card grid gap-6 rounded-[var(--console-radius-card)] border p-5'>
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

      {/* Thanh lưu dính đáy màn hình để không phải cuộn xuống tìm nút */}
      <div className='bg-background sticky bottom-0 z-10 -mx-1 flex items-center justify-between gap-3 border-t px-1 py-3'>
        <span className={cn('text-xs', dirty ? 'text-warning' : 'text-muted-foreground')}>
          {dirty ? 'Có thay đổi chưa lưu' : 'Mọi thay đổi đã được lưu'}
        </span>
        <Button type='submit' disabled={save.isPending || !dirty}>
          {save.isPending && <Icons.spinner className='animate-spin' />}
          Lưu thay đổi
        </Button>
      </div>
    </form>
  );
}
