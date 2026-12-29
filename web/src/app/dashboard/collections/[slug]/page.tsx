'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { use, useState } from 'react';
import { toast } from 'sonner';
import {
  BotAvatar,
  CHAT_TABS,
  ChatSettingsForm,
  DEFAULT_COLOR
} from '@/components/admin/chat-settings-form';
import { CollectionForm } from '@/components/admin/collection-form';
import { useCollectionActions } from '@/components/admin/collection-actions';
import { MemoryPanel } from '@/components/admin/memory-panel';
import { PageHeader } from '@/components/admin/page-header';
import { RowActions } from '@/components/admin/row-actions';
import { StatCard } from '@/components/admin/stat-card';
import { StatusBadge } from '@/components/admin/status-badge';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { api, type ChatSettings, type Collection } from '@/lib/api';
import { formatBytes, formatNumber, formatRelative } from '@/lib/format';
import { cn } from '@/lib/utils';
import { ChannelConnectionSettings } from '@/components/admin/channel-connection-settings';
import { ZaloConnectionForm } from '@/components/admin/zalo-connection-form';
import { CodeBlock } from '@/components/admin/copy';
import { FacebookConnectionForm } from '@/components/admin/facebook-connection-form';
import { ChannelTabs, type ChannelTabValue } from '@/components/admin/channel-tabs';
import { DirectChatPanel } from '@/components/admin/direct-chat';

const CHAT_TAB_VALUES: string[] = CHAT_TABS.map((t) => t.value);

type Step = { ok: boolean; title: string; hint: string; tab: string; optional?: boolean };

function ChannelConnections({ slug }: { slug: string }) {
  const qc = useQueryClient();
  const channels = useQuery({ queryKey: ['engagement-channels'], queryFn: () => api<any[]>('engagement/channels') });
  const [channel, setChannel] = useState('telegram');
  const [name, setName] = useState('');
  const [account, setAccount] = useState('');
  const [secret, setSecret] = useState('');
  const [appId, setAppId] = useState('');
  const [appSecret, setAppSecret] = useState('');
  const [oaSecretKey, setOaSecretKey] = useState('');
  const [refreshToken, setRefreshToken] = useState('');
  const [verifyToken, setVerifyToken] = useState('');
  const [saving, setSaving] = useState(false);
  async function save(e: React.FormEvent) { e.preventDefault(); setSaving(true); try { const credentials = channel === 'zalo' ? JSON.stringify({ appId, appSecret, oaSecretKey, refreshToken }) : secret; await api('engagement/channels', { method: 'POST', body: { channel, name, externalAccountId: account, credentials, settings: { collectionSlug: slug } } }); toast.success('Đã lưu kết nối'); setName(''); setAccount(''); setSecret(''); setAppId(''); setAppSecret(''); setOaSecretKey(''); setRefreshToken(''); qc.invalidateQueries({ queryKey: ['engagement-channels'] }); } catch (err) { toast.error((err as Error).message); } finally { setSaving(false); } }
  return <Card className='p-5'><div className='mb-5'><h3 className='font-medium'>Kênh giao tiếp</h3><p className='text-muted-foreground text-sm'>Kết nối các kênh để đưa tin nhắn vào Inbox tập trung. Website Chat đã được tích hợp sẵn.</p></div><div className='mb-6 grid gap-3 sm:grid-cols-3'>{['zalo','facebook','telegram'].map((x) => { const count = channels.data?.filter((c) => c.channel === x).length ?? 0; return <div key={x} className='rounded-lg border p-4'><div className='flex items-center justify-between'><span className='font-medium capitalize'>{x}</span><span className={`rounded-full px-2 py-0.5 text-xs ${count ? 'bg-success/15 text-success' : 'bg-muted text-muted-foreground'}`}>{count ? 'Đã kết nối' : 'Chưa kết nối'}</span></div><p className='text-muted-foreground mt-2 text-xs'>{count} tài khoản đang hoạt động</p></div>; })}</div><form onSubmit={save} className='grid gap-4 border-t pt-5'><h4 className='text-sm font-medium'>Thêm kết nối</h4><div className='grid gap-4 sm:grid-cols-2'><label className='grid gap-1.5 text-sm'>Kênh<select value={channel} onChange={e=>setChannel(e.target.value)} className='h-9 rounded-md border bg-transparent px-3'><option value='zalo'>Zalo OA</option><option value='facebook'>Facebook Messenger</option><option value='telegram'>Telegram</option></select></label><label className='grid gap-1.5 text-sm'>Tên kết nối<input value={name} onChange={e=>setName(e.target.value)} required placeholder='Ví dụ: OA chính' className='h-9 rounded-md border bg-transparent px-3'/></label><label className='grid gap-1.5 text-sm'>ID tài khoản (tùy chọn)<input value={account} onChange={e=>setAccount(e.target.value)} className='h-9 rounded-md border bg-transparent px-3'/></label><label className='grid gap-1.5 text-sm'>Access token / credentials<input type='password' value={secret} onChange={e=>setSecret(e.target.value)} required className='h-9 rounded-md border bg-transparent px-3'/></label></div><div><Button type='submit' disabled={saving}>{saving?'Đang lưu...':'Lưu kết nối'}</Button></div></form></Card>;
}

function ConnectionHub({ slug, publicKey }: { slug: string; publicKey?: string | null }) {
  const [section, setSection] = useState<ChannelTabValue>('zalo');
  const base = typeof window !== 'undefined' ? window.location.origin : '';
  return <div className='grid gap-5'>
    <ChannelTabs value={section} onChange={setSection} />
    {section === 'zalo' ? <ZaloConnectionForm slug={slug} /> : section === 'facebook' ? <FacebookConnectionForm slug={slug} /> : <Card className='p-5'>
      <div className='mb-5'><h3 className='font-semibold'>API gọi trực tiếp chatbot</h3><p className='text-muted-foreground mt-1 text-sm'>Backend gọi endpoint bằng Knowledge Key để lượt chat được ghi nhận là API. Không dùng Public Widget Key cho API.</p></div>
      <div className='grid gap-5'>
        <div><p className='mb-2 text-sm font-medium'>Public Widget Key</p><CodeBlock label='X-Widget-Key' code={publicKey ?? 'Chưa có key — hãy bật chatbot để tạo key'} /><p className='text-muted-foreground mt-2 text-xs'>Key này dùng cho widget/frontend, không phải Dify key. Chỉ các domain trong Allowed Origins mới được gọi.</p></div>
        <div><p className='mb-2 text-sm font-medium'>Endpoint</p><CodeBlock label='POST' code={`${base}/api/v1/chat/${encodeURIComponent(slug)}`} /><p className='text-muted-foreground mt-2 text-xs'>Dùng header <code>Authorization: Bearer &lt;Knowledge Key&gt;</code>. Không cần <code>Origin</code> hoặc <code>X-Widget-Key</code>.</p></div>
        <div><p className='mb-2 text-sm font-medium'>Body JSON</p><CodeBlock label='application/json' code={'{\n  "message": "Câu hỏi của khách hàng",\n  "user": "customer-123",\n  "stream": false\n}'} /></div>
        <div><p className='mb-2 text-sm font-medium'>Response JSON khi stream=false</p><CodeBlock label='application/json' code={'{\n  "answer": "Nội dung trả lời của chatbot",\n  "conversationId": "baf3844f-610d-43a3-a5f1-cc5eb1139ed3",\n  "messageId": "2e1e0010-e093-4e5f-9f7e-20a2f2f2ca90",\n  "usage": {\n    "promptTokens": 978,\n    "completionTokens": 94,\n    "totalTokens": 1072\n  },\n  "citations": [],\n  "suggestions": []\n}'} /></div>
        <div><p className='mb-2 text-sm font-medium'>Lời chào và câu hỏi gợi ý</p><p className='text-muted-foreground mb-2 text-xs'>Lấy cấu hình hiển thị khi mở widget, không lấy từ API chat:</p><CodeBlock label='GET' code={`${base}/api/v1/chat/${encodeURIComponent(slug)}/config`} /><CodeBlock label='application/json' code={'{\n  "slug": "tu-van-goldseedtech",\n  "title": "Kim Duyên",\n  "subtitle": "Trực tuyến",\n  "greeting": "Tôi là nhân viên tư vấn GST",\n  "suggestions": [\n    "Khi nào gieo mạ tốt nhất?"\n  ]\n}'} /></div>
        <div><p className='mb-2 text-sm font-medium'>Ví dụ fetch frontend</p><CodeBlock label='javascript' code={`const response = await fetch(\n  "${base}/api/v1/chat/${encodeURIComponent(slug)}",\n  {\n    method: "POST",\n    headers: {\n      "Content-Type": "application/json",\n      "X-Widget-Key": PUBLIC_WIDGET_KEY\n    },\n    body: JSON.stringify({\n      message: "Xin chào",\n      user: "customer-123",\n      stream: false\n    })\n  }\n);\n\nconst data = await response.json();\nconsole.log(data.answer);`} /></div>
        <div><p className='mb-2 text-sm font-medium'>Ví dụ cURL</p><CodeBlock label='curl' code={`curl -X POST "${base}/api/v1/chat/${encodeURIComponent(slug)}" ^\n  -H "X-Widget-Key: <Public Widget Key>" ^\n  -H "Origin: https://your-site.com" ^\n  -H "Content-Type: application/json" ^\n  -d "{\\"message\\":\\"Xin chào\\",\\"user\\":\\"customer-123\\",\\"stream\\":false}"`} /></div>
        <div className='rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/20 dark:text-amber-200'>Public Widget Key có thể xuất hiện trong browser. Hãy giới hạn Allowed Origins, không dùng key này cho quyền quản trị hoặc dữ liệu nhạy cảm.</div>
      </div>
    </Card>}
  </div>;
}

/** Việc cần làm để chatbot chạy được, bấm để nhảy tới đúng tab. Bước bắt buộc đầu tiên chưa xong được nhấn mạnh. */
function Readiness({ steps, onGo }: { steps: Step[]; onGo: (tab: string) => void }) {
  const done = steps.filter((s) => s.ok).length;
  const next = steps.findIndex((s) => !s.ok && !s.optional);
  return (
    <Card className='border-border gap-0 py-0'>
      <div className='grid gap-3 border-b px-5 py-4'>
        <div className='flex items-baseline justify-between gap-3'>
          <h3 className='text-sm font-medium'>Mức sẵn sàng</h3>
          <span className='text-muted-foreground text-xs tabular-nums'>
            {done}/{steps.length} bước
          </span>
        </div>
        <Progress value={(done / steps.length) * 100} />
        <p className='text-muted-foreground text-xs'>
          {done === steps.length
            ? 'Chatbot đã sẵn sàng hoạt động'
            : 'Hoàn thành các bước bắt buộc để chatbot trả lời được'}
        </p>
      </div>
      <ul className='divide-y'>
        {steps.map((s, i) => (
          <li key={s.title} className='flex items-center gap-3 px-5 py-3'>
            <span
              className={cn(
                'flex size-5 shrink-0 items-center justify-center rounded-full border',
                s.ok
                  ? 'border-transparent bg-success text-background'
                  : i === next
                    ? 'border-foreground'
                    : 'border-border'
              )}
            >
              {s.ok && <Icons.check className='size-3' />}
            </span>
            <span className='grid min-w-0 flex-1'>
              <span className={cn('text-sm', s.ok ? 'text-muted-foreground' : 'font-medium')}>
                {s.title}
                {s.optional && (
                  <span className='text-muted-foreground ml-1.5 text-xs font-normal'>
                    Khuyến nghị
                  </span>
                )}
              </span>
              <span className='text-muted-foreground truncate text-xs'>{s.hint}</span>
            </span>
            {!s.ok && (
              <Button
                size='sm'
                variant={i === next ? 'default' : 'outline'}
                onClick={() => onGo(s.tab)}
              >
                Thiết lập
              </Button>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function ChatPreview({ settings }: { settings: ChatSettings }) {
  const [message, setMessage] = useState('');
  const [sentMessages, setSentMessages] = useState<string[]>([]);
  const widget = settings.widget;
  const color = widget.color ?? DEFAULT_COLOR;
  return (
    <Card className='flex min-h-0 flex-col overflow-hidden p-0 xl:sticky xl:top-0 xl:h-full'>
      <div className='flex items-center gap-3 px-4 py-3 text-white' style={{ background: color }}>
        <BotAvatar src={widget.avatarUrl} color={color} className='size-9 rounded-xl after:rounded-xl' />
        <div className='min-w-0'>
          <p className='truncate text-sm font-medium'>{widget.title || settings.name}</p>
          <p className='truncate text-xs opacity-85'>{widget.subtitle || 'Trực tuyến'}</p>
        </div>
        <Button
          type='button'
          size='icon-xs'
          variant='ghost'
          className='ml-auto rounded-full text-white hover:bg-white/20 hover:text-white'
          aria-label='Đặt lại cuộc trò chuyện'
          title='Đặt lại cuộc trò chuyện'
        >
          <Icons.refresh />
        </Button>
      </div>
      <div className='flex flex-1 flex-col justify-end gap-4 overflow-auto bg-muted/20 p-4'>
        {sentMessages.map((sent, index) => (
          <div key={`${sent}-${index}`} className='bg-primary text-primary-foreground ml-auto max-w-[85%] rounded-2xl rounded-br-sm px-3 py-2 text-sm'>
            {sent}
          </div>
        ))}
        <div className='flex items-end gap-2'>
          <BotAvatar src={widget.avatarUrl} color={color} className='size-7 rounded-lg after:rounded-lg' />
          <div className='bg-background max-w-[85%] rounded-2xl rounded-bl-md border px-3 py-2 text-sm'>
            {widget.greeting || 'Xin chào! Tôi có thể giúp gì cho bạn?'}
          </div>
        </div>
        {!!widget.suggestions?.length && (
          <div className='flex flex-wrap gap-2'>
            {widget.suggestions.slice(0, 3).map((suggestion) => (
              <button key={suggestion} type='button' className='bg-background text-muted-foreground hover:text-foreground rounded-full border px-3 py-1.5 text-xs'>
                {suggestion}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className='bg-background border-t p-3'>
        <form className='border-input focus-within:ring-ring/50 flex items-center gap-2 rounded-full border px-2 py-1 focus-within:ring-2' onSubmit={(e) => { e.preventDefault(); if (!message.trim()) return; setSentMessages((items) => [...items, message.trim()]); setMessage(''); }}>
          <Input size='sm' value={message} onChange={(e) => setMessage(e.target.value)} className='h-8 border-0 bg-transparent shadow-none focus-visible:ring-0' placeholder='Nhập câu hỏi...' />
          <Button type='submit' size='icon-sm' className='rounded-full' disabled={!message.trim()} aria-label='Gửi tin nhắn'><Icons.send /></Button>
        </form>
        <p className='text-muted-foreground mt-2 text-center text-[11px]'>Bản xem trước chatbot</p>
      </div>
    </Card>
  );
}

/**
 * Trang chi tiết chatbot. Cả trang chỉ có MỘT thanh cuộn (của trang): nội dung bên trái chia thành các tab ngắn,
 * khung chat bên phải dính theo viewport, nút lưu dính đáy màn hình.
 */
export default function CollectionPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const router = useRouter();
  const qc = useQueryClient();
  const [tab, setTab] = useState('overview');

  const bot = useQuery({
    queryKey: ['collection', slug],
    queryFn: () => api<Collection>(`collections/${encodeURIComponent(slug)}`)
  });
  const chat = useQuery({
    queryKey: ['chat-settings', slug],
    queryFn: () => api<ChatSettings>(`collections/${encodeURIComponent(slug)}/chat`)
  });
  const c = bot.data;
  const s = chat.data;

  const { actions, dialog } = useCollectionActions({
    onRemoved: () => router.push('/dashboard/collections')
  });

  if (bot.error) return <p className='text-destructive text-sm'>{bot.error.message}</p>;

  const steps: Step[] = [
    {
      ok: (c?.matchingArticles ?? 0) > 0,
      title: 'Có dữ liệu để đọc',
      hint: `${formatNumber(c?.matchingArticles ?? 0)} bài đang khớp các nguồn đã chọn`,
      tab: 'data'
    },
    {
      ok: !!s?.hasDifyKey,
      title: 'Kết nối app Dify',
      hint: 'Nhập khóa API của app Dify',
      tab: 'connect'
    },
    {
      ok: !!s?.chatEnabled,
      title: 'Bật chat',
      hint: 'Bật chat sau khi đã nhập khóa Dify',
      tab: 'connect'
    },
    {
      ok: !!s?.systemPrompt,
      title: 'Soạn prompt hệ thống',
      hint: 'Danh tính và cách trả lời của chatbot',
      tab: 'connect',
      optional: true
    },
    {
      ok: !!s?.allowedOrigins.length,
      title: 'Khai báo website được nhúng',
      hint: 'Chỉ cần khi nhúng widget lên website',
      tab: 'connect',
      optional: true
    }
  ];

  return (
    <>
      {/* Từ xl: workspace cao đúng bằng màn hình, mỗi bên cuộn riêng nên khung chat luôn thấy trọn vẹn, không phải kéo trang. */}
      <div className='grid gap-6 xl:h-[calc(100dvh-var(--header-height)-5rem)] xl:grid-rows-[minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_400px]'>
        <div className='flex min-w-0 flex-col gap-6 xl:min-h-0 xl:overflow-y-auto xl:pr-2'>
          <PageHeader
            title={
              c ? (
                <span className='flex flex-wrap items-center gap-2'>
                  {c.name}
                  <StatusBadge status={s?.chatEnabled ? 'enabled' : 'disabled'} />
                </span>
              ) : (
                <Skeleton className='h-7 w-56' />
              )
            }
            description={c && <span className='font-mono'>{c.slug}</span>}
            actions={c && <RowActions actions={actions(c)} />}
          />
          <Tabs value={tab} onValueChange={(v) => setTab(String(v))} className='min-w-0 gap-5'>
            <div className='bg-background sticky top-0 z-10 overflow-x-auto'>
              <TabsList className='bg-muted/60 relative z-20 w-max min-w-full justify-start gap-1 rounded-xl border border-border p-1'>
                <TabsTrigger value='overview'>Tổng quan</TabsTrigger>
                <TabsTrigger value='data'>Dữ liệu</TabsTrigger>
                <TabsTrigger value='memory'>Bộ nhớ</TabsTrigger>
                {CHAT_TABS.map((t) => (
                  <TabsTrigger key={t.value} value={t.value}>
                    {t.label}
                  </TabsTrigger>
                ))}
                <TabsTrigger value='channels'>Kênh kết nối</TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value='overview' className='grid gap-5'>
              <Card className='hidden overflow-hidden border-primary/20 bg-gradient-to-br from-primary/10 via-background to-background'>
                <div className='flex flex-wrap items-center justify-between gap-4 p-5'>
                  <div className='flex min-w-0 items-center gap-3'>
                    {s ? <BotAvatar src={s.widget.avatarUrl} color={s.widget.color ?? DEFAULT_COLOR} className='size-14 shrink-0 rounded-2xl after:rounded-2xl' /> : <Skeleton className='size-14 rounded-2xl' />}
                    <div className='min-w-0'><p className='text-muted-foreground text-xs font-medium uppercase tracking-wide'>Trạng thái chatbot</p><h2 className='truncate text-xl font-semibold'>{c?.name ?? 'Đang tải...'}</h2><p className='text-muted-foreground truncate text-sm'>{s?.chatEnabled ? 'Sẵn sàng nhận và trả lời câu hỏi' : 'Chưa sẵn sàng hoạt động'}</p></div>
                  </div>
                  <div className='flex gap-2'><Button size='sm' onClick={() => setTab('chat')}>Chat thử</Button><Button size='sm' variant='outline' onClick={() => setTab('connect')}>Cấu hình</Button></div>
                </div>
              </Card>
              <div className='grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4'>
                <StatCard
                  compact
                  label='Số bài đang đọc'
                  value={formatNumber(c?.matchingArticles)}
                  hint='Khớp các nguồn đã chọn'
                  loading={bot.isLoading}
                />
                <StatCard
                  compact
                  label='Dung lượng'
                  value={formatBytes(s?.usedBytes)}
                  hint={
                    s?.limits.storageBytes
                      ? `Giới hạn ${formatBytes(s.limits.storageBytes)}`
                      : 'Không giới hạn'
                  }
                  loading={chat.isLoading}
                />
                <StatCard
                  compact
                  tone={s?.chatEnabled ? 'success' : 'neutral'}
                  label='Chat'
                  value={s ? (s.chatEnabled ? 'Đang bật' : 'Đang tắt') : '—'}
                  hint={s?.hasDifyKey ? 'Đã có khóa Dify' : 'Chưa có khóa Dify'}
                  loading={chat.isLoading}
                />
                <StatCard
                  compact
                  label='Cập nhật'
                  value={c ? formatRelative(c.updatedAt) : '—'}
                  loading={bot.isLoading}
                />
              </div>
              {c && s ? (
                <Readiness steps={steps} onGo={setTab} />
              ) : (
                <Skeleton className='h-56 w-full rounded-xl' />
              )}
              {s && (
                <Card className='hidden flex-row items-center gap-3 p-4'>
                  <BotAvatar
                    src={s.widget.avatarUrl}
                    color={s.widget.color ?? DEFAULT_COLOR}
                    className='size-10 rounded-xl after:rounded-xl'
                  />
                  <div className='grid min-w-0'>
                    <span className='truncate text-sm font-medium'>{s.widget.title || s.name}</span>
                    <span className='text-muted-foreground truncate text-xs'>
                      {s.widget.greeting || 'Chưa đặt lời chào'}
                    </span>
                  </div>
                  <Button
                    size='sm'
                    variant='outline'
                    className='ml-auto'
                    onClick={() => setTab('look')}
                  >
                    Sửa giao diện
                  </Button>
                </Card>
              )}
            </TabsContent>

            <TabsContent value='data'>
              <Card className='p-5'>
                {c ? (
                  <CollectionForm
                    key={`${c.slug}-${c.updatedAt}`}
                    current={c}
                    onSaved={(r) => {
                      toast.success(
                        `Đã lưu, chatbot đang đọc ${formatNumber(r.matchingArticles)} bài`
                      );
                      qc.invalidateQueries({ queryKey: ['collection', slug] });
                      qc.invalidateQueries({ queryKey: ['collections'] });
                      qc.invalidateQueries({ queryKey: ['chat-settings', slug] });
                    }}
                  />
                ) : (
                  <Skeleton className='h-48 w-full' />
                )}
              </Card>
            </TabsContent>

            <TabsContent value='memory'>
              <MemoryPanel slug={slug} />
            </TabsContent>

            <TabsContent value='channels'>
              <ConnectionHub slug={slug} publicKey={s?.publicKey} />
            </TabsContent>

            {chat.error && <p className='text-destructive text-sm'>{chat.error.message}</p>}
            {s ? (
              <ChatSettingsForm key={s.slug} settings={s} hidden={!CHAT_TAB_VALUES.includes(tab)} />
            ) : (
              CHAT_TAB_VALUES.includes(tab) && <Skeleton className='h-64 w-full' />
            )}
          </Tabs>
        </div>

        <aside className='hidden min-h-0 xl:block'>
          {s ? <DirectChatPanel slug={slug} settings={s} /> : <Skeleton className='h-full min-h-96 w-full rounded-xl' />}
        </aside>

      </div>

      {dialog}
    </>
  );
}
