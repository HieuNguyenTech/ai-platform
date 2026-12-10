'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { ChatSettingsDialog } from '@/components/admin/chat-settings-dialog';
import { useConfirm } from '@/components/admin/confirm';
import { DataTable } from '@/components/data-table/data-table';
import { FilterSelect } from '@/components/data-table/filter-select';
import { useListParams } from '@/hooks/use-list-params';
import { FormField, splitList } from '@/components/admin/form-field';
import { PageHeader } from '@/components/admin/page-header';
import { RowActions } from '@/components/admin/row-actions';
import { SecretDialog } from '@/components/admin/secret-dialog';
import { StatusBadge } from '@/components/admin/status-badge';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { api, type Collection, type CollectionRules, type Paginated } from '@/lib/api';
import { formatNumber, formatRelative } from '@/lib/format';

const RULE_FIELDS: { key: keyof CollectionRules; label: string; placeholder: string }[] = [
  { key: 'sourceIds', label: 'Nguồn', placeholder: 'gst-cms, shop' },
  { key: 'sourceTypes', label: 'Loại nội dung', placeholder: 'article' },
  { key: 'languages', label: 'Ngôn ngữ', placeholder: 'vi, en' },
  { key: 'categories', label: 'Danh mục', placeholder: 'Quy trình canh tác' },
  { key: 'tags', label: 'Thẻ', placeholder: 'lúa, ngô' }
];

function RulesSummary({ rules }: { rules: CollectionRules }) {
  const parts = RULE_FIELDS.filter((f) => rules[f.key]?.length);
  if (!parts.length) return <span className='text-amber-600 dark:text-amber-400'>Toàn bộ dữ liệu</span>;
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
type Saved = Collection & { created: boolean; apiKey?: string };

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

  const save = useMutation({
    mutationFn: ({ slug, ...body }: { slug: string; name: string; rules: CollectionRules; allowAll: boolean }) =>
      api<Saved>(`collections/${encodeURIComponent(slug)}`, { method: 'PUT', body }),
    onSuccess: (r) => {
      setEditing(null);
      if (r.apiKey) setSecret({ key: r.apiKey, slug: r.slug });
      else toast.success(`Đã lưu. Chatbot đang đọc ${formatNumber(r.matchingArticles)} bài.`);
    },
    onError: (e) => toast.error(e.message),
    onSettled: refresh
  });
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
    <Button onClick={() => setEditing({ mode: 'create' })}>
      <Icons.add />
      Thêm chatbot
    </Button>
  );

  return (
    <>
      <PageHeader
        icon={Icons.robot}
        title='Chatbot'
        description='Mỗi chatbot đọc một phần của kho dữ liệu chung, chọn theo nguồn, ngôn ngữ, danh mục hoặc thẻ. Bấm “Chat và nhúng” để gắn Dify và lấy mã nhúng website.'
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
          description: 'Tạo chatbot rồi chọn dữ liệu nó được phép đọc.',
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
          { id: 'rules', header: 'Dữ liệu được đọc', className: 'max-w-80 whitespace-normal', cell: (c) => <RulesSummary rules={c.rules} /> },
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
                    { label: 'Sửa dữ liệu được đọc', icon: Icons.edit, onClick: () => setEditing({ mode: 'edit', item: c }) },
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

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className='sm:max-w-xl'>
          <form
            key={current?.slug ?? 'new'}
            className='grid gap-5'
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const rules: CollectionRules = {};
              for (const { key } of RULE_FIELDS) {
                const v = splitList(String(f.get(key) ?? ''));
                if (v.length) rules[key] = v;
              }
              save.mutate({
                slug: current?.slug ?? String(f.get('slug')).trim(),
                name: String(f.get('name')).trim(),
                rules,
                allowAll: f.get('allowAll') === 'on'
              });
            }}
          >
            <DialogHeader>
              <DialogTitle>{current ? `Sửa “${current.name}”` : 'Thêm chatbot'}</DialogTitle>
              <DialogDescription>
                {current ? 'Khóa hiện tại giữ nguyên.' : 'Sau khi tạo, bạn nhận khóa Knowledge để khai báo trong Dify.'}
              </DialogDescription>
            </DialogHeader>
            <div className='grid gap-4 sm:grid-cols-2'>
              <FormField label='Tên chatbot' htmlFor='name'>
                <Input id='name' name='name' defaultValue={current?.name} placeholder='Tư vấn kỹ thuật canh tác' required />
              </FormField>
              {!current && (
                <FormField label='Mã (slug)' htmlFor='slug' hint='Dùng trong đường dẫn API, không đổi được.'>
                  <Input id='slug' name='slug' placeholder='tu-van-canh-tac' required pattern='[a-z0-9][a-z0-9_\-]{1,99}' className='font-mono' />
                </FormField>
              )}
            </div>
            <Separator />
            <div className='grid gap-1'>
              <span className='text-sm font-medium'>Dữ liệu chatbot được đọc</span>
              <p className='text-muted-foreground text-xs'>
                Nhiều giá trị cách nhau bằng dấu phẩy. Trong một ô là “hoặc”, giữa các ô là “và”. Để trống ô nào là không lọc theo ô đó.
              </p>
            </div>
            <div className='grid gap-4 sm:grid-cols-2'>
              {RULE_FIELDS.map((f) => (
                <FormField key={f.key} label={f.label} htmlFor={f.key}>
                  <Input id={f.key} name={f.key} placeholder={f.placeholder} defaultValue={current?.rules[f.key]?.join(', ')} />
                </FormField>
              ))}
            </div>
            <Label className='flex items-start gap-2 font-normal'>
              <Checkbox name='allowAll' className='mt-0.5' />
              <span>
                Cho phép đọc <b>toàn bộ</b> dữ liệu khi không điền ô nào
              </span>
            </Label>
            <DialogFooter>
              <Button type='button' variant='outline' onClick={() => setEditing(null)}>Hủy</Button>
              <Button type='submit' disabled={save.isPending}>{current ? 'Lưu thay đổi' : 'Tạo chatbot'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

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
