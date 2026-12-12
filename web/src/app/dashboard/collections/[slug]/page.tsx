'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { use, useState } from 'react';
import { toast } from 'sonner';
import { BotAvatar, ChatSettingsForm, DEFAULT_COLOR } from '@/components/admin/chat-settings-form';
import { CollectionForm } from '@/components/admin/collection-form';
import { useConfirm } from '@/components/admin/confirm';
import { DirectChatPanel } from '@/components/admin/direct-chat';
import { PageHeader } from '@/components/admin/page-header';
import { SecretDialog } from '@/components/admin/secret-dialog';
import { Section } from '@/components/admin/section';
import { StatCard } from '@/components/admin/stat-card';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { api, type ChatSettings, type Collection } from '@/lib/api';
import { formatBytes, formatNumber, formatRelative } from '@/lib/format';

/** Trang chi tiết chatbot: thông tin, dữ liệu được đọc, cấu hình chat; bên phải luôn có khung chat thử. */
export default function CollectionPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const router = useRouter();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [secret, setSecret] = useState<string | null>(null);

  const bot = useQuery({ queryKey: ['collection', slug], queryFn: () => api<Collection>(`collections/${encodeURIComponent(slug)}`) });
  const chat = useQuery({ queryKey: ['chat-settings', slug], queryFn: () => api<ChatSettings>(`collections/${encodeURIComponent(slug)}/chat`) });
  const c = bot.data;
  const s = chat.data;

  const rotate = useMutation({
    mutationFn: () => api<{ apiKey: string }>(`collections/${encodeURIComponent(slug)}/rotate-key`, { method: 'POST' }),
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

  return (
    <>
      <PageHeader
        icon={Icons.robot}
        title={c ? c.name : <Skeleton className='h-7 w-56' />}
        description={c && <span className='font-mono'>{c.slug}</span>}
        actions={
          <>
            <Button variant='outline' nativeButton={false} render={<Link href='/dashboard/collections' />}>
              <Icons.chevronLeft />
              Danh sách chatbot
            </Button>
            {c && (
              <>
                <Button
                  variant='outline'
                  onClick={async () => {
                    if (
                      await confirm({
                        title: `Cấp khóa mới cho “${c.name}”?`,
                        description: 'Khóa cũ (Dify External Knowledge, API chat phía server) mất hiệu lực ngay.',
                        confirmLabel: 'Cấp khóa mới',
                        destructive: true
                      })
                    )
                      rotate.mutate();
                  }}
                >
                  <Icons.key />
                  Khóa Knowledge mới
                </Button>
                <Button
                  variant='outline'
                  className='text-destructive'
                  onClick={async () => {
                    if (
                      await confirm({
                        title: `Xóa chatbot “${c.name}”?`,
                        description: 'Dify, widget và các hệ thống đang dùng khóa của chatbot này sẽ ngừng hoạt động. Dữ liệu bài viết không bị xóa.',
                        confirmLabel: 'Xóa',
                        destructive: true
                      })
                    )
                      remove.mutate();
                  }}
                >
                  <Icons.trash />
                  Xóa
                </Button>
              </>
            )}
          </>
        }
      />

      <div className='grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_420px]'>
        <div className='grid min-w-0 gap-6'>
          <div className='grid gap-4 sm:grid-cols-2 xl:grid-cols-4'>
            <StatCard icon={Icons.post} label='Số bài đang đọc' value={formatNumber(c?.matchingArticles)} loading={bot.isLoading} />
            <StatCard
              icon={Icons.messages}
              tone={s?.chatEnabled ? 'success' : 'neutral'}
              label='Chat'
              value={s ? (s.chatEnabled ? 'Đang bật' : 'Đang tắt') : '—'}
              hint={s?.hasDifyKey ? 'đã có khóa Dify' : 'chưa có khóa Dify'}
              loading={chat.isLoading}
            />
            <StatCard
              icon={Icons.post}
              label='Dung lượng'
              value={formatBytes(s?.usedBytes)}
              hint={s?.limits.storageBytes ? `giới hạn ${formatBytes(s.limits.storageBytes)}` : 'không giới hạn'}
              loading={chat.isLoading}
            />
            <StatCard icon={Icons.clock} label='Cập nhật' value={c ? formatRelative(c.updatedAt) : '—'} loading={bot.isLoading} />
          </div>

          <Section title='Dữ liệu chatbot được đọc' description='Tên và các nguồn dữ liệu chatbot được tìm kiếm.'>
            {c ? (
              <CollectionForm
                key={`${c.slug}-${c.updatedAt}`}
                current={c}
                onSaved={(r) => {
                  toast.success(`Đã lưu. Chatbot đang đọc ${formatNumber(r.matchingArticles)} bài.`);
                  qc.invalidateQueries({ queryKey: ['collection', slug] });
                  qc.invalidateQueries({ queryKey: ['collections'] });
                  qc.invalidateQueries({ queryKey: ['chat-settings', slug] });
                }}
              />
            ) : (
              <Skeleton className='h-48 w-full' />
            )}
          </Section>

          <Section
            title={
              <span className='flex items-center gap-2'>
                {s && <BotAvatar src={s.widget.avatarUrl} color={s.widget.color ?? DEFAULT_COLOR} className='size-7 rounded-lg after:rounded-lg' />}
                Chat và nhúng website
              </span>
            }
            description='Kết nối Dify, prompt, giao diện widget, giới hạn sử dụng và mã nhúng. Lưu xong, khung chat bên cạnh cập nhật theo.'
          >
            {chat.error && <p className='text-destructive text-sm'>{chat.error.message}</p>}
            {s ? <ChatSettingsForm key={s.slug} settings={s} /> : <Skeleton className='h-64 w-full' />}
          </Section>
        </div>

        <div className='xl:sticky xl:top-20 xl:h-[calc(100dvh-7rem)]'>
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
            <span className='font-medium'>Khai báo trong Dify → Knowledge → External Knowledge API</span>
            <span className='text-muted-foreground'>
              Endpoint: <code className='font-mono text-xs'>http://gst-ai-app:3100/api/v1/kb/{slug}</code>
            </span>
            <span className='text-muted-foreground'>API Key: khóa ở trên</span>
          </div>
        }
      />
    </>
  );
}
