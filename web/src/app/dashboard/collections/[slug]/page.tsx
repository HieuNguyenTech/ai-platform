'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
import { useConfirm } from '@/components/admin/confirm';
import { MemoryPanel } from '@/components/admin/memory-panel';
import { DirectChatPanel } from '@/components/admin/direct-chat';
import { PageHeader } from '@/components/admin/page-header';
import { RowActions } from '@/components/admin/row-actions';
import { SecretDialog } from '@/components/admin/secret-dialog';
import { StatCard } from '@/components/admin/stat-card';
import { StatusBadge } from '@/components/admin/status-badge';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { api, type ChatSettings, type Collection } from '@/lib/api';
import { formatBytes, formatNumber, formatRelative } from '@/lib/format';
import { cn } from '@/lib/utils';

const CHAT_TAB_VALUES: string[] = CHAT_TABS.map((t) => t.value);

type Step = { ok: boolean; title: string; hint: string; tab: string; optional?: boolean };

/** Việc cần làm để chatbot chạy được, bấm để nhảy tới đúng tab. Bước bắt buộc đầu tiên chưa xong được nhấn mạnh. */
function Readiness({ steps, onGo }: { steps: Step[]; onGo: (tab: string) => void }) {
  const done = steps.filter((s) => s.ok).length;
  const next = steps.findIndex((s) => !s.ok && !s.optional);
  return (
    <Card className='gap-0 py-0'>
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

/**
 * Trang chi tiết chatbot. Cả trang chỉ có MỘT thanh cuộn (của trang): nội dung bên trái chia thành các tab ngắn,
 * khung chat bên phải dính theo viewport, nút lưu dính đáy màn hình.
 */
export default function CollectionPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const router = useRouter();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [tab, setTab] = useState('overview');
  const [secret, setSecret] = useState<string | null>(null);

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

  const rotate = useMutation({
    mutationFn: () =>
      api<{ apiKey: string }>(`collections/${encodeURIComponent(slug)}/rotate-key`, {
        method: 'POST'
      }),
    onSuccess: (r) => setSecret(r.apiKey),
    onError: (e) => toast.error(e.message)
  });
  const remove = useMutation({
    mutationFn: () => api(`collections/${encodeURIComponent(slug)}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Đã xóa chatbot');
      qc.invalidateQueries({ queryKey: ['collections'] });
      router.push('/dashboard/collections');
    },
    onError: (e) => toast.error(e.message)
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
        actions={
          c && (
            <RowActions
              actions={[
                {
                  label: 'Cấp khóa Knowledge mới',
                  icon: Icons.key,
                  onClick: async () => {
                    if (
                      await confirm({
                        title: `Cấp khóa mới cho “${c.name}”?`,
                        description:
                          'Khóa cũ (Dify External Knowledge, API chat phía server) mất hiệu lực ngay.',
                        confirmLabel: 'Cấp khóa mới',
                        destructive: true
                      })
                    )
                      rotate.mutate();
                  }
                },
                'separator',
                {
                  label: 'Xóa chatbot',
                  icon: Icons.trash,
                  destructive: true,
                  onClick: async () => {
                    if (
                      await confirm({
                        title: `Xóa chatbot “${c.name}”?`,
                        description:
                          'Dify, widget và các hệ thống đang dùng khóa của chatbot này sẽ ngừng hoạt động. Dữ liệu bài viết không bị xóa.',
                        confirmLabel: 'Xóa',
                        destructive: true
                      })
                    )
                      remove.mutate();
                  }
                }
              ]}
            />
          )
        }
      />

      <div className='grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_400px]'>
        <Tabs value={tab} onValueChange={(v) => setTab(String(v))} className='min-w-0 gap-5'>
          <div className='-mx-1 overflow-x-auto px-1'>
            <TabsList variant='line' className='w-max border-b'>
              <TabsTrigger value='overview'>Tổng quan</TabsTrigger>
              <TabsTrigger value='data'>Dữ liệu</TabsTrigger>
              <TabsTrigger value='memory'>Bộ nhớ</TabsTrigger>
              {CHAT_TABS.map((t) => (
                <TabsTrigger key={t.value} value={t.value}>
                  {t.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>

          <TabsContent value='overview' className='grid gap-5'>
            {c && s ? (
              <Readiness steps={steps} onGo={setTab} />
            ) : (
              <Skeleton className='h-56 w-full rounded-xl' />
            )}
            <div className='grid gap-4 sm:grid-cols-2'>
              <StatCard
                label='Số bài đang đọc'
                value={formatNumber(c?.matchingArticles)}
                hint='Khớp các nguồn đã chọn'
                loading={bot.isLoading}
              />
              <StatCard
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
                tone={s?.chatEnabled ? 'success' : 'neutral'}
                label='Chat'
                value={s ? (s.chatEnabled ? 'Đang bật' : 'Đang tắt') : '—'}
                hint={s?.hasDifyKey ? 'Đã có khóa Dify' : 'Chưa có khóa Dify'}
                loading={chat.isLoading}
              />
              <StatCard
                label='Cập nhật'
                value={c ? formatRelative(c.updatedAt) : '—'}
                loading={bot.isLoading}
              />
            </div>
            {s && (
              <Card className='flex-row items-center gap-3 p-4'>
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

          {chat.error && <p className='text-destructive text-sm'>{chat.error.message}</p>}
          {s ? (
            <ChatSettingsForm key={s.slug} settings={s} hidden={!CHAT_TAB_VALUES.includes(tab)} />
          ) : (
            CHAT_TAB_VALUES.includes(tab) && <Skeleton className='h-64 w-full' />
          )}
        </Tabs>

        {/* Dính theo viewport: top = chiều cao header + khoảng hở, cao đúng phần còn lại nên không tạo thêm thanh cuộn của trang */}
        <div className='h-[600px] xl:sticky xl:top-[calc(var(--header-height)+0.75rem)] xl:h-[calc(100dvh-var(--header-height)-1.5rem)]'>
          <DirectChatPanel slug={slug} settings={s} />
        </div>
      </div>

      <SecretDialog
        title='Khóa Knowledge của chatbot'
        description='Dùng cho Dify (External Knowledge API) và cho máy chủ gọi API chat.'
        value={secret}
        onClose={() => setSecret(null)}
        extra={
          <div className='bg-muted/50 grid gap-1 rounded-lg p-3 text-sm'>
            <span className='font-medium'>
              Khai báo trong Dify → Knowledge → External Knowledge API
            </span>
            <span className='text-muted-foreground'>
              Endpoint:{' '}
              <code className='font-mono text-xs'>http://gst-ai-app:3100/api/v1/kb/{slug}</code>
            </span>
            <span className='text-muted-foreground'>API Key: khóa ở trên</span>
          </div>
        }
      />
    </>
  );
}
