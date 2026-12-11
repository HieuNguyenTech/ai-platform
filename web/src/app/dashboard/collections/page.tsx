'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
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
import { api, type Collection, type CollectionRules, type Paginated } from '@/lib/api';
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

export default function CollectionsPage() {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [secret, setSecret] = useState<{ key: string; slug: string } | null>(null);
  const [chatSlug, setChatSlug] = useState<string | null>(null);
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
