'use client';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
type Conversation = {
  id: string;
  collection_slug: string;
  user_ref: string | null;
  channel: string;
  status: 'open' | 'pending' | 'closed';
  handover_mode: 'ai' | 'human';
  updated_at: string;
  latest_message?: string | null;
  last_message?: string | null;
  preview?: string | null;
};
type Message = {
  id: string;
  query: string | null;
  answer: string | null;
  sender_type: string;
  created_at: string;
};
type Detail = Conversation & { messages: Message[] };
type Filter = 'all' | Conversation['status'];
const filters: { value: Filter; label: string }[] = [
  { value: 'all', label: 'Tất cả' },
  { value: 'open', label: 'Đang hoạt động' },
  { value: 'pending', label: 'Chờ xử lý' },
  { value: 'closed', label: 'Đã đóng' }
];
const statusLabel = { open: 'Đang hoạt động', pending: 'Chờ xử lý', closed: 'Đã đóng' };
const statusClass = {
  open: 'bg-emerald-500 !p-0 !text-transparent size-2.5 overflow-hidden',
  pending: 'bg-amber-500 !p-0 !text-transparent size-2.5 overflow-hidden',
  closed: 'bg-slate-300 !p-0 !text-transparent size-2.5 overflow-hidden'
};
const channelClass = {
  widget: 'bg-cyan-100 text-cyan-700',
  zalo: 'bg-blue-100 text-blue-700',
  api: 'bg-violet-100 text-violet-700'
};
const fmt = (v: string) =>
  new Date(v).toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
function Bubble({
  text,
  label,
  kind
}: {
  text: string;
  label: string;
  kind: 'customer' | 'bot' | 'agent';
}) {
  const css = {
    customer: 'mr-auto bg-background ring-1 ring-foreground/10',
    bot: 'ml-auto border border-emerald-200 bg-emerald-50 text-emerald-950',
    agent: 'ml-auto border border-slate-200 bg-slate-100 text-slate-700'
  };
  return (
    <div className={`max-w-[76%] rounded-2xl px-4 py-3 text-sm ${css[kind]}`}>
      <p className="mb-1 text-[11px] font-semibold opacity-70">{label}</p>
      <p className="whitespace-pre-wrap">{text}</p>
    </div>
  );
}
function ChannelBadge({ channel }: { channel: string }) {
  const css =
    {
      widget: 'bg-cyan-100 text-cyan-700',
      zalo: 'bg-blue-100 text-blue-700',
      api: 'bg-violet-100 text-violet-700'
    }[channel as 'widget' | 'zalo' | 'api'] || 'bg-muted text-muted-foreground';
  return (
    <span className={`rounded-md px-2 py-1 text-[10px] font-semibold uppercase ${css}`}>
      {channel}
    </span>
  );
}
export default function EngagementPage() {
  const qc = useQueryClient();
  const [selected, setSelected] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [text, setText] = useState('');
  useEffect(() => {
    const ws = new WebSocket(
      process.env.NEXT_PUBLIC_WEBSOCKET_URL ||
        'wss://api-platform.vietnamseed.com.vn/api/v1/admin/engagement/ws'
    );
    ws.onmessage = () => qc.invalidateQueries({ queryKey: ['engagement-conversations'] });
    return () => ws.close();
  }, [qc]);
  const list = useQuery({
    queryKey: ['engagement-conversations', filter],
    queryFn: () =>
      api<Conversation[]>(`engagement/conversations${filter === 'all' ? '' : `?status=${filter}`}`)
  });
  const detail = useQuery({
    queryKey: ['engagement-conversation', selected],
    queryFn: () => api<Detail>(`engagement/conversations/${selected}`),
    enabled: !!selected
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
  return (
    <div className="flex h-[calc(100vh-8rem)] min-h-0 flex-col gap-4 overflow-hidden">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card px-5 py-3">
        <div>
          <h1 className="text-lg font-semibold">Hộp thư CSKH</h1>
          <p className="text-xs text-muted-foreground">Chăm sóc khách hàng</p>
        </div>
        <div className="flex gap-1 rounded-xl bg-muted/60 p-1">
          {filters.map((f) => (
            <button
              key={f.value}
              onClick={() => setFilter(f.value)}
              className={`rounded-lg px-3 py-1.5 text-xs ${filter === f.value ? 'bg-background shadow-sm' : 'text-muted-foreground'}`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </header>
      <main className="grid min-h-0 flex-1 overflow-hidden rounded-2xl border bg-card lg:grid-cols-[330px_minmax(0,1fr)]">
        <aside className="flex min-h-0 flex-col overflow-hidden border-b lg:border-r">
          <div className="shrink-0 border-b px-4 py-3">
            <h2 className="font-semibold">Hội thoại</h2>
            <p className="text-xs text-muted-foreground">Tin nhắn gần đây</p>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {list.data?.map((x) => (
              <button
                key={x.id}
                onClick={() => setSelected(x.id)}
                className={`w-full border-b px-4 py-4 text-left hover:bg-muted/50 ${selected === x.id ? 'border-l-2 border-l-primary bg-primary/5' : ''}`}
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="truncate text-sm font-semibold">
                    {x.user_ref || 'Khách ẩn danh'}
                  </span>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="text-[10px] text-muted-foreground">{fmt(x.updated_at)}</span>
                    <span title={statusLabel[x.status]} aria-label={statusLabel[x.status]} className={`size-2.5 rounded-full ${statusClass[x.status]}`} />
                  </div>
                </div>
                <div className="mt-2 flex min-w-0 items-center gap-2">
                  <div className="mt-2 flex items-center gap-2">
                    <ChannelBadge channel={x.channel} />
                    <span className="truncate text-xs text-muted-foreground">
                      {x.latest_message || x.last_message || x.preview || 'Chưa có tin nhắn'}
                    </span>
                    <span className="hidden text-xs text-muted-foreground">
                      {x.handover_mode === 'human' ? 'Nhân viên' : 'Bot'}
                    </span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </aside>
        <section className="flex min-h-0 min-w-0 flex-col overflow-hidden bg-muted/10">
          {!c ? (
            <div className="m-auto text-center">
              <div className="text-3xl">💬</div>
              <h2 className="mt-3 font-semibold">Chọn một hội thoại</h2>
            </div>
          ) : (
            <>
              <div className="shrink-0 border-b bg-card px-5 py-3">
                <h2 className="font-semibold">{c.user_ref || 'Khách ẩn danh'}</h2>
                <div className="text-xs text-muted-foreground">
                  <span className="flex items-center gap-2">
                    <ChannelBadge channel={c.channel} />
                    <span>{c.collection_slug}</span>
                  </span>
                </div>
                <span
                  title={statusLabel[c.status]}
                  aria-label={statusLabel[c.status]}
                  className={`mt-2 inline-block size-2.5 rounded-full ${statusClass[c.status]}`}
                />
              </div>
              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-5">
                {c.messages.map((m) => (
                  <div key={m.id} className="space-y-2">
                    {m.query && <Bubble text={m.query} label="Khách hàng" kind="customer" />}
                    {m.answer && (
                      <Bubble
                        text={m.answer}
                        label={m.sender_type === 'agent' ? 'Nhân viên' : 'Chatbot'}
                        kind={m.sender_type === 'agent' ? 'agent' : 'bot'}
                      />
                    )}
                  </div>
                ))}
              </div>
              <form onSubmit={send} className="shrink-0 border-t bg-card p-4">
                <div className="flex gap-2">
                  <textarea
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    className="min-h-11 flex-1 rounded-xl border px-3 py-2.5 text-sm"
                    placeholder="Nhập tin nhắn cho khách hàng..."
                  />
                  <button
                    disabled={!text.trim() || action.isPending}
                    className="rounded-xl bg-primary px-5 text-sm text-primary-foreground disabled:opacity-40"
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
