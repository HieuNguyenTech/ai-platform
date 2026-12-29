'use client';

import { useEffect, useRef, useState } from 'react';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { api, type ChatSettings } from '@/lib/api';

/** Biến URL trong câu trả lời thành link bấm được (mở tab mới). */
function Linkified({ text }: { text: string }) {
  return (
    <>
      {text.split(/(https?:\/\/[^\s<>)]+[^\s<>).,;:!?])/g).map((part, i) =>
        i % 2 ? (
          <a key={i} href={part} target='_blank' rel='noreferrer' className='text-primary break-all underline underline-offset-2'>
            {part}
          </a>
        ) : (
          part
        )
      )}
    </>
  );
}

type Citation = { articleId: number; title: string; url: string | null };
type Msg = { role: 'user' | 'assistant' | 'error'; text: string; citations?: Citation[]; next?: string[] };

/**
 * Khung chat thử luôn mở trên trang chatbot. Gọi qua API admin nên không cần khóa công khai hay Origin.
 * Giao diện lấy theo cấu hình widget (màu, tên, ảnh, lời chào, gợi ý), đổi cấu hình là thấy ngay.
 */
export function DirectChatPanel({ slug, settings }: { slug: string; settings?: ChatSettings }) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [value, setValue] = useState('');
  const [conversationId, setConversationId] = useState<string>();
  const [loading, setLoading] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMessages([]);
    setConversationId(undefined);
  }, [slug]);
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, loading]);

  const w = settings?.widget;
  const color = w?.color || '#16a34a';
  const ready = !!settings?.chatEnabled && settings.hasDifyKey;

  async function send(text?: string) {
    const message = (text ?? value).trim();
    if (!message || loading || !ready) return;
    setValue('');
    setMessages((m) => [...m, { role: 'user', text: message }]);
    setLoading(true);
    try {
      const r = await api<{ answer: string; conversationId: string; citations?: Citation[]; suggestions?: string[] }>(`collections/${encodeURIComponent(slug)}/chat/test`, {
        method: 'POST',
        body: { message, conversationId }
      });
      setConversationId(r.conversationId);
      setMessages((m) => [...m, { role: 'assistant', text: r.answer || '(không có câu trả lời)', citations: r.citations, next: r.suggestions }]);
    } catch (e) {
      setMessages((m) => [...m, { role: 'error', text: e instanceof Error ? e.message : 'Không gửi được câu hỏi' }]);
    } finally {
      setLoading(false);
    }
  }

  const avatar = w?.avatarUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={w.avatarUrl} alt='' className='size-8 shrink-0 rounded-full object-cover' />
  ) : (
    <div className='flex size-8 shrink-0 items-center justify-center rounded-full text-white' style={{ background: color }}>
      <Icons.robot className='size-4' />
    </div>
  );
  const bubble = 'max-w-[82%] rounded-[18px] px-3.5 py-2.5 text-sm whitespace-pre-wrap shadow-sm';

  return (
    <div className='bg-background ring-border flex h-full min-h-[420px] flex-col overflow-hidden rounded-[var(--console-radius-panel)] shadow-sm ring-1'>
      <div className='flex shrink-0 items-center gap-3 px-4 py-3 text-white' style={{ background: color }}>
        {w?.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={w.avatarUrl} alt='' className='size-10 shrink-0 rounded-2xl bg-white/20 object-cover' />
        ) : (
          <div className='flex size-10 shrink-0 items-center justify-center rounded-2xl bg-white/20'>
            <Icons.robot />
          </div>
        )}
        <div className='min-w-0'>
          <div className='truncate font-medium'>{w?.title || settings?.name || 'Chat thử'}</div>
          <div className='truncate text-xs text-white/80'>{w?.subtitle || 'Chat thử trực tiếp'}</div>
        </div>
        <button
          type='button'
          title='Cuộc trò chuyện mới'
          aria-label='Cuộc trò chuyện mới'
          onClick={() => {
            setMessages([]);
            setConversationId(undefined);
          }}
          className='ml-auto flex size-8 shrink-0 items-center justify-center rounded-full bg-white/20 hover:bg-white/30'
        >
          <Icons.refresh className='size-4' />
        </button>
      </div>

      {!settings ? (
        <p className='text-muted-foreground p-6 text-center text-sm'>Đang tải cấu hình chat…</p>
      ) : !ready ? (
        <div className='p-4'>
          <div className='rounded-lg border border-warning/30 bg-warning-soft p-4 text-sm text-warning'>
            Chatbot chưa chat được: cần bật chat và nhập khóa Dify trong phần “Chat và nhúng” bên cạnh, rồi bấm Lưu.
          </div>
        </div>
      ) : (
        <>
          <div className='bg-muted/20 min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-3'>
            <div className='flex items-end gap-2'>
              {avatar}
              <div className={`${bubble} bg-background rounded-bl-md ring-1 ring-border`}>{w?.greeting || 'Hãy đặt câu hỏi để bắt đầu.'}</div>
            </div>
            {!messages.length && !!w?.suggestions?.length && (
              <div className='flex flex-wrap gap-2 pl-10'>
                {w.suggestions.map((q) => (
                  <button
                    key={q}
                    type='button'
                    disabled={loading}
                    onClick={() => void send(q)}
                    className='bg-background hover:bg-muted rounded-full px-3 py-1.5 text-xs ring-1 transition'
                    style={{ color, boxShadow: `inset 0 0 0 1px ${color}` }}
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}
            {messages.map((m, i) =>
              m.role === 'user' ? (
                <div key={i} className={`${bubble} ml-auto rounded-br-md text-white`} style={{ background: color }}>
                  {m.text}
                </div>
              ) : m.role === 'error' ? (
                <div key={i} className='text-destructive bg-destructive/10 rounded-lg px-3 py-2 text-sm'>
                  {m.text}
                </div>
              ) : (
                <div key={i} className='flex items-end gap-2'>
                  {avatar}
                  <div className={`${bubble} bg-background rounded-bl-md ring-1 ring-border`}>
                    <Linkified text={m.text} />
                    {!!m.citations?.filter((c) => !c.url || !m.text.includes(c.url)).length && (
                      <div className='text-muted-foreground mt-2 grid gap-0.5 border-t pt-2 text-xs'>
                        <span className='font-medium'>Nguồn tham khảo</span>
                        {m.citations.filter((c) => !c.url || !m.text.includes(c.url)).map((c) => (
                          <a key={c.articleId} href={c.url ?? undefined} target='_blank' rel='noreferrer' className={c.url ? 'text-primary underline underline-offset-2' : ''}>
                            {c.title}
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )
            )}
            {!loading && !!messages.at(-1)?.next?.length && (
              <div className='flex flex-wrap gap-2 pl-10'>
                {messages.at(-1)!.next!.map((q) => (
                  <button
                    key={q}
                    type='button'
                    onClick={() => void send(q)}
                    className='bg-background hover:bg-muted rounded-full px-3 py-1.5 text-left text-xs transition'
                    style={{ color, boxShadow: `inset 0 0 0 1px ${color}` }}
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}
            {loading && (
              <div className='flex items-end gap-2'>
                {avatar}
                <div className='bg-muted text-muted-foreground rounded-2xl px-3.5 py-2 text-sm'>Đang trả lời…</div>
              </div>
            )}
            <div ref={end} />
          </div>
          <div className='shrink-0 border-t p-3'>
            <div className='bg-muted/40 focus-within:ring-primary/30 ring-border flex items-end gap-2 rounded-2xl p-1.5 ring-1 focus-within:ring-2'>
              <Textarea
                className='min-h-10 resize-none border-0 bg-transparent shadow-none focus-visible:ring-0'
                value={value}
                onChange={(e) => setValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void send();
                  }
                }}
                placeholder={w?.placeholder || 'Nhập câu hỏi của bạn…'}
                rows={1}
                disabled={loading}
              />
              <Button className='h-10 min-h-10 w-10 min-w-10 shrink-0 rounded-full p-0 text-white shadow-sm hover:opacity-90' style={{ background: color }} onClick={() => void send()} disabled={loading || !value.trim()} aria-label='Gửi tin nhắn'>
                <Icons.send className='size-4' />
              </Button>
            </div>
            <p className='text-muted-foreground mt-1.5 text-center text-[11px]'>Chat thử, có tính vào hạn mức và lịch sử hội thoại · Enter để gửi</p>
          </div>
        </>
      )}
    </div>
  );
}
