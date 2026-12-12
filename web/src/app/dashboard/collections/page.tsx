'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ChatSettingsDialog } from '@/components/admin/chat-settings-dialog';
import { CollectionDialog } from '@/components/admin/collection-dialog';
import { useConfirm } from '@/components/admin/confirm';
import { DataTable } from '@/components/data-table/data-table';
import { FilterSelect } from '@/components/data-table/filter-select';
import { useListParams } from '@/hooks/use-list-params';
import { PageHeader } from '@/components/admin/page-header';
import { RowActions } from '@/components/admin/row-actions';
import { SecretDialog } from '@/components/admin/secret-dialog';
import { StatusBadge } from '@/components/admin/status-badge';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { api, type ChatSettings, type Collection, type CollectionRules, type Paginated } from '@/lib/api';
import { formatNumber, formatRelative } from '@/lib/format';

const RULE_FIELDS: { key: keyof CollectionRules; label: string; placeholder: string }[] = [
  { key: 'sourceIds', label: 'Nguồn', placeholder: 'gst-cms, shop' },
  { key: 'sourceTypes', label: 'Loại nội dung', placeholder: 'article' },
  { key: 'languages', label: 'Ngôn ngữ', placeholder: 'vi, en' },
  { key: 'categories', label: 'Danh mục', placeholder: 'Quy trình canh tác' },
  { key: 'tags', label: 'Thẻ', placeholder: 'lúa, ngô' }
];

/** Hiện nguồn được đọc. Luật cũ có thêm bộ lọc khác vẫn hiện ra, cho tới khi lưu lại chatbot. */
function RulesSummary({ rules }: { rules: CollectionRules }) {
  const parts = RULE_FIELDS.filter((f) => rules[f.key]?.length);
  if (!parts.length) return <span className='text-amber-600 dark:text-amber-400'>Tất cả nguồn</span>;
  return (
    <div className='flex flex-wrap gap-1'>
      {parts.map((f) => (
        <span key={f.key} className='bg-muted rounded-md px-1.5 py-0.5 text-xs'>
          <span className='text-muted-foreground'>{f.label}:</span> {rules[f.key]!.join(', ')}
        </span>
      ))}
    </div>
  );
}

type Editing = { mode: 'create' } | { mode: 'edit'; item: Collection };

type TestMessage = { role: 'user' | 'assistant'; text: string };

function DirectChat({ slug, onClose }: { slug: string | null; onClose: () => void }) {
  const [settings, setSettings] = useState<ChatSettings | null>(null);
  const [messages, setMessages] = useState<TestMessage[]>([]);
  const [value, setValue] = useState('');
  const [conversationId, setConversationId] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = !!slug;
  useEffect(() => {
    if (!slug) return;
    let active = true;
    setSettings(null);
    setMessages([]);
    setConversationId(undefined);
    setError(null);
    void api<ChatSettings>(`collections/${encodeURIComponent(slug)}/chat`)
      .then((data) => { if (active) setSettings(data); })
      .catch((e) => { if (active) setError(e instanceof Error ? e.message : 'Không tải được cấu hình chat'); });
    return () => { active = false; };
  }, [slug]);

  const reset = () => {
    setSettings(null);
    setMessages([]);
    setValue('');
    setConversationId(undefined);
    setError(null);
  };

  const send = async (text?: string) => {
    const message = (text ?? value).trim();
    if (!message || !slug || !settings?.publicKey || loading) return;
    setValue('');
    setError(null);
    setMessages((old) => [...old, { role: 'user', text: message }]);
    setLoading(true);
    try {
      const res = await fetch(`/api/v1/chat/${encodeURIComponent(slug)}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-widget-key': settings.publicKey },
        body: JSON.stringify({ message, conversationId, user: 'dashboard-test', stream: false })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.message ?? `Lỗi ${res.status}`);
      setConversationId(data.conversationId);
      setMessages((old) => [...old, { role: 'assistant', text: data.answer || '(không có câu trả lời)' }]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không thể gửi câu hỏi');
    } finally {
      setLoading(false);
    }
  };

  const w = settings?.widget;
  const color = w?.color || undefined;
  const avatar = w?.avatarUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={w.avatarUrl} alt='' className='size-8 shrink-0 rounded-full object-cover' />
  ) : (
    <div className='bg-primary/10 text-primary flex size-8 shrink-0 items-center justify-center rounded-full'><Icons.robot className='size-4' /></div>
  );
  const bubble = 'max-w-[82%] rounded-[18px] px-3.5 py-2.5 text-sm whitespace-pre-wrap shadow-sm';
  const userStyle = color ? { backgroundColor: color, color: '#fff' } : undefined;

  return (
    open && (
      <div className={`fixed bottom-4 z-50 w-[calc(100vw-2rem)] sm:w-[400px] ${w?.position === 'left' ? 'left-4' : 'right-4'}`}>
        <div className='bg-background flex h-[min(640px,85dvh)] flex-col overflow-hidden rounded-2xl shadow-2xl ring-1 ring-border'>
        <div
          className={`text-primary-foreground relative flex shrink-0 flex-row items-center gap-3 px-5 py-4 ${color ? '' : 'from-primary to-primary/70 bg-gradient-to-br'}`}
          style={color ? { backgroundColor: color, color: '#fff' } : undefined}
        >
          {w?.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={w.avatarUrl} alt='' className='size-11 shrink-0 rounded-2xl bg-white/20 object-cover' />
          ) : (
            <div className='flex size-11 shrink-0 items-center justify-center rounded-2xl bg-white/20'><Icons.robot /></div>
          )}
          <div className='min-w-0'>
            <div className='truncate font-semibold'>{settings?.widget.title || 'Chat trực tiếp'}</div>
            <div className='truncate text-sm text-white/75'>{settings?.widget.subtitle || 'Trực tuyến · Trả lời ngay'}</div>
          </div>
          <button type='button' aria-label='Đóng' onClick={() => { reset(); onClose(); }} className='ml-auto flex size-8 shrink-0 items-center justify-center rounded-full bg-white/20 hover:bg-white/30'>✕</button>
        </div>
        <div className='flex min-h-0 flex-1 flex-col gap-3 p-3'>
        {!settings ? (
          <div className='py-10 text-center text-sm'>
            {error ? <span className='text-destructive'>{error}</span> : <span className='text-muted-foreground'>Đang tải cấu hình chat…</span>}
          </div>
        ) : !settings.chatEnabled || !settings.publicKey ? (
          <div className='rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-200'>
            Chatbot chưa bật hoặc chưa có public key. Hãy mở “Chat và nhúng” để cấu hình trước.
          </div>
        ) : (
          <>
            <div className='bg-muted/20 min-h-72 flex-1 space-y-3 overflow-y-auto rounded-lg p-3'>
              <div className='flex items-end gap-2'>
                {avatar}
                <div className={`${bubble} bg-background rounded-bl-md ring-1 ring-border`}>{w?.greeting || 'Hãy đặt câu hỏi để bắt đầu.'}</div>
              </div>
              {!messages.length && !!w?.suggestions?.length && (
                <div className='flex flex-wrap gap-2 pl-10'>
                  {w.suggestions.map((q) => (
                    <button key={q} type='button' disabled={loading} onClick={() => void send(q)} className='bg-background hover:bg-muted rounded-full px-3 py-1.5 text-xs ring-1 ring-border transition' style={color ? { color, borderColor: color } : undefined}>{q}</button>
                  ))}
                </div>
              )}
              {messages.map((m, i) => m.role === 'user' ? (
                <div key={i} className={`${bubble} bg-primary text-primary-foreground ml-auto rounded-br-md`} style={userStyle}>{m.text}</div>
              ) : (
                <div key={i} className='flex items-end gap-2'>
                  {avatar}
                  <div className={`${bubble} bg-background rounded-bl-md ring-1 ring-border`}>{m.text}</div>
                </div>
              ))}
              {loading && <div className='flex items-end gap-2'>{avatar}<div className='bg-muted text-muted-foreground rounded-2xl px-3.5 py-2 text-sm'>Đang trả lời…</div></div>}
            </div>
            {error && <p className='text-destructive text-sm'>{error}</p>}
            <div className='bg-muted/40 focus-within:ring-primary/30 flex items-end gap-2 rounded-2xl p-1.5 ring-1 ring-border focus-within:ring-2'>
              <Textarea className='min-h-10 resize-none border-0 bg-transparent shadow-none focus-visible:ring-0' value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }} placeholder={settings.widget.placeholder || 'Nhập câu hỏi của bạn…'} rows={1} disabled={loading} />
              <Button className='size-10 shrink-0 rounded-xl p-0' style={userStyle} onClick={() => void send()} disabled={loading || !value.trim()} aria-label='Gửi'>↑</Button>
            </div>
            <p className='text-muted-foreground text-center text-[11px]'>Hỗ trợ bởi GST AI · Enter để gửi</p>
          </>
        )}
        </div>
        </div>
      </div>
    )
  );
}

export default function CollectionsPage() {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [secret, setSecret] = useState<{ key: string; slug: string } | null>(null);
  const [chatSlug, setChatSlug] = useState<string | null>(null);
  const [testChatSlug, setTestChatSlug] = useState<string | null>(null);
  const params = useListParams({ filterKeys: ['chat'] });
  const list = useQuery({
    queryKey: ['collections', params.query],
    queryFn: () => api<Paginated<Collection>>(`collections?${params.query}`),
    placeholderData: (prev) => prev
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['collections'] });

  const openEditor = (e: Editing) => setEditing(e);

  const rotate = useMutation({
    mutationFn: (slug: string) => api<{ slug: string; apiKey: string }>(`collections/${encodeURIComponent(slug)}/rotate-key`, { method: 'POST' }),
    onSuccess: (r) => setSecret({ key: r.apiKey, slug: r.slug }),
    onError: (e) => toast.error(e.message)
  });
  const remove = useMutation({
    mutationFn: (slug: string) => api(`collections/${encodeURIComponent(slug)}`, { method: 'DELETE' }),
    onSuccess: () => toast.success('Đã xóa chatbot'),
    onError: (e) => toast.error(e.message),
    onSettled: refresh
  });

  const current = editing?.mode === 'edit' ? editing.item : null;

  // Tải cấu hình chỉ khi mở hộp thoại để không tạo thêm request cho từng dòng.
  // Component tự tải bằng API admin khi được mở.
  const addButton = (
    <Button onClick={() => openEditor({ mode: 'create' })}>
      <Icons.add />
      Thêm chatbot
    </Button>
  );

  return (
    <>
      <PageHeader
        icon={Icons.robot}
        title='Chatbot'
        description='Mỗi chatbot đọc toàn bộ bài của các nguồn được chọn. Bấm “Chat và nhúng” để gắn Dify và lấy mã nhúng website.'
        actions={addButton}
      />
      <DataTable
        list={params}
        data={list.data?.data}
        meta={list.data?.meta}
        loading={list.isLoading}
        error={list.error}
        rowKey={(c) => c.slug}
        searchPlaceholder='Tìm tên hoặc slug…'
        filters={
          <FilterSelect
            label='Chat: tất cả'
            items={[
              { value: 'on', label: 'Đang bật chat' },
              { value: 'off', label: 'Chưa bật chat' }
            ]}
            value={params.filters.chat}
            onChange={(chat) => params.set({ chat })}
          />
        }
        empty={{
          icon: Icons.robot,
          title: 'Chưa có chatbot nào',
          description: 'Tạo chatbot rồi chọn nguồn dữ liệu nó được đọc.',
          action: addButton
        }}
        columns={[
          {
            id: 'name',
            header: 'Chatbot',
            sortKey: 'name',
            hideable: false,
            cell: (c) => (
              <div className='grid'>
                <span className='font-medium'>{c.name}</span>
                <span className='text-muted-foreground font-mono text-xs'>{c.slug}</span>
              </div>
            )
          },
          { id: 'rules', header: 'Nguồn được đọc', className: 'max-w-80 whitespace-normal', cell: (c) => <RulesSummary rules={c.rules} /> },
          { id: 'count', header: 'Số bài', align: 'right', cell: (c) => formatNumber(c.matchingArticles) },
          {
            id: 'chat',
            header: 'Chat',
            cell: (c) => <StatusBadge status={c.chatEnabled ? 'enabled' : 'disabled'} />
          },
          { id: 'updated', header: 'Cập nhật', sortKey: 'updatedAt', cell: (c) => <span className='text-muted-foreground'>{formatRelative(c.updatedAt)}</span> },
          {
            id: 'actions',
            header: '',
            hideable: false,
            align: 'right',
            cell: (c) => (
              <div className='flex justify-end gap-1'>
                <Button size='sm' variant='outline' onClick={() => setTestChatSlug(c.slug)}>
                  <Icons.messages />
                  Chat trực tiếp
                </Button>
                <Button size='sm' variant='outline' onClick={() => setChatSlug(c.slug)}>
                  <Icons.messages />
                  Chat và nhúng
                </Button>
                <RowActions
                  actions={[
                    { label: 'Sửa nguồn được đọc', icon: Icons.edit, onClick: () => openEditor({ mode: 'edit', item: c }) },
                    {
                      label: 'Cấp khóa Knowledge mới',
                      icon: Icons.key,
                      onClick: async () => {
                        if (
                          await confirm({
                            title: `Cấp khóa mới cho “${c.name}”?`,
                            description: 'Khóa cũ (Dify External Knowledge, API chat phía server) mất hiệu lực ngay.',
                            confirmLabel: 'Cấp khóa mới',
                            destructive: true
                          })
                        )
                          rotate.mutate(c.slug);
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
                            description: 'Dify, widget và các hệ thống đang dùng khóa của chatbot này sẽ ngừng hoạt động. Dữ liệu bài viết không bị xóa.',
                            confirmLabel: 'Xóa',
                            destructive: true
                          })
                        )
                          remove.mutate(c.slug);
                      }
                    }
                  ]}
                />
              </div>
            )
          }
        ]}
      />

      <CollectionDialog
        open={!!editing}
        current={current}
        onClose={() => setEditing(null)}
        onSaved={(r) => {
          setEditing(null);
          refresh();
          if (r.apiKey) setSecret({ key: r.apiKey, slug: r.slug });
          else toast.success(`Đã lưu. Chatbot đang đọc ${formatNumber(r.matchingArticles)} bài.`);
        }}
      />

      <ChatSettingsDialog slug={chatSlug} onClose={() => setChatSlug(null)} />
      <DirectChat slug={testChatSlug} onClose={() => setTestChatSlug(null)} />

      <SecretDialog
        title='Khóa Knowledge của chatbot'
        description='Dùng cho Dify (External Knowledge API) và cho máy chủ gọi API chat.'
        value={secret?.key ?? null}
        onClose={() => setSecret(null)}
        extra={
          secret && (
            <div className='bg-muted/50 grid gap-1 rounded-lg p-3 text-sm'>
              <span className='font-medium'>Khai báo trong Dify → Knowledge → External Knowledge API</span>
              <span className='text-muted-foreground'>
                Endpoint: <code className='font-mono text-xs'>http://gst-ai-app:3100/api/v1/kb/{secret.slug}</code>
              </span>
              <span className='text-muted-foreground'>API Key: khóa ở trên</span>
            </div>
          )
        }
      />
    </>
  );
}
