'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

type Conversation = { id: string; collection_slug: string; user_ref: string | null; channel: string; status: 'open' | 'pending' | 'closed'; handover_mode: 'ai' | 'human'; updated_at: string };
type Message = { id: string; query: string | null; answer: string | null; sender_type: string; created_at: string };
type Detail = Conversation & { messages: Message[] };
type Filter = 'all' | Conversation['status'];

const filters: { value: Filter; label: string }[] = [
  { value: 'all', label: 'Táº¥t cáº£' }, { value: 'open', label: 'Äang hoáº¡t Ä‘á»™ng' },
  { value: 'pending', label: 'Chá» xá»­ lÃ½' }, { value: 'closed', label: 'ÄÃ£ Ä‘Ã³ng' }
];
const statusMeta = (status: Conversation['status']) => ({
  open: { label: 'Äang hoáº¡t Ä‘á»™ng', className: 'bg-emerald-100 text-emerald-700' },
  pending: { label: 'Chá» xá»­ lÃ½', className: 'bg-amber-100 text-amber-700' },
  closed: { label: 'ÄÃ£ Ä‘Ã³ng', className: 'bg-muted text-muted-foreground' }
}[status]);
const formatTime = (value: string) => new Date(value).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

function StatusPill({ status }: { status: Conversation['status'] }) {
  const meta = statusMeta(status);
  if (status === 'open') return <span className='inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700'><span className='size-2 rounded-full bg-emerald-500' />{meta.label}</span>;
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-medium ${meta.className}`}>{meta.label}</span>;
}

function MessageBubble({ message, type, text }: { message: Message; type: 'customer' | 'bot' | 'agent'; text: string }) {
  const styles = { customer: 'mr-auto bg-background ring-1 ring-foreground/10', bot: 'mr-auto border border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/30', agent: 'ml-auto bg-primary text-primary-foreground' };
  const labels = { customer: 'KhÃ¡ch hÃ ng', bot: 'Bot', agent: 'NhÃ¢n viÃªn' };
  return <div className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm shadow-sm sm:max-w-[76%] ${styles[type]}`}><p className='mb-1 text-[11px] font-semibold opacity-70'>{labels[type]}</p><p className='whitespace-pre-wrap break-words'>{text}</p><p className='mt-2 text-[10px] opacity-60'>{formatTime(message.created_at)}</p></div>;
}

export default function EngagementPage() {
  const qc = useQueryClient(); const [selected, setSelected] = useState<string | null>(null); const [filter, setFilter] = useState<Filter>('all'); const [text, setText] = useState('');
  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_WEBSOCKET_URL || 'wss://api-platform.vietnamseed.com.vn/api/v1/admin/engagement/ws';
    const ws = new WebSocket(url);
    ws.onmessage = event => { const e = JSON.parse(event.data); if (e.type === 'conversation.created' || e.type === 'message.created') { qc.invalidateQueries({ queryKey: ['engagement-conversations'] }); if (e.conversationId === selected) qc.invalidateQueries({ queryKey: ['engagement-conversation', selected] }); } };
    return () => ws.close();
  }, [qc, selected]);
  const list = useQuery({ queryKey: ['engagement-conversations', filter], queryFn: () => api<Conversation[]>(`engagement/conversations${filter === 'all' ? '' : `?status=${filter}`}`) });
  const detail = useQuery({ queryKey: ['engagement-conversation', selected], queryFn: () => api<Detail>(`engagement/conversations/${selected}`), enabled: !!selected });
  const action = useMutation({ mutationFn: ({ path, body }: { path: string; body: unknown }) => api(path, { method: 'POST', body }), onSuccess: () => { setText(''); qc.invalidateQueries({ queryKey: ['engagement-conversations'] }); qc.invalidateQueries({ queryKey: ['engagement-conversation', selected] }); } });
  const conversation = detail.data;
  const send = (event: React.FormEvent) => { event.preventDefault(); if (selected && text.trim() && conversation?.handover_mode === 'human') action.mutate({ path: `engagement/conversations/${selected}/messages`, body: { content: text.trim() } }); };
  return <div className='flex min-h-[calc(100vh-8rem)] flex-col gap-5'>
    <header className='rounded-2xl border bg-card p-5 shadow-sm'><div className='flex flex-wrap items-start justify-between gap-4'><div><p className='text-sm font-medium text-primary'>ChÄƒm sÃ³c khÃ¡ch hÃ ng</p><h1 className='mt-1 text-2xl font-semibold tracking-tight'>Há»™p thÆ° CSKH</h1><p className='mt-1 text-sm text-muted-foreground'>Theo dÃµi vÃ  tráº£ lá»i há»™i thoáº¡i khi nhÃ¢n viÃªn tiáº¿p quáº£n chatbot.</p></div><div className='flex flex-wrap gap-1 rounded-xl bg-muted/60 p-1'>{filters.map(item => <button key={item.value} onClick={() => setFilter(item.value)} className={`rounded-lg px-3 py-2 text-xs font-medium transition ${filter === item.value ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>{item.label}</button>)}</div></div></header>
    <main className='grid min-h-[680px] flex-1 overflow-hidden rounded-2xl border bg-card shadow-sm lg:h-[calc(100vh-15rem)] lg:max-h-[calc(100vh-15rem)] lg:grid-cols-[330px_minmax(0,1fr)]'>
      <aside className='flex min-h-[300px] flex-col border-b lg:min-h-0 lg:border-b-0 lg:border-r'><div className='flex items-center justify-between border-b px-4 py-4'><div><h2 className='font-semibold'>Há»™i thoáº¡i</h2><p className='text-xs text-muted-foreground'>Tin nháº¯n gáº§n Ä‘Ã¢y</p></div><span className='rounded-full bg-muted px-2.5 py-1 text-xs font-medium'>{list.data?.length ?? 0}</span></div><div className='min-h-0 flex-1 overflow-y-auto'>{list.isLoading ? <p className='p-5 text-sm text-muted-foreground'>Äang táº£i há»™i thoáº¡i...</p> : list.isError ? <p className='p-5 text-sm text-destructive'>KhÃ´ng thá»ƒ táº£i danh sÃ¡ch.</p> : list.data?.length ? list.data.map(item => <button key={item.id} onClick={() => setSelected(item.id)} className={`w-full border-b px-4 py-4 text-left transition hover:bg-muted/50 ${selected === item.id ? 'border-l-2 border-l-primary bg-primary/5' : ''}`}><div className='flex items-center justify-between gap-3'><span className='truncate text-sm font-semibold'>{item.user_ref || 'KhÃ¡ch áº©n danh'}</span><span className='shrink-0 text-[10px] text-muted-foreground'>{formatTime(item.updated_at)}</span></div><p className='mt-1 text-xs text-muted-foreground'>{item.channel} Â· {item.handover_mode === 'human' ? 'NhÃ¢n viÃªn' : 'Bot'}</p><div className='mt-2'><StatusPill status={item.status} /></div></button>) : <p className='p-5 text-sm text-muted-foreground'>ChÆ°a cÃ³ há»™i thoáº¡i.</p>}</div></aside>
      <section className='flex min-h-0 min-w-0 flex-col bg-muted/10'>{!conversation ? <div className='m-auto px-6 text-center'><div className='mx-auto mb-4 flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-2xl'>ðŸ’¬</div><h2 className='font-semibold'>Chá»n má»™t há»™i thoáº¡i</h2><p className='mt-1 text-sm text-muted-foreground'>Chá»n khÃ¡ch hÃ ng á»Ÿ danh sÃ¡ch bÃªn trÃ¡i Ä‘á»ƒ xem vÃ  tráº£ lá»i tin nháº¯n.</p></div> : <><div className='flex items-center justify-between gap-4 border-b bg-card px-5 py-4'><div className='flex min-w-0 items-center gap-3'><div className='flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary'>{(conversation.user_ref || 'K').slice(0, 1).toUpperCase()}</div><div className='min-w-0'><div className='flex items-center gap-2'><h2 className='truncate font-semibold'>{conversation.user_ref || 'Khách ẩn danh'}</h2><StatusPill status={conversation.status} /></div><p className='mt-1 truncate text-xs text-muted-foreground'>{conversation.channel} · {conversation.collection_slug}</p></div></div><div className='flex shrink-0 items-center gap-2'>{conversation.handover_mode === 'human' && <span className='hidden rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-medium text-amber-800 sm:inline-flex'>Nhân viên đang chat</span>}<button className='rounded-lg border bg-background px-3 py-2 text-xs font-medium hover:bg-muted' onClick={() => action.mutate({ path: `engagement/conversations/${selected}/handover`, body: { mode: conversation.handover_mode === 'human' ? 'ai' : 'human' } })}>{conversation.handover_mode === 'human' ? 'Trả cho bot' : 'Tiếp quản'}</button></div></div><div className='min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-5'>{conversation.messages.map(message => message.sender_type === 'agent' ? <MessageBubble key={message.id} message={message} type='agent' text={message.answer || ''} /> : <div key={message.id} className='space-y-3'>{message.query && <MessageBubble message={message} type='customer' text={message.query} />}{message.answer && <MessageBubble message={message} type='bot' text={message.answer} />}</div>)}</div><form onSubmit={send} className='shrink-0 border-t bg-card p-4'><div className='mb-3 flex justify-end'><button type='button' className='text-xs font-medium text-muted-foreground hover:text-foreground' onClick={() => action.mutate({ path: `engagement/conversations/${selected}/status`, body: { status: conversation.status === 'closed' ? 'open' : 'closed' } })}>{conversation.status === 'closed' ? 'Má»Ÿ láº¡i há»™i thoáº¡i' : 'ÄÃ³ng há»™i thoáº¡i'}</button></div><div className='flex gap-2'><textarea value={text} onChange={event => setText(event.target.value)} disabled={conversation.status === 'closed' || conversation.handover_mode !== 'human'} placeholder={conversation.handover_mode === 'human' ? 'Nháº­p tin nháº¯n cho khÃ¡ch hÃ ng...' : 'Tiáº¿p quáº£n há»™i thoáº¡i Ä‘á»ƒ tráº£ lá»i trá»±c tiáº¿p.'} className='min-h-11 min-w-0 flex-1 resize-none rounded-xl border bg-background px-3 py-2.5 text-sm outline-none ring-primary/20 focus:ring-2 disabled:cursor-not-allowed disabled:bg-muted' /><button disabled={conversation.status === 'closed' || conversation.handover_mode !== 'human' || !text.trim() || action.isPending} className='rounded-xl bg-primary px-5 text-sm font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-40'>Gá»­i</button></div></form></>}</section>
    </main>
  </div>;
}


