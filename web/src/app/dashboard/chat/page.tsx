'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { DataTable } from '@/components/admin/data-table';
import { PageHeader } from '@/components/admin/page-header';
import { Section } from '@/components/admin/section';
import { StatCard } from '@/components/admin/stat-card';
import { StatusBadge } from '@/components/admin/status-badge';
import { Icons } from '@/components/icons';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { api, type ChatMessage, type ChatStats, type Collection } from '@/lib/api';
import { formatDate, formatDuration, formatNumber, formatRelative } from '@/lib/format';

type Turn = Pick<ChatMessage, 'id' | 'query' | 'answer' | 'status' | 'errorMessage' | 'createdAt'>;

function Transcript({ id, onClose }: { id: string | null; onClose: () => void }) {
  const turns = useQuery({ queryKey: ['conversation', id], queryFn: () => api<Turn[]>(`chat/conversations/${id}`), enabled: !!id });
  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className='max-h-[90dvh] overflow-y-auto sm:max-w-2xl'>
        <DialogHeader>
          <DialogTitle>Cuộc trò chuyện</DialogTitle>
          <DialogDescription className='font-mono text-xs'>{id}</DialogDescription>
        </DialogHeader>
        <div className='grid gap-4'>
          {turns.data?.map((t) => (
            <div key={t.id} className='grid gap-2'>
              <div className='bg-primary text-primary-foreground ml-auto max-w-[85%] rounded-2xl rounded-br-sm px-3.5 py-2 text-sm whitespace-pre-wrap'>{t.query}</div>
              <div className='bg-muted max-w-[85%] rounded-2xl rounded-bl-sm px-3.5 py-2 text-sm whitespace-pre-wrap'>
                {t.answer || <span className='text-muted-foreground italic'>(không có câu trả lời)</span>}
                {t.status === 'error' && <p className='text-destructive mt-1 text-xs'>Lỗi: {t.errorMessage}</p>}
              </div>
              <p className='text-muted-foreground text-center text-xs'>{formatDate(t.createdAt)}</p>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function ChatLogPage() {
  const [slug, setSlug] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const collections = useQuery({ queryKey: ['collections'], queryFn: () => api<Collection[]>('collections') });
  const stats = useQuery({ queryKey: ['chat-stats'], queryFn: () => api<ChatStats[]>('chat/stats') });
  const messages = useQuery({
    queryKey: ['chat-messages', slug],
    queryFn: () => api<ChatMessage[]>(`chat/messages?limit=100${slug ? `&slug=${encodeURIComponent(slug)}` : ''}`),
    refetchInterval: 15_000
  });
  const total = (k: 'conversations' | 'messages' | 'errors' | 'totalTokens') => (stats.data ?? []).reduce((n, s) => n + s[k], 0);
  const nameOf = (s: string) => collections.data?.find((c) => c.slug === s)?.name ?? s;

  return (
    <>
      <PageHeader
        icon={Icons.messages}
        title='Hội thoại'
        description='Câu hỏi người dùng gửi qua widget trên website và qua API chat. Bấm một dòng để xem cả cuộc trò chuyện.'
      />

      <div className='grid gap-4 sm:grid-cols-2 xl:grid-cols-4'>
        <StatCard icon={Icons.messages} label='Cuộc trò chuyện' value={formatNumber(total('conversations'))} hint='30 ngày gần nhất' loading={stats.isLoading} />
        <StatCard icon={Icons.post} tone='info' label='Câu hỏi' value={formatNumber(total('messages'))} hint='30 ngày gần nhất' loading={stats.isLoading} />
        <StatCard icon={Icons.warning} tone={total('errors') ? 'danger' : 'success'} label='Trả lời lỗi' value={formatNumber(total('errors'))} hint='Dify lỗi hoặc quá tải' loading={stats.isLoading} />
        <StatCard icon={Icons.sparkles} tone='warning' label='Token đã dùng' value={formatNumber(total('totalTokens'))} hint='tổng các chatbot' loading={stats.isLoading} />
      </div>

      <Section
        flush
        title='Câu hỏi gần nhất'
        description='100 câu mới nhất, tự làm mới mỗi 15 giây.'
        action={
          <NativeSelect value={slug} onChange={(e) => setSlug(e.target.value)} aria-label='Lọc theo chatbot'>
            <NativeSelectOption value=''>Tất cả chatbot</NativeSelectOption>
            {collections.data?.map((c) => (
              <NativeSelectOption key={c.slug} value={c.slug}>{c.name}</NativeSelectOption>
            ))}
          </NativeSelect>
        }
      >
        <DataTable
          rows={messages.data}
          loading={messages.isLoading}
          error={messages.error}
          rowKey={(m) => m.id}
          onRowClick={(m) => setOpen(m.conversationId)}
          empty={{ icon: Icons.messages, title: 'Chưa có câu hỏi nào', description: 'Khi người dùng chat qua widget hoặc API, câu hỏi sẽ hiện ở đây.' }}
          columns={[
            { key: 'time', header: 'Thời gian', cell: (m) => <span className='text-muted-foreground whitespace-nowrap' title={formatDate(m.createdAt)}>{formatRelative(m.createdAt)}</span> },
            { key: 'bot', header: 'Chatbot', cell: (m) => <span className='font-medium'>{nameOf(m.slug)}</span> },
            {
              key: 'qa',
              header: 'Câu hỏi và trả lời',
              className: 'max-w-md',
              cell: (m) => (
                <div className='grid min-w-0 gap-0.5'>
                  <span className='truncate font-medium' title={m.query}>{m.query}</span>
                  {m.status === 'error' ? (
                    <span className='text-destructive truncate text-xs' title={m.errorMessage ?? ''}>{m.errorMessage ?? 'Lỗi'}</span>
                  ) : (
                    <span className='text-muted-foreground truncate text-xs' title={m.answer}>{m.answer}</span>
                  )}
                </div>
              )
            },
            {
              key: 'ch',
              header: 'Kênh',
              cell: (m) => <StatusBadge label={m.channel === 'widget' ? 'Widget' : 'API'} tone={m.channel === 'widget' ? 'info' : 'neutral'} title={m.origin ?? ''} />
            },
            { key: 'st', header: 'Kết quả', cell: (m) => <StatusBadge status={m.status} /> },
            { key: 'tk', header: 'Token', align: 'right', cell: (m) => formatNumber(m.totalTokens) },
            { key: 'lat', header: 'Phản hồi', align: 'right', cell: (m) => formatDuration(m.latencyMs) }
          ]}
        />
      </Section>
      <Transcript id={open} onClose={() => setOpen(null)} />
    </>
  );
}
