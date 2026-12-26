'use client';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
type C = {
  id: string;
  collection_slug: string;
  user_ref: string | null;
  channel: string;
  status: 'open' | 'pending' | 'closed';
  handover_mode: 'ai' | 'human';
  updated_at: string;
};
const conversationStatus = (status: C['status']) => {
  if (status === 'closed') return { label: 'Đã đóng', className: 'bg-muted text-muted-foreground' };
  if (status === 'pending') return { label: 'Chờ xử lý', className: 'bg-amber-100 text-amber-800' };
  return { label: 'Đang hoạt động', className: 'bg-emerald-100 text-emerald-800' };
};
type M = {
  id: string;
  query: string | null;
  answer: string | null;
  sender_type: string;
  created_at: string;
};
type D = C & { messages: M[] };
const fmt = (v: string) =>
  new Date(v).toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
const Bubble = ({
  text,
  label,
  agent = false,
  bot = false,
  time
}: {
  text: string;
  label: string;
  agent?: boolean;
  bot?: boolean;
  time: string;
}) => (
  <div
    className={`max-w-[90%] break-words rounded-xl px-4 py-3 text-sm sm:max-w-[78%] ${agent ? 'ml-auto bg-primary text-primary-foreground' : bot ? 'mr-auto border border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/30' : 'mr-auto bg-card ring-1 ring-foreground/10'}`}
  >
    <div className='mb-1 text-[11px] font-medium'>{label}</div>
    <div className='whitespace-pre-wrap'>{text}</div>
    <div className='mt-2 text-[10px] opacity-70'>{fmt(time)}</div>
  </div>
);
export default function EngagementPage() {
  const [selected, setSelected] = useState<string | null>(null);
  const [filter, setFilter] = useState('all');
  const [text, setText] = useState('');
  const qc = useQueryClient();
  useEffect(() => {
    const wsUrl = process.env.NEXT_PUBLIC_WEBSOCKET_URL ||
      'wss://api-platform.vietnamseed.com.vn/api/v1/admin/engagement/ws';
    const ws = new WebSocket(wsUrl);
    ws.onopen = () => console.info('[engagement] WebSocket connected', wsUrl);
    ws.onerror = (event) => console.error('[engagement] WebSocket error', event, wsUrl);
    ws.onclose = (event) => console.warn('[engagement] WebSocket closed', event.code, event.reason);
    ws.onmessage = (event) => { const e = JSON.parse(event.data); if (e.type === 'conversation.created' || e.type === 'message.created') { qc.invalidateQueries({ queryKey: ['engagement-conversations'] }); if (e.conversationId === selected) qc.invalidateQueries({ queryKey: ['engagement-conversation', selected] }); } };
    return () => ws.close();
  }, [qc, selected]);
  const list = useQuery({
    queryKey: ['engagement-conversations', filter],
    queryFn: () =>
      api<C[]>(`engagement/conversations${filter === 'all' ? '' : `?status=${filter}`}`),
  });
  const detail = useQuery({
    queryKey: ['engagement-conversation', selected],
    queryFn: () => api<D>(`engagement/conversations/${selected}`),
    enabled: !!selected,
  });
  const action = useMutation({
    mutationFn: ({ path, body }: { path: string; body: unknown }) =>
      api(path, { method: 'POST', body }),
    onSuccess: () => {
      setText('');
      qc.invalidateQueries({ queryKey: ['engagement-conversations'] });
      qc.invalidateQueries({ queryKey: ['engagement-conversation', selected] });
    }
  });
  const c = detail.data;
  const send = (e: React.FormEvent) => {
    e.preventDefault();
    if (selected && text.trim() && c?.handover_mode === 'human')
      action.mutate({
        path: `engagement/conversations/${selected}/messages`,
        body: { content: text.trim() }
      });
  };
  const messages = c?.messages ?? [];
  return (
    <div className='flex min-h-[calc(100vh-8rem)] flex-col gap-5'>
      <header className='flex flex-wrap items-end justify-between gap-3'>
        <div>
          <p className='text-muted-foreground text-sm'>Chăm sóc khách hàng</p>
          <h1 className='text-2xl font-semibold'>Hộp thư CSKH</h1>
          <p className='text-muted-foreground mt-1 text-sm'>Theo dõi hội thoại và trả lời khách khi nhân viên tiếp quản thay cho chatbot.</p>
        </div>
        <div className='max-w-full overflow-x-auto rounded-lg border bg-card p-1'>
          <div className='flex w-max'>
            {[
              ['all', 'Tất cả'],
              ['open', 'Đang hoạt động'],
              ['pending', 'Chờ xử lý'],
              ['closed', 'Đã đóng']
            ].map(([v, l]) => (
              <button
                key={v}
                onClick={() => setFilter(v)}
                className={`whitespace-nowrap rounded-md px-3 py-1.5 text-sm ${filter === v ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'}`}
              >
                {l}
              </button>
            ))}
          </div>
        </div>
      </header>
      <div className='rounded-lg border bg-card px-4 py-3 text-xs text-muted-foreground'>
        <span className='font-medium text-foreground'>Ý nghĩa trạng thái:</span>{' '}
        <span className='text-emerald-700'>Đang hoạt động</span> = phiên đang được xử lý;{' '}
        <span className='text-amber-700'>Chờ xử lý</span> = cần nhân viên tiếp nhận hoặc follow-up;{' '}
        <span className='text-foreground'>Đã đóng</span> = phiên đã kết thúc và không nhận thêm tin.
      </div>
      <main className='grid min-h-0 flex-1 grid-cols-1 overflow-visible rounded-xl border bg-card shadow-sm lg:h-[calc(100vh-12rem)] lg:max-h-[calc(100vh-12rem)] lg:overflow-hidden lg:grid-cols-[340px_minmax(0,1fr)]'>
        <aside className='flex h-[min(42vh,360px)] min-h-0 flex-col border-b lg:h-full lg:border-b-0 lg:border-r'>
          <div className='border-b px-4 py-3 font-medium'>
            Hội thoại{' '}
            <span className='text-muted-foreground float-right text-xs'>
              {list.data?.length ?? 0} cuộc
            </span>
          </div>
          <div className='min-h-0 flex-1 overflow-y-auto'>
            {list.isLoading ? (
              <p className='p-5 text-sm'>Đang tải...</p>
            ) : list.isError ? (
              <p className='text-destructive p-5 text-sm'>Không thể tải danh sách.</p>
            ) : (
              list.data?.map((x) => (
                <button
                  key={x.id}
                  onClick={() => setSelected(x.id)}
                  className={`w-full border-b px-4 py-3 text-left ${selected === x.id ? 'border-l-2 border-l-primary bg-muted/70' : ''}`}
                >
                  <div className='flex justify-between gap-2'>
                    <span className='min-w-0 truncate text-sm font-medium'>
                      {x.user_ref || 'Khách ẩn danh'}
                    </span>
                    <span className='shrink-0 text-[11px]'>{fmt(x.updated_at)}</span>
                  </div>
                  <div className='text-muted-foreground mt-1 text-xs'>
                    {x.channel} · {x.handover_mode === 'human' ? 'Nhân viên' : 'Bot'}
                  </div>
                  <span className={`mt-2 inline-flex rounded-md px-2 py-1 text-[11px] ${conversationStatus(x.status).className}`}>
                    {conversationStatus(x.status).label}
                  </span>
                </button>
              ))
            )}
          </div>
        </aside>
        <section className='flex min-h-[560px] min-w-0 flex-col lg:h-full lg:min-h-0'>
          {detail.isLoading ? (
            <p className='text-muted-foreground m-auto text-sm'>Đang tải cuộc hội thoại...</p>
          ) : detail.isError ? (
            <p className='text-destructive m-auto text-sm'>Không thể tải cuộc hội thoại.</p>
          ) : !c ? (
            <p className='text-muted-foreground m-auto text-sm'>Chọn một hội thoại</p>
          ) : (
            <>
              <div className='flex flex-wrap items-center justify-between gap-3 border-b px-4 py-4'>
                <div className='min-w-0'>
                  <h2 className='truncate font-semibold'>{c.user_ref || 'Khách ẩn danh'}</h2>
                  <p className='text-muted-foreground text-xs'>
                    {c.channel} · {c.collection_slug}
                  </p>
                </div>
                <div className='flex gap-2'>
                  <span className={`rounded-md px-2 py-1 text-xs ${conversationStatus(c.status).className}`}>
                    {conversationStatus(c.status).label}
                  </span>
                  <span
                    className={`rounded-md px-2 py-1 text-xs ${c.handover_mode === 'human' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}
                  >
                    {c.handover_mode === 'human' ? 'Nhân viên đang chat' : 'Bot đang chat'}
                  </span>
                  <button
                    className='rounded-md border px-3 py-1.5 text-xs'
                    onClick={() =>
                      action.mutate({
                        path: `engagement/conversations/${selected}/handover`,
                        body: { mode: c.handover_mode === 'human' ? 'ai' : 'human' }
                      })
                    }
                  >
                    {c.handover_mode === 'human' ? 'Trả cho bot' : 'Nhân viên tiếp quản'}
                  </button>
                </div>
              </div>
              <div className='flex-1 space-y-4 overflow-y-auto bg-muted/20 px-4 py-5'>
                {messages.map((m) =>
                  m.sender_type === 'agent' ? (
                    <Bubble
                      key={m.id}
                      text={m.answer || ''}
                      label='Nhân viên'
                      agent
                      time={m.created_at}
                    />
                  ) : (
                    <div key={m.id} className='space-y-2'>
                      {m.query && <Bubble text={m.query} label='Khách hàng' time={m.created_at} />}{' '}
                      {m.answer && <Bubble text={m.answer} label='Bot' bot time={m.created_at} />}
                    </div>
                  )
                )}
              </div>
              <form className='border-t px-4 py-4' onSubmit={send}>
                <div className='mb-3 flex justify-end'>
                  <button type='button' className='rounded-md border px-3 py-1.5 text-xs' onClick={() => action.mutate({ path: `engagement/conversations/${selected}/status`, body: { status: c.status === 'closed' ? 'open' : 'closed' } })}>
                    {c.status === 'closed' ? 'Mở lại hội thoại' : 'Đóng hội thoại'}
                  </button>
                </div>
                <div className='flex gap-2'>
                  <textarea
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    disabled={c.status === 'closed' || c.handover_mode !== 'human'}
                    placeholder={
                      c.status === 'closed'
                        ? 'Hội thoại đã đóng. Nhấn “Mở lại hội thoại” để tiếp tục.'
                        : c.handover_mode === 'human'
                        ? 'Nhập tin nhắn cho khách hàng...'
                        : 'Bot đang chat. Nhấn “Nhân viên tiếp quản” để trả lời trực tiếp.'
                    }
                    className='min-h-10 min-w-0 flex-1 resize-none rounded-lg border px-3 py-2 text-sm disabled:cursor-not-allowed disabled:bg-muted'
                  />
                  <button
                    disabled={c.status === 'closed' || c.handover_mode !== 'human' || !text.trim() || action.isPending}
                    className='shrink-0 rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground disabled:opacity-50'
                  >
                    Gửi
                  </button>
                </div>
              </form>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
