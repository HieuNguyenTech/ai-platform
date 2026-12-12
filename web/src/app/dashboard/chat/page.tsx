'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { DataTable } from '@/components/data-table/data-table';
import { FilterSelect } from '@/components/data-table/filter-select';
import { useListParams } from '@/hooks/use-list-params';
import { PageHeader } from '@/components/admin/page-header';
import { StatCard } from '@/components/admin/stat-card';
import { StatusBadge } from '@/components/admin/status-badge';
import { Icons } from '@/components/icons';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { api, type ChatMessage, type ChatStats, type Collection, type Paginated } from '@/lib/api';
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
  const list = useListParams({ filterKeys: ['slug', 'status', 'channel'] });
  const [open, setOpen] = useState<string | null>(null);
  const collections = useQuery({ queryKey: ['collections', 'all'], queryFn: () => api<Paginated<Collection>>('collections?limit=100'), select: (r) => r.data });
  const stats = useQuery({ queryKey: ['chat-stats'], queryFn: () => api<ChatStats[]>('chat/stats') });
  const messages = useQuery({
    queryKey: ['chat-messages', list.query],
    queryFn: () => api<Paginated<ChatMessage>>(`chat/messages?${list.query}`),
    placeholderData: (prev) => prev,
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

      <DataTable
        list={list}
        data={messages.data?.data}
        meta={messages.data?.meta}
        searchPlaceholder='Tìm trong câu hỏi, câu trả lời…'
        filters={
          <>
            <FilterSelect
              label='Mọi chatbot'
              items={(collections.data ?? []).map((c) => ({ value: c.slug, label: c.name }))}
              value={list.filters.slug}
              onChange={(slug) => list.set({ slug })}
            />
            <FilterSelect
              label='Mọi kết quả'
              items={[
                { value: 'done', label: 'Hoàn tất' },
                { value: 'error', label: 'Lỗi' }
              ]}
              value={list.filters.status}
              onChange={(status) => list.set({ status })}
            />
            <FilterSelect
              label='Mọi kênh'
              items={[
                { value: 'widget', label: 'Widget' },
                { value: 'api', label: 'API' }
              ]}
              value={list.filters.channel}
              onChange={(channel) => list.set({ channel })}
            />
          </>
        }
        loading={messages.isLoading}
        error={messages.error}
        rowKey={(m) => m.id}
        onRowClick={(m) => setOpen(m.conversationId)}
        empty={{ icon: Icons.messages, title: 'Chưa có câu hỏi nào', description: 'Khi người dùng chat qua widget hoặc API, câu hỏi sẽ hiện ở đây.' }}
        columns={[
          { id: 'time', header: 'Thời gian', sortKey: 'createdAt', cell: (m) => <span className='text-muted-foreground whitespace-nowrap' title={formatDate(m.createdAt)}>{formatRelative(m.createdAt)}</span> },
          { id: 'bot', header: 'Chatbot', cell: (m) => <span className='font-medium'>{nameOf(m.slug)}</span> },
          {
            id: 'qa',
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
            id: 'ch',
            header: 'Kênh',
            cell: (m) => <StatusBadge label={m.channel === 'widget' ? 'Widget' : 'API'} tone={m.channel === 'widget' ? 'info' : 'neutral'} title={m.origin ?? ''} />
          },
          { id: 'fb', header: 'Đánh giá', cell: (m) => (m.feedback === 1 ? '👍' : m.feedback === -1 ? '👎' : <span className='text-muted-foreground'>—</span>) },
          { id: 'st', header: 'Kết quả', cell: (m) => <StatusBadge status={m.status} /> },
          { id: 'tk', header: 'Token', sortKey: 'tokens', align: 'right', cell: (m) => formatNumber(m.totalTokens) },
          { id: 'lat', header: 'Phản hồi', sortKey: 'latency', align: 'right', cell: (m) => formatDuration(m.latencyMs) }
        ]}
      />
      <Transcript id={open} onClose={() => setOpen(null)} />
    </>
  );
}
