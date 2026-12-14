'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { DataTable } from '@/components/data-table/data-table';
import { FilterSelect } from '@/components/data-table/filter-select';
import { useConfirm } from '@/components/admin/confirm';
import { FormField } from '@/components/admin/form-field';
import { PageHeader } from '@/components/admin/page-header';
import { StatusBadge } from '@/components/admin/status-badge';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { LoadingButton } from '@/components/ui/loading-button';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useListParams } from '@/hooks/use-list-params';
import { api, type MemoryDoc, type MemoryFieldDef, type MemorySetting, type Paginated } from '@/lib/api';
import { formatNumber, formatRelative } from '@/lib/format';

const MAX_FIELDS = 15;

function useSettings() {
  return useQuery({ queryKey: ['memory', 'settings'], queryFn: () => api<{ data: MemorySetting[]; extractor: 'llm' | 'dify' }>('memory/settings') });
}

/** "Khu vực" -> "khu_vuc": gợi ý tên máy đọc từ tên hiển thị. */
function slugify(label: string) {
  return label
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/^[0-9]+/, '')
    .slice(0, 40);
}

/** Bộ nhớ dài hạn: mỗi chatbot khai báo các danh mục cần nhớ; bot chỉ điền vào các danh mục đó cho từng người dùng. */
export default function MemoryPage() {
  const [tab, setTab] = useState<'bots' | 'users'>('bots');
  const [config, setConfig] = useState<MemorySetting | null>(null);
  const [editing, setEditing] = useState<MemoryDoc | 'new' | null>(null);

  return (
    <>
      <PageHeader
        icon={Icons.brain}
        title='Bộ nhớ bot'
        description='Bạn khai báo các danh mục cần nhớ (tên, khu vực, cây trồng…). Bot chỉ điền vào đúng các danh mục đó cho từng người dùng và dùng lại ở cuộc trò chuyện sau. Chỉ áp dụng với người dùng được định danh; khách ẩn danh không có bộ nhớ.'
        actions={
          <Button onClick={() => setEditing('new')}>
            <Icons.add /> Thêm người dùng
          </Button>
        }
      />
      <Tabs value={tab} onValueChange={(v) => setTab(v as 'bots' | 'users')} className='gap-4'>
        <TabsList>
          <TabsTrigger value='bots'>Chatbot</TabsTrigger>
          <TabsTrigger value='users'>Người dùng</TabsTrigger>
        </TabsList>
        <TabsContent value='bots'>
          <BotsPanel onConfig={setConfig} />
        </TabsContent>
        <TabsContent value='users'>
          <DocsTable onEdit={setEditing} />
        </TabsContent>
      </Tabs>
      <ConfigDialog target={config} onClose={() => setConfig(null)} />
      <DocDialog target={editing} onClose={() => setEditing(null)} />
    </>
  );
}

function BotsPanel({ onConfig }: { onConfig: (b: MemorySetting) => void }) {
  const qc = useQueryClient();
  const settings = useSettings();
  const toggle = useMutation({
    mutationFn: (v: { slug: string; enabled: boolean }) => api(`memory/settings/${v.slug}`, { method: 'PUT', body: { enabled: v.enabled } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['memory'] }),
    onError: (e: Error) => toast.error(e.message)
  });
  const rows = settings.data?.data ?? [];

  return (
    <div className='grid gap-4'>
      {settings.data?.extractor === 'dify' && (
        <p className='bg-muted text-muted-foreground rounded-md p-3 text-sm'>
          Chưa cấu hình <code>MEMORY_LLM_*</code>: việc điền hồ sơ đang dùng chính app Dify của từng chatbot (tốn token của bot). Nên đặt một model rẻ riêng trong file .env.
        </p>
      )}
      {settings.isError && <p className='text-destructive text-sm'>{(settings.error as Error).message}</p>}
      {!settings.isLoading && rows.length === 0 && <p className='text-muted-foreground text-sm'>Chưa có chatbot nào bật chat.</p>}
      <div className='grid gap-2'>
        {rows.map((b) => (
          <div key={b.slug} className='flex flex-wrap items-center justify-between gap-3 rounded-md border p-3'>
            <div className='grid'>
              <span className='font-medium'>{b.name}</span>
              <span className='text-muted-foreground text-xs'>
                {b.fieldCount ? `${b.fieldCount} danh mục` : 'Chưa có danh mục'} · {formatNumber(b.users)} người dùng
              </span>
              {b.memoryEnabled && b.fieldCount === 0 && <span className='text-destructive text-xs'>Đã bật nhưng chưa có danh mục nên bot chưa ghi nhớ gì.</span>}
            </div>
            <div className='flex items-center gap-3'>
              <Button variant='outline' size='sm' onClick={() => onConfig(b)}>
                Cấu hình
              </Button>
              <StatusBadge label={b.memoryEnabled ? 'Đang bật' : 'Tắt'} tone={b.memoryEnabled ? 'success' : 'neutral'} />
              <Switch checked={b.memoryEnabled} disabled={toggle.isPending} onCheckedChange={(v) => toggle.mutate({ slug: b.slug, enabled: v })} aria-label={`Bật bộ nhớ cho ${b.name}`} />
            </div>
          </div>
        ))}
      </div>
      <p className='text-muted-foreground text-xs'>
        Hồ sơ được đưa vào prompt hệ thống của bot (và gửi kèm biến <code>memory</code> sang Dify). Tắt bộ nhớ thì bot ngừng dùng và ngừng ghi thêm; dữ liệu cũ vẫn còn cho đến khi bạn xóa ở tab “Người dùng”.
      </p>
    </div>
  );
}

function ConfigDialog({ target, onClose }: { target: MemorySetting | null; onClose: () => void }) {
  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className='max-h-[92vh] overflow-y-auto sm:max-w-2xl'>{target && <ConfigForm key={target.slug} bot={target} onClose={onClose} />}</DialogContent>
    </Dialog>
  );
}

function ConfigForm({ bot, onClose }: { bot: MemorySetting; onClose: () => void }) {
  const qc = useQueryClient();
  const loaded = useQuery({ queryKey: ['memory', 'fields', bot.slug], queryFn: () => api<{ data: MemoryFieldDef[] }>(`memory/fields/${bot.slug}`) });
  const [fields, setFields] = useState<MemoryFieldDef[] | null>(null);
  const [rules, setRules] = useState(bot.rules);
  const current = fields ?? loaded.data?.data ?? [];
  const patch = (i: number, p: Partial<MemoryFieldDef>) => setFields(current.map((f, j) => (j === i ? { ...f, ...p } : f)));

  const save = useMutation({
    mutationFn: async () => {
      await api(`memory/fields/${bot.slug}`, { method: 'PUT', body: { fields: current } });
      await api(`memory/settings/${bot.slug}`, { method: 'PUT', body: { rules } });
    },
    onSuccess: () => {
      toast.success('Đã lưu cấu hình bộ nhớ.');
      qc.invalidateQueries({ queryKey: ['memory'] });
      onClose();
    },
    onError: (e: Error) => toast.error(e.message)
  });
  const valid = current.every((f) => /^[a-z][a-z0-9_]{0,39}$/.test(f.key) && f.label.trim()) && new Set(current.map((f) => f.key)).size === current.length;

  return (
    <>
      <DialogHeader>
        <DialogTitle>Danh mục ghi nhớ · {bot.name}</DialogTitle>
        <DialogDescription>
          Bot chỉ điền vào các mục này, ngoài ra không ghi gì. Mô tả viết cho model đọc: nói rõ nên ghi gì vào mục. Bỏ một mục thì giá trị của mục đó cũng bị xóa khỏi hồ sơ mọi người.
        </DialogDescription>
      </DialogHeader>
      <div className='grid gap-4'>
        <div className='grid gap-2'>
          <div className='flex items-center justify-between'>
            <span className='text-sm font-medium'>Danh mục ({current.length}/{MAX_FIELDS})</span>
            <Button type='button' variant='outline' size='sm' disabled={current.length >= MAX_FIELDS} onClick={() => setFields([...current, { key: '', label: '', description: '' }])}>
              <Icons.add /> Thêm mục
            </Button>
          </div>
          {loaded.isLoading && <p className='text-muted-foreground text-xs'>Đang tải…</p>}
          {!loaded.isLoading && current.length === 0 && <p className='text-muted-foreground text-xs'>Chưa có mục nào. Ví dụ: Tên gọi · Khu vực · Loại cây trồng · Sản phẩm đang dùng.</p>}
          {current.map((f, i) => (
            <div key={i} className='grid gap-2 rounded-md border p-2 sm:grid-cols-[1fr_1fr_auto]'>
              <Input
                value={f.label}
                onChange={(e) => patch(i, { label: e.target.value, ...(f.key === '' || f.key === slugify(f.label) ? { key: slugify(e.target.value) } : {}) })}
                placeholder='Tên hiển thị (vd Khu vực)'
                maxLength={60}
                aria-label='Tên hiển thị'
              />
              <Input value={f.key} onChange={(e) => patch(i, { key: e.target.value })} placeholder='khu_vuc' className='font-mono' maxLength={40} aria-label='Tên máy đọc' />
              <Button type='button' variant='ghost' size='icon-sm' aria-label='Xóa mục' onClick={() => setFields(current.filter((_, j) => j !== i))}>
                <Icons.trash />
              </Button>
              <Input className='sm:col-span-3' value={f.description} onChange={(e) => patch(i, { description: e.target.value })} placeholder='Gợi ý cho model: ghi gì vào mục này (vd tỉnh/thành người dùng nói đang sống hoặc canh tác)' maxLength={200} aria-label='Mô tả' />
            </div>
          ))}
        </div>
        <FormField label='Quy tắc không ghi nhớ' htmlFor='mm-rules' optional hint='Ngoài mật khẩu, OTP, số thẻ, số giấy tờ (luôn bị chặn). Vd: không ghi thông tin sức khỏe, không ghi tên con cái.'>
          <Textarea id='mm-rules' rows={3} value={rules} onChange={(e) => setRules(e.target.value)} maxLength={500} />
        </FormField>
      </div>
      <DialogFooter>
        <LoadingButton loading={save.isPending} disabled={!valid} onClick={() => save.mutate()}>
          Lưu
        </LoadingButton>
      </DialogFooter>
    </>
  );
}

function DocsTable({ onEdit }: { onEdit: (d: MemoryDoc) => void }) {
  const list = useListParams({ filterKeys: ['slug'], prefix: 'm_' });
  const settings = useSettings();
  const rows = useQuery({
    queryKey: ['memory', 'docs', list.query],
    queryFn: () => api<Paginated<MemoryDoc>>(`memory/docs?${list.query}`),
    placeholderData: (prev) => prev
  });

  return (
    <DataTable
      list={list}
      data={rows.data?.data}
      meta={rows.data?.meta}
      loading={rows.isLoading}
      error={rows.error}
      rowKey={(r) => `${r.slug}|${r.userRef}`}
      onRowClick={onEdit}
      searchPlaceholder='Tìm mã người dùng hoặc nội dung…'
      filters={
        <FilterSelect
          label='Mọi chatbot'
          items={(settings.data?.data ?? []).map((c) => ({ value: c.slug, label: c.name }))}
          value={list.filters.slug}
          onChange={(v) => list.set({ slug: v })}
        />
      }
      empty={{ icon: Icons.brain, title: 'Chưa có hồ sơ nào', description: 'Khai báo danh mục và bật bộ nhớ ở tab “Chatbot”. Hồ sơ xuất hiện sau vài lượt trò chuyện của người dùng đã định danh.' }}
      columns={[
        { id: 'user', header: 'Người dùng', hideable: false, sortKey: 'user', cell: (r) => <span className='font-mono text-xs'>{r.userRef}</span> },
        { id: 'bot', header: 'Chatbot', cell: (r) => r.slug },
        {
          id: 'data',
          header: 'Hồ sơ',
          className: 'max-w-lg',
          cell: (r) => {
            const text = Object.values(r.data).join(' · ');
            return (
              <span className='block truncate' title={text}>
                {text || '—'}
              </span>
            );
          }
        },
        { id: 'at', header: 'Cập nhật', align: 'right', sortKey: 'updated', cell: (r) => <span className='text-muted-foreground'>{formatRelative(r.updatedAt)}</span> }
      ]}
    />
  );
}

function DocDialog({ target, onClose }: { target: MemoryDoc | 'new' | null; onClose: () => void }) {
  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className='max-h-[92vh] overflow-y-auto sm:max-w-lg'>
        {target && <DocForm key={target === 'new' ? 'new' : `${target.slug}|${target.userRef}`} target={target} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function DocForm({ target, onClose }: { target: MemoryDoc | 'new'; onClose: () => void }) {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const existing = target === 'new' ? null : target;
  const settings = useSettings();
  const [slug, setSlug] = useState(existing?.slug ?? '');
  const [userRef, setUserRef] = useState(existing?.userRef ?? '');
  const [values, setValues] = useState<Record<string, string>>(existing?.data ?? {});
  const fields = useQuery({ queryKey: ['memory', 'fields', slug], queryFn: () => api<{ data: MemoryFieldDef[] }>(`memory/fields/${slug}`), enabled: !!slug });

  const done = (msg: string) => {
    toast.success(msg);
    qc.invalidateQueries({ queryKey: ['memory'] });
    onClose();
  };
  const save = useMutation({
    mutationFn: () => api('memory/docs', { method: 'PUT', body: { slug, userRef: userRef.trim(), data: values } }),
    onSuccess: () => done('Đã lưu hồ sơ.'),
    onError: (e: Error) => toast.error(e.message)
  });
  const restore = useMutation({
    mutationFn: () => api('memory/docs/restore', { method: 'POST', body: { slug, userRef } }),
    onSuccess: () => done('Đã khôi phục bản trước.'),
    onError: (e: Error) => toast.error(e.message)
  });
  const forget = useMutation({
    mutationFn: () => api<{ deleted: number }>(`memory/docs?slug=${encodeURIComponent(slug)}&user=${encodeURIComponent(userRef)}`, { method: 'DELETE' }),
    onSuccess: () => done('Đã xóa hồ sơ của người dùng này.'),
    onError: (e: Error) => toast.error(e.message)
  });
  const defs = fields.data?.data ?? [];

  return (
    <>
      <DialogHeader>
        <DialogTitle>{existing ? 'Hồ sơ người dùng' : 'Thêm người dùng'}</DialogTitle>
        <DialogDescription>Mỗi mục một giá trị ngắn (dưới 150 ký tự). Không lưu mật khẩu, OTP, số thẻ hay dãy số dài: hệ thống sẽ từ chối.</DialogDescription>
      </DialogHeader>
      <div className='grid gap-4'>
        {existing ? (
          <p className='text-muted-foreground text-sm'>
            <span className='font-mono'>{existing.userRef}</span> · chatbot {existing.slug}
          </p>
        ) : (
          <>
            <FormField label='Chatbot' htmlFor='md-slug'>
              <NativeSelect id='md-slug' value={slug} onChange={(e) => setSlug(e.target.value)}>
                <NativeSelectOption value=''>Chọn chatbot…</NativeSelectOption>
                {(settings.data?.data ?? []).map((c) => (
                  <NativeSelectOption key={c.slug} value={c.slug}>
                    {c.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </FormField>
            <FormField label='Mã người dùng' htmlFor='md-user' hint='Đúng giá trị `user` mà ứng dụng của bạn gửi lên khi chat.'>
              <Input id='md-user' value={userRef} onChange={(e) => setUserRef(e.target.value)} maxLength={200} className='font-mono' />
            </FormField>
          </>
        )}
        {slug && !fields.isLoading && defs.length === 0 && <p className='text-destructive text-sm'>Chatbot này chưa khai báo danh mục nào.</p>}
        {defs.map((f) => (
          <FormField key={f.key} label={f.label} htmlFor={`md-${f.key}`} optional hint={f.description || undefined}>
            <Input id={`md-${f.key}`} value={values[f.key] ?? ''} maxLength={150} onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))} />
          </FormField>
        ))}
      </div>
      <DialogFooter className='gap-2 sm:justify-between'>
        {existing ? (
          <div className='flex gap-1'>
            <Button
              variant='ghost'
              className='text-destructive'
              disabled={forget.isPending}
              onClick={async () => {
                if (await confirm({ title: 'Quên người dùng này?', description: `Xóa toàn bộ hồ sơ của ${existing.userRef} ở chatbot ${existing.slug}.`, confirmLabel: 'Xóa', destructive: true })) forget.mutate();
              }}
            >
              <Icons.trash /> Quên người dùng
            </Button>
            {existing.hasPrev && (
              <Button variant='ghost' disabled={restore.isPending} onClick={() => restore.mutate()}>
                Khôi phục bản trước
              </Button>
            )}
          </div>
        ) : (
          <span />
        )}
        <LoadingButton loading={save.isPending} disabled={!slug || !userRef.trim() || defs.length === 0} onClick={() => save.mutate()}>
          Lưu
        </LoadingButton>
      </DialogFooter>
    </>
  );
}
