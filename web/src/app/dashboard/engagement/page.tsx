'use client';
import { useEffect, useRef, useState } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
  last_message_sender?: string | null;
  latest_at?: string | null;
};
type Message = {
  id: string;
  query: string | null;
  answer: string | null;
  sender_type: string;
  created_at: string;
};
type Detail = Conversation & { messages: Message[]; contact_id?: string | null };
type Contact = { name?: string | null; metadata?: { avatarUrl?: string | null } | null };
type PaginatedConversations = {
  data: Conversation[];
  meta: { total: number; page: number; limit: number; totalPages: number };
};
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
const fmtMessageTime = (v: string) => {
  const date = new Date(v);
  const diffMinutes = Math.max(0, Math.floor((Date.now() - date.getTime()) / 60000));
  if (diffMinutes < 60) return `${Math.max(1, diffMinutes)} phút`;
  if (diffMinutes < 24 * 60) return `${Math.floor(diffMinutes / 60)} giờ`;
  return `${Math.floor(diffMinutes / (24 * 60))} ngày`;
};
function Bubble({
  text,
  label,
  kind,
  createdAt
}: {
  text: string;
  label: string;
  kind: 'customer' | 'bot' | 'agent';
  createdAt: string;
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
      <p className="mt-2 text-[10px] opacity-60">{fmtMessageTime(createdAt)}</p>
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
  const [search, setSearch] = useState('');
  const [text, setText] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const notifyTyping = (active: boolean) => {
    if (!selected || c?.handover_mode !== 'human' || c.channel !== 'facebook') return;
    void api(`engagement/conversations/${selected}/typing`, { method: 'POST', body: { active } });
  };
  useEffect(() => {
    let ws: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;
    const connect = () => {
      if (stopped) return;
      ws = new WebSocket(
        process.env.NEXT_PUBLIC_WEBSOCKET_URL ||
          'wss://api-platform.vietnamseed.com.vn/api/v1/admin/engagement/ws'
      );
      ws.onmessage = () => {
        qc.invalidateQueries({ queryKey: ['engagement-conversations'] });
        if (selected) qc.invalidateQueries({ queryKey: ['engagement-conversation', selected] });
      };
      ws.onclose = () => {
        if (!stopped) retry = setTimeout(connect, 1500);
      };
      ws.onerror = () => ws?.close();
    };
    connect();
    return () => {
      stopped = true;
      if (retry) clearTimeout(retry);
      ws?.close();
    };
  }, [qc, selected]);
  const list = useInfiniteQuery({
    queryKey: ['engagement-conversations', filter, search],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      api<PaginatedConversations>(
        `engagement/conversations?page=${pageParam}&limit=50${filter === 'all' ? '' : `&status=${filter}`}${search ? `&search=${encodeURIComponent(search)}` : ''}`
      ),
    getNextPageParam: (lastPage) =>
      lastPage.meta.page < lastPage.meta.totalPages ? lastPage.meta.page + 1 : undefined
  });
  const detail = useQuery({
    queryKey: ['engagement-conversation', selected],
    queryFn: () => api<Detail>(`engagement/conversations/${selected}`),
    enabled: !!selected
  });
  const contact = useQuery({
    queryKey: ['engagement-contact', detail.data?.contact_id],
    queryFn: () => api<Contact>(`engagement/contacts/${detail.data?.contact_id}`),
    enabled: !!detail.data?.contact_id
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
  const contactName = contact.data?.name || c?.user_ref || 'Khách ẩn danh';
  const contactAvatar = contact.data?.metadata?.avatarUrl || null;
  useEffect(() => {
    if (!c) return;
    requestAnimationFrame(() => messagesEndRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' }));
  }, [selected, c?.messages.length]);
  const conversations = list.data?.pages.flatMap((page) => page.data) ?? [];
  const loadMore = (event: React.UIEvent<HTMLDivElement>) => {
    const element = event.currentTarget;
    if (
      element.scrollTop + element.clientHeight >= element.scrollHeight - 120 &&
      list.hasNextPage &&
      !list.isFetchingNextPage
    ) {
      list.fetchNextPage();
    }
  };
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
      <header className="flex shrink-0 items-center justify-between border-b bg-card px-5 py-3">
        <div>
          <h1 className="text-lg font-semibold">Hộp thư CSKH</h1>
          <p className="text-xs text-muted-foreground">Chăm sóc khách hàng</p>
        </div>
        <div className="flex items-center gap-2">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm kiếm"
            className="w-40 rounded-lg border px-3 py-2 text-xs"
          />
          <div className="flex gap-1">
            {filters.map((f) => (
              <button
                key={f.value}
                onClick={() => setFilter(f.value)}
                className={`border-b-2 px-3 py-2 text-xs font-medium ${filter === f.value ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </header>
      <main className="grid min-h-0 flex-1 overflow-hidden rounded-2xl border bg-card lg:grid-cols-[330px_minmax(0,1fr)]">
        <aside className="flex min-h-0 flex-col overflow-hidden border-b lg:border-r">
          <div className="shrink-0 border-b px-4 py-3">
            <h2 className="font-semibold">Hội thoại</h2>
            <p className="text-xs text-muted-foreground">Tin nhắn gần đây</p>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto" onScroll={loadMore}>
            {conversations.map((x) => (
              <button
                key={x.id}
                onClick={() => setSelected(x.id)}
                className={`w-full border-b px-4 py-4 text-left hover:bg-muted/50 ${selected === x.id ? 'border-l-2 border-l-primary bg-primary/5' : ''}`}
              >
                <div className="flex items-start gap-3">
                  <div className="relative flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
                    {(x.user_ref || 'K').slice(0, 1).toUpperCase()}
                    <span
                      title={statusLabel[x.status]}
                      aria-label={statusLabel[x.status]}
                      className={`absolute -bottom-0.5 -right-0.5 size-3 rounded-full border-2 border-card ${statusClass[x.status]}`}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold">
                        {x.user_ref || 'Khách ẩn danh'}
                      </span>
                      <div className="flex shrink-0 items-center gap-2">
                        <ChannelBadge channel={x.channel} />
                      </div>
                    </div>
                    <div className="mt-2 min-w-0">
                      <div className="mt-2 flex items-center gap-2">
                        <span
                          className={`shrink-0 text-xs font-medium text-foreground ${x.last_message_sender === 'customer' ? 'hidden' : ''}`}
                        >
                          {x.last_message_sender === 'agent'
                            ? 'Nhân viên:'
                            : x.last_message_sender === 'customer'
                              ? 'Khách hàng:'
                              : 'Bot:'}
                        </span>
                        <span className="min-w-0 truncate text-xs text-muted-foreground">
                          {x.latest_message || x.last_message || x.preview || 'Chưa có tin nhắn'}
                        </span>
                        <span className="hidden text-xs text-muted-foreground">
                          {x.handover_mode === 'human' ? 'Nhân viên' : 'Bot'}
                        </span>
                        <span className="shrink-0 text-[10px] text-muted-foreground">
                          · {fmtMessageTime(x.latest_at || x.updated_at)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </button>
            ))}
            {list.isFetchingNextPage && (
              <p className="p-4 text-center text-xs text-muted-foreground">Đang tải thêm...</p>
            )}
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
              <div className="flex shrink-0 items-center gap-3 border-b bg-card px-5 py-3">
                <div className="relative flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-base font-semibold text-primary">
                  {contactAvatar ? <img src={contactAvatar} alt="" className="size-full rounded-full object-cover" /> : contactName.slice(0, 1).toUpperCase()}
                  <span
                    title={statusLabel[c.status]}
                    aria-label={statusLabel[c.status]}
                    className={`absolute -bottom-0.5 -right-0.5 size-3.5 rounded-full border-2 border-card ${statusClass[c.status]}`}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="truncate font-semibold">{contactName}</h2>
                    <span className="hidden">
                      <ChannelBadge channel={c.channel} />
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">ID: {c.id}</p>
                  <div className="hidden">
                    <span className="flex items-center gap-2">
                      <ChannelBadge channel={c.channel} />
                      <span>{c.collection_slug}</span>
                      <span>•</span>
                      <span>{c.handover_mode === 'human' ? 'Nhân viên' : 'Bot'}</span>
                    </span>
                  </div>
                  <span
                    title={statusLabel[c.status]}
                    aria-label={statusLabel[c.status]}
                    className="hidden"
                  />
                </div>
                <ChannelBadge channel={c.channel} />
                <button
                  type="button"
                  onClick={() =>
                    action.mutate({
                      path: `engagement/conversations/${selected}/handover`,
                      body: { mode: c.handover_mode === 'human' ? 'ai' : 'human' }
                    })
                  }
                  className="shrink-0 rounded-lg border bg-background px-3 py-2 text-xs font-medium hover:bg-muted"
                >
                  {c.handover_mode === 'human' ? 'Trả cho bot' : 'Giao nhân viên'}
                </button>
              </div>
              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-5">
                {c.messages.map((m, index) => {
                  const repeatedQuery = !!m.query && !!m.answer && c.messages.slice(0, index).some((previous) => previous.query === m.query);
                  return (
                  <div key={m.id} className="space-y-2">
                    {m.query && !repeatedQuery && (
                      <Bubble
                        text={m.query}
                        label="Khách hàng"
                        kind="customer"
                        createdAt={m.created_at}
                      />
                    )}
                    {m.answer && (
                      <Bubble
                        text={m.answer}
                        label={m.sender_type === 'agent' ? 'Nhân viên' : 'Chatbot'}
                        kind={m.sender_type === 'agent' ? 'agent' : 'bot'}
                        createdAt={m.created_at}
                      />
                    )}
                  </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>
              <form onSubmit={send} className="shrink-0 border-t bg-card p-4">
                <div className="flex gap-2">
                  <textarea
                    value={text}
                    onChange={(e) => {
                      setText(e.target.value);
                      if (e.target.value.trim()) {
                        notifyTyping(true);
                        if (typingTimer.current) clearTimeout(typingTimer.current);
                        typingTimer.current = setTimeout(() => notifyTyping(false), 12000);
                      } else {
                        if (typingTimer.current) clearTimeout(typingTimer.current);
                        notifyTyping(false);
                      }
                    }}
                    disabled={c.status === 'closed' || c.handover_mode !== 'human'}
                    className="min-h-11 flex-1 rounded-xl border px-3 py-2.5 text-sm disabled:cursor-not-allowed disabled:bg-muted"
                    placeholder="Nhập tin nhắn cho khách hàng..."
                  />
                  <button
                    disabled={
                      c.status === 'closed' ||
                      c.handover_mode !== 'human' ||
                      !text.trim() ||
                      action.isPending
                    }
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




