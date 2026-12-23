'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { DataTable } from '@/components/data-table/data-table';
import { FilterSelect } from '@/components/data-table/filter-select';
import { useListParams } from '@/hooks/use-list-params';
import { PageHeader } from '@/components/admin/page-header';
import { StatCard } from '@/components/admin/stat-card';
import { StatusBadge } from '@/components/admin/status-badge';
import { Icons } from '@/components/icons';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { LoadingButton } from '@/components/ui/loading-button';
import { api, type ChatMessage, type ChatStats, type Collection, type Paginated } from '@/lib/api';
import { formatDate, formatDuration, formatNumber, formatRelative } from '@/lib/format';

type Turn = Pick<ChatMessage, 'id' | 'query' | 'answer' | 'status' | 'errorMessage' | 'createdAt'>;
type Target = { message: ChatMessage; mode: 'one' | 'all' };

const shortId = (id: string) => id.replace(/-/g, '').slice(0, 6).toUpperCase();
const hueOf = (id: string) => [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

function ConvChip({ id, extra, onClick }: { id: string; extra?: string; onClick?: () => void }) {
  const hue = hueOf(id);
  return (
    <button
      type='button'
      title={`Cuộc trò chuyện ${id}${onClick ? ' — bấm để lọc bảng theo cuộc này' : ''}`}
      onClick={(e) => {
        e.stopPropagation();
        onClick?.();
      }}
      style={{
        backgroundColor: `hsl(${hue} 70% 92%)`,
        color: `hsl(${hue} 60% 28%)`,
        borderColor: `hsl(${hue} 60% 75%)`
      }}
      className='inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-xs whitespace-nowrap'
    >
      #{shortId(id)}
      {extra && <span className='opacity-70'>· {extra}</span>}
    </button>
  );
}

/**
 * Đưa một lượt chat vào hàng đợi huấn luyện. Dùng khi người dùng chấm nhầm (vd. bấm 👍 cho câu trả lời sai) hoặc quên chấm,
 * nên bộ thu thập tự động chỉ nhặt các lượt bị 👎, lỗi hoặc không tìm thấy nội dung đã bỏ sót lượt này.
 */
function TrainButton({ messageId, query }: { messageId: string; query: string }) {
  const qc = useQueryClient();
  const [done, setDone] = useState<{ status: string; existed: boolean } | null>(null);
  const add = useMutation({
    mutationFn: () =>
      api<{ id: string; status: string; existed: boolean }>('training/items', {
        method: 'POST',
        body: { messageId }
      }),
    onSuccess: (r) => {
      setDone(r);
      qc.invalidateQueries({ queryKey: ['training'] });
      toast.success(
        r.existed ? 'Câu này đã có trong huấn luyện' : 'Đã đưa vào hàng đợi huấn luyện'
      );
    },
    onError: (e: Error) => toast.error(e.message)
  });

  if (done) {
    const label = !done.existed
      ? 'Đã đưa vào hàng đợi huấn luyện'
      : done.status === 'open'
        ? 'Đã có trong hàng đợi huấn luyện'
        : done.status === 'resolved'
          ? 'Câu này đã được xử lý trước đó'
          : 'Câu này đã được bỏ qua trước đó';
    const view = done.status === 'open' ? '' : `&status=${done.status}`;
    return (
      <span className='text-muted-foreground text-xs'>
        {label} ·{' '}
        <Link
          href={`/dashboard/training?search=${encodeURIComponent(query)}${view}`}
          className='text-foreground underline underline-offset-4'
        >
          Xem
        </Link>
      </span>
    );
  }
  return (
    <LoadingButton
      variant='ghost'
      size='sm'
      loading={add.isPending}
      loadingLabel='Đang thêm'
      onClick={() => add.mutate()}
    >
      <Icons.school /> Đưa vào huấn luyện
    </LoadingButton>
  );
}

function TurnView({ t, highlight, label }: { t: Turn; highlight?: boolean; label?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (highlight) ref.current?.scrollIntoView({ block: 'center' });
  }, [highlight]);
  return (
    <div
      ref={ref}
      className={`grid gap-2 rounded-[var(--console-radius-card)] p-2 ${highlight ? 'ring-primary bg-primary/5 ring-2' : ''}`}
    >
      <div className='bg-primary text-primary-foreground ml-auto max-w-[85%] rounded-2xl rounded-br-sm px-3.5 py-2 text-sm whitespace-pre-wrap'>
        {t.query}
      </div>
      <div className='bg-muted max-w-[85%] rounded-2xl rounded-bl-sm px-3.5 py-2 text-sm whitespace-pre-wrap'>
        {t.answer || <span className='text-muted-foreground italic'>(không có câu trả lời)</span>}
        {t.status === 'error' && (
          <p className='text-destructive mt-1 text-xs'>Lỗi: {t.errorMessage}</p>
        )}
      </div>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <p className='text-muted-foreground text-xs'>
          {label ? `${label} · ` : ''}
          {formatDate(t.createdAt)}
        </p>
        {t.status !== 'pending' && <TrainButton messageId={t.id} query={t.query} />}
      </div>
    </div>
  );
}

function Transcript({
  target,
  onClose,
  onMode,
  onFilter
}: {
  target: Target | null;
  onClose: () => void;
  onMode: (m: 'one' | 'all') => void;
  onFilter: (conversationId: string) => void;
}) {
  const msg = target?.message;
  const mode = target?.mode ?? 'one';
  const turns = useQuery({
    queryKey: ['conversation', msg?.conversationId],
    queryFn: () => api<Turn[]>(`chat/conversations/${msg!.conversationId}`),
    enabled: !!msg && mode === 'all'
  });
  const tab = (m: 'one' | 'all', label: string) => (
    <button
      type='button'
      onClick={() => onMode(m)}
      className={`rounded-md px-3 py-1 text-xs font-medium ${mode === m ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:text-foreground'}`}
    >
      {label}
    </button>
  );
  return (
    <Dialog open={!!msg} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className='max-h-[90dvh] overflow-y-auto sm:max-w-2xl'>
        <DialogHeader>
          <DialogTitle className='flex items-center gap-2'>
            {mode === 'one' ? 'Tin nhắn được chọn' : 'Toàn bộ cuộc trò chuyện'}
            {msg && <ConvChip id={msg.conversationId} />}
          </DialogTitle>
          <DialogDescription className='text-xs'>
            {mode === 'one' ? 'Tin này thuộc cuộc trò chuyện ' : 'Mã cuộc trò chuyện '}
            <span className='font-mono'>{msg?.conversationId}</span>
          </DialogDescription>
        </DialogHeader>
        <div className='flex gap-2'>
          {tab('one', 'Chỉ tin này')}
          {tab('all', `Cả cuộc trò chuyện${msg?.turnCount ? ` (${msg.turnCount} lượt)` : ''}`)}
          {msg && (
            <button
              type='button'
              onClick={() => {
                onFilter(msg.conversationId);
                onClose();
              }}
              className='text-muted-foreground hover:text-foreground ml-auto text-xs underline'
            >
              Lọc bảng theo cuộc này
            </button>
          )}
        </div>
        <div className='grid gap-4'>
          {msg && mode === 'one' && (
            <TurnView
              t={msg}
              label={
                msg.turnNo && msg.turnCount ? `Lượt ${msg.turnNo}/${msg.turnCount}` : undefined
              }
            />
          )}
          {mode === 'all' && turns.error && (
            <p className='text-destructive text-sm'>Không tải được cuộc trò chuyện.</p>
          )}
          {mode === 'all' && turns.isLoading && (
            <p className='text-muted-foreground text-sm'>Đang tải…</p>
          )}
          {mode === 'all' &&
            turns.data?.map((t, i, all) => (
              <TurnView
                key={t.id}
                t={t}
                highlight={t.id === msg?.id}
                label={`Lượt ${i + 1}/${all.length}`}
              />
            ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function ChatLogPage() {
  const list = useListParams({ filterKeys: ['slug', 'status', 'channel', 'conversationId'] });
  const [open, setOpen] = useState<Target | null>(null);
  const collections = useQuery({
    queryKey: ['collections', 'all'],
    queryFn: () => api<Paginated<Collection>>('collections?limit=100'),
    select: (r) => r.data
  });
  const stats = useQuery({
    queryKey: ['chat-stats'],
    queryFn: () => api<ChatStats[]>('chat/stats')
  });
  const messages = useQuery({
    queryKey: ['chat-messages', list.query],
    queryFn: () => api<Paginated<ChatMessage>>(`chat/messages?${list.query}`),
    placeholderData: (prev) => prev,
    refetchInterval: 15_000
  });
  const total = (k: 'conversations' | 'messages' | 'errors' | 'totalTokens') =>
    (stats.data ?? []).reduce((n, s) => n + s[k], 0);
  const nameOf = (s: string) => collections.data?.find((c) => c.slug === s)?.name ?? s;

  return (
    <>
      <PageHeader
        icon={Icons.messages}
        title='Hội thoại'
        description='Câu hỏi người dùng gửi qua widget trên website và qua API chat. Bấm một dòng để xem tin đó, xem cả cuộc trò chuyện hoặc đưa câu trả lời chưa tốt vào huấn luyện.'
      />

      <p className='text-muted-foreground -mt-2 text-sm'>Nhật ký các lượt hỏi–đáp do chatbot tự động xử lý. Dùng Engagement để nhân viên tiếp quản và trả lời khách.</p>

      <div className='grid gap-4 sm:grid-cols-2 xl:grid-cols-4'>
        <StatCard
          icon={Icons.messages}
          label='Cuộc trò chuyện'
          value={formatNumber(total('conversations'))}
          hint='30 ngày gần nhất'
          loading={stats.isLoading}
        />
        <StatCard
          icon={Icons.post}
          tone='info'
          label='Câu hỏi'
          value={formatNumber(total('messages'))}
          hint='30 ngày gần nhất'
          loading={stats.isLoading}
        />
        <StatCard
          icon={Icons.warning}
          tone={total('errors') ? 'danger' : 'success'}
          label='Trả lời lỗi'
          value={formatNumber(total('errors'))}
          hint='Dify lỗi hoặc quá tải'
          loading={stats.isLoading}
        />
        <StatCard
          icon={Icons.sparkles}
          tone='warning'
          label='Token đã dùng'
          value={formatNumber(total('totalTokens'))}
          hint='tổng các chatbot'
          loading={stats.isLoading}
        />
      </div>

      {list.filters.conversationId && (
        <div className='bg-muted flex flex-wrap items-center gap-2 rounded-[var(--console-radius-card)] px-3 py-2 text-sm'>
          <span>Đang xem các tin của cuộc trò chuyện</span>
          <ConvChip id={list.filters.conversationId} />
          <button
            type='button'
            className='text-muted-foreground hover:text-foreground ml-auto text-xs underline'
            onClick={() => list.set({ conversationId: null })}
          >
            Bỏ lọc
          </button>
        </div>
      )}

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
        onRowClick={(m) => setOpen({ message: m, mode: 'one' })}
        empty={{
          icon: Icons.messages,
          title: 'Chưa có câu hỏi nào',
          description: 'Khi người dùng chat qua widget hoặc API, câu hỏi sẽ hiện ở đây.'
        }}
        columns={[
          {
            id: 'time',
            header: 'Thời gian',
            sortKey: 'createdAt',
            cell: (m) => (
              <span
                className='text-muted-foreground whitespace-nowrap'
                title={formatDate(m.createdAt)}
              >
                {formatRelative(m.createdAt)}
              </span>
            )
          },
          {
            id: 'conv',
            header: 'Cuộc trò chuyện',
            cell: (m) => (
              <ConvChip
                id={m.conversationId}
                extra={
                  m.turnNo && m.turnCount && m.turnCount > 1
                    ? `${m.turnNo}/${m.turnCount}`
                    : undefined
                }
                onClick={() => list.set({ conversationId: m.conversationId })}
              />
            )
          },
          {
            id: 'bot',
            header: 'Chatbot',
            cell: (m) => <span className='font-medium'>{nameOf(m.slug)}</span>
          },
          {
            id: 'qa',
            header: 'Câu hỏi và trả lời',
            className: 'max-w-md',
            cell: (m) => (
              <div className='grid min-w-0 gap-0.5'>
                <span className='truncate font-medium' title={m.query}>
                  {m.query}
                </span>
                {m.status === 'error' ? (
                  <span className='text-destructive truncate text-xs' title={m.errorMessage ?? ''}>
                    {m.errorMessage ?? 'Lỗi'}
                  </span>
                ) : (
                  <span className='text-muted-foreground truncate text-xs' title={m.answer}>
                    {m.answer}
                  </span>
                )}
              </div>
            )
          },
          {
            id: 'ch',
            header: 'Kênh',
            cell: (m) => (
              <StatusBadge
                label={m.channel === 'widget' ? 'Widget' : 'API'}
                tone={m.channel === 'widget' ? 'info' : 'neutral'}
                title={m.origin ?? ''}
              />
            )
          },
          {
            id: 'fb',
            header: 'Đánh giá',
            cell: (m) =>
              m.feedback === 1 ? (
                <Icons.thumbUp className='size-4 text-success' aria-label='Hữu ích' />
              ) : m.feedback === -1 ? (
                <Icons.thumbDown className='text-destructive size-4' aria-label='Chưa hữu ích' />
              ) : (
                <span className='text-muted-foreground'>—</span>
              )
          },
          { id: 'st', header: 'Kết quả', cell: (m) => <StatusBadge status={m.status} /> },
          {
            id: 'tk',
            header: 'Token',
            sortKey: 'tokens',
            align: 'right',
            cell: (m) => formatNumber(m.totalTokens)
          },
          {
            id: 'lat',
            header: 'Phản hồi',
            sortKey: 'latency',
            align: 'right',
            cell: (m) => formatDuration(m.latencyMs)
          }
        ]}
      />
      <Transcript
        target={open}
        onClose={() => setOpen(null)}
        onMode={(mode) => setOpen((o) => (o ? { ...o, mode } : o))}
        onFilter={(conversationId) => list.set({ conversationId })}
      />
    </>
  );
}
