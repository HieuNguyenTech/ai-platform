'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { keepPreviousData } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { useConfirm } from '@/components/admin/confirm';
import { FormField } from '@/components/admin/form-field';
import { RowActions } from '@/components/admin/row-actions';
import { StatusBadge } from '@/components/admin/status-badge';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { LoadingButton } from '@/components/ui/loading-button';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { api, type MemoryDoc, type MemoryFieldDef, type MemorySetting } from '@/lib/api';
import { formatRelative } from '@/lib/format';

const MAX_FIELDS = 15;

function useSettings() {
  return useQuery({
    queryKey: ['memory', 'settings'],
    queryFn: () => api<{ data: MemorySetting[]; extractor: 'llm' | 'dify' }>('memory/settings')
  });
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

/** Bộ nhớ của chatbot: bật/tắt và chọn những thông tin bot cần nhớ về mỗi khách. */
export function MemoryPanel({ slug }: { slug: string }) {
  const qc = useQueryClient();
  const settings = useSettings();
  const bot = settings.data?.data.find((b) => b.slug === slug);
  const [config, setConfig] = useState<MemorySetting | null>(null);
  const toggle = useMutation({
    mutationFn: (enabled: boolean) =>
      api(`memory/settings/${slug}`, { method: 'PUT', body: { enabled } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['memory'] }),
    onError: (e: Error) => toast.error(e.message)
  });

  return (
    <div className='grid gap-4'>
      <div className='bg-card grid gap-4 rounded-xl border p-5'>
        <div className='flex flex-wrap items-center justify-between gap-3'>
          <div className='grid gap-0.5'>
            <span className='font-medium'>Bot nhớ khách quen</span>
            <span className='text-muted-foreground text-sm'>
              Bot ghi nhớ vài thông tin của khách (tên, khu vực…) để lần sau không phải hỏi lại.
            </span>
          </div>
          <div className='flex items-center gap-3'>
            <StatusBadge
              label={bot?.memoryEnabled ? 'Đang bật' : 'Tắt'}
              tone={bot?.memoryEnabled ? 'success' : 'neutral'}
            />
            <Switch
              checked={!!bot?.memoryEnabled}
              disabled={!bot || toggle.isPending}
              onCheckedChange={(v) => toggle.mutate(v)}
              aria-label='Bật bộ nhớ'
            />
          </div>
        </div>
        {settings.isError && (
          <p className='text-destructive text-sm'>{(settings.error as Error).message}</p>
        )}
        {settings.data && !bot && (
          <p className='text-muted-foreground text-sm'>
            Chatbot cần bật chat (tab Kết nối) thì mới dùng được bộ nhớ.
          </p>
        )}
        <div className='flex flex-wrap items-center justify-between gap-3 rounded-md border p-3'>
          <div className='grid'>
            <span className='text-sm font-medium'>Thông tin cần nhớ</span>
            <span className='text-muted-foreground text-xs'>
              {bot ? (bot.fieldCount ? `${bot.fieldCount} mục đã chọn` : 'Chưa chọn mục nào') : '…'}
            </span>
          </div>
          <Button variant='outline' size='sm' disabled={!bot} onClick={() => bot && setConfig(bot)}>
            Chọn thông tin
          </Button>
        </div>
        {bot?.memoryEnabled && bot.fieldCount === 0 && (
          <p className='text-destructive text-sm'>
            Đã bật nhưng chưa chọn thông tin nào nên bot chưa nhớ gì. Bấm “Chọn thông tin”.
          </p>
        )}
        <p className='text-muted-foreground text-xs'>
          Chỉ áp dụng với khách đã đăng nhập hoặc được website nhận diện; khách ẩn danh không được
          nhớ. Tắt thì bot ngừng nhớ thêm.
        </p>
        <ConfigDialog target={config} onClose={() => setConfig(null)} />
      </div>
      <RememberedUsers slug={slug} />
    </div>
  );
}

const PAGE_SIZE = 10;

/** Những khách bot đang nhớ: giá trị theo từng mục, khôi phục bản trước hoặc xóa theo yêu cầu của khách. */
function RememberedUsers({ slug }: { slug: string }) {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const fields = useQuery({
    queryKey: ['memory', 'fields', slug],
    queryFn: () => api<{ data: MemoryFieldDef[] }>(`memory/fields/${slug}`)
  });
  const docs = useQuery({
    queryKey: ['memory', 'docs', slug, search, page],
    queryFn: () =>
      api<{ data: MemoryDoc[]; meta: { total: number; totalPages: number } }>(
        `memory/docs?slug=${encodeURIComponent(slug)}&limit=${PAGE_SIZE}&page=${page}${search ? `&search=${encodeURIComponent(search)}` : ''}`
      ),
    placeholderData: keepPreviousData
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['memory'] });
  const restore = useMutation({
    mutationFn: (userRef: string) =>
      api('memory/docs/restore', { method: 'POST', body: { slug, userRef } }),
    onSuccess: () => {
      toast.success('Đã khôi phục bản trước');
      refresh();
    },
    onError: (e: Error) => toast.error(e.message)
  });
  const forget = useMutation({
    mutationFn: (userRef: string) =>
      api(`memory/docs?slug=${encodeURIComponent(slug)}&user=${encodeURIComponent(userRef)}`, {
        method: 'DELETE'
      }),
    onSuccess: () => {
      toast.success('Đã xóa ghi nhớ của khách này');
      refresh();
    },
    onError: (e: Error) => toast.error(e.message)
  });

  const labelOf = new Map((fields.data?.data ?? []).map((f) => [f.key, f.label]));
  const order = (fields.data?.data ?? []).map((f) => f.key);
  const rows = docs.data?.data ?? [];
  const total = docs.data?.meta.total ?? 0;
  const totalPages = docs.data?.meta.totalPages ?? 1;

  return (
    <div className='bg-card grid gap-4 rounded-xl border p-5'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <div className='grid gap-0.5'>
          <span className='font-medium'>Khách đã được nhớ</span>
          <span className='text-muted-foreground text-sm'>
            {docs.data ? `${total.toLocaleString('vi-VN')} khách` : 'Đang tải'}
          </span>
        </div>
        <div className='relative w-full sm:w-64'>
          <Icons.search className='text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2' />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder='Tìm theo mã khách hoặc nội dung'
            aria-label='Tìm khách'
            className='pl-8'
          />
        </div>
      </div>
      {docs.isError && <p className='text-destructive text-sm'>{(docs.error as Error).message}</p>}
      {docs.data && rows.length === 0 && (
        <p className='text-muted-foreground rounded-md border border-dashed p-4 text-sm'>
          {search
            ? 'Không có khách nào khớp'
            : 'Chưa có khách nào được nhớ. Bot ghi nhớ sau lượt chat thứ 2 của khách đã được nhận diện, rồi cập nhật mỗi 4 lượt.'}
        </p>
      )}
      {rows.length > 0 && (
        <ul className='divide-y rounded-md border'>
          {rows.map((d) => {
            const keys = [
              ...order.filter((k) => d.data[k]),
              ...Object.keys(d.data).filter((k) => !order.includes(k))
            ];
            return (
              <li key={d.userRef} className='flex items-start justify-between gap-3 p-3'>
                <div className='grid min-w-0 gap-1.5'>
                  <div className='text-muted-foreground flex flex-wrap items-center gap-x-2 text-xs'>
                    <span className='font-mono'>{d.userRef}</span>
                    <span>·</span>
                    <span>{formatRelative(d.updatedAt)}</span>
                  </div>
                  {keys.length === 0 ? (
                    <span className='text-muted-foreground text-sm'>Chưa có thông tin</span>
                  ) : (
                    <dl className='grid gap-x-4 gap-y-0.5 text-sm sm:grid-cols-[auto_1fr]'>
                      {keys.map((k) => (
                        <div key={k} className='contents'>
                          <dt className='text-muted-foreground'>{labelOf.get(k) ?? k}</dt>
                          <dd className='break-words'>{d.data[k]}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </div>
                <RowActions
                  actions={[
                    ...(d.hasPrev
                      ? [
                          {
                            label: 'Khôi phục bản trước',
                            icon: Icons.refresh,
                            onClick: () => restore.mutate(d.userRef)
                          }
                        ]
                      : []),
                    ...(d.hasPrev ? (['separator'] as const) : []),
                    {
                      label: 'Xóa ghi nhớ',
                      icon: Icons.trash,
                      destructive: true,
                      onClick: async () => {
                        if (
                          await confirm({
                            title: 'Xóa ghi nhớ của khách này?',
                            description:
                              'Bot sẽ quên mọi thông tin đã nhớ về khách này. Không hoàn tác được.',
                            confirmLabel: 'Xóa',
                            destructive: true
                          })
                        )
                          forget.mutate(d.userRef);
                      }
                    }
                  ]}
                />
              </li>
            );
          })}
        </ul>
      )}
      {totalPages > 1 && (
        <div className='flex items-center justify-between text-sm'>
          <span className='text-muted-foreground tabular-nums'>
            Trang {page}/{totalPages}
          </span>
          <div className='flex gap-2'>
            <Button
              variant='outline'
              size='sm'
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
            >
              Trước
            </Button>
            <Button
              variant='outline'
              size='sm'
              disabled={page >= totalPages}
              onClick={() => setPage(page + 1)}
            >
              Sau
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function ConfigDialog({ target, onClose }: { target: MemorySetting | null; onClose: () => void }) {
  if (!target) return null;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className='max-h-[92vh] overflow-y-auto sm:max-w-2xl'>
        <ConfigForm key={target.slug} bot={target} onClose={onClose} />
      </DialogContent>
    </Dialog>
  );
}

/** Gán mã máy đọc cho mục mới (giữ nguyên mã của mục cũ để không mất dữ liệu khi đổi tên). */
function withKeys(fields: MemoryFieldDef[]): MemoryFieldDef[] {
  const used = new Set(fields.map((f) => f.key).filter(Boolean));
  return fields.map((f) => {
    if (f.key) return f;
    const base = slugify(f.label) || 'muc';
    let key = base;
    for (let n = 2; used.has(key); n++) key = `${base}_${n}`;
    used.add(key);
    return { ...f, key, label: f.label.trim() };
  });
}

function ConfigForm({ bot, onClose }: { bot: MemorySetting; onClose: () => void }) {
  const qc = useQueryClient();
  const loaded = useQuery({
    queryKey: ['memory', 'fields', bot.slug],
    queryFn: () => api<{ data: MemoryFieldDef[] }>(`memory/fields/${bot.slug}`)
  });
  const [fields, setFields] = useState<MemoryFieldDef[] | null>(null);
  const [rules, setRules] = useState(bot.rules);
  const [openDesc, setOpenDesc] = useState<Set<number>>(new Set());
  const current = fields ?? loaded.data?.data ?? [];
  const patch = (i: number, p: Partial<MemoryFieldDef>) =>
    setFields(current.map((f, j) => (j === i ? { ...f, ...p } : f)));

  const save = useMutation({
    mutationFn: async () => {
      await api(`memory/fields/${bot.slug}`, {
        method: 'PUT',
        body: { fields: withKeys(current) }
      });
      await api(`memory/settings/${bot.slug}`, { method: 'PUT', body: { rules } });
    },
    onSuccess: () => {
      toast.success('Đã lưu.');
      qc.invalidateQueries({ queryKey: ['memory'] });
      onClose();
    },
    onError: (e: Error) => toast.error(e.message)
  });
  const labels = current.map((f) => f.label.trim().toLowerCase());
  const valid = labels.every(Boolean) && new Set(labels).size === labels.length;

  return (
    <>
      <DialogHeader>
        <DialogTitle>Thông tin cần nhớ · {bot.name}</DialogTitle>
        <DialogDescription>
          Bot chỉ ghi nhớ đúng các mục dưới đây, ngoài ra không ghi gì. Bạn không cần nhập giá trị:
          bot tự điền từ lời khách.
        </DialogDescription>
      </DialogHeader>
      <div className='grid gap-4'>
        <div className='grid gap-2'>
          {loaded.isLoading && <p className='text-muted-foreground text-xs'>Đang tải…</p>}
          {!loaded.isLoading && current.length === 0 && (
            <p className='text-muted-foreground text-sm'>
              Chưa có mục nào. Ví dụ: Tên gọi, Khu vực, Loại cây trồng.
            </p>
          )}
          {current.map((f, i) => (
            <div key={f.key || `new-${i}`} className='grid gap-1.5'>
              <div className='flex items-center gap-2'>
                <Input
                  value={f.label}
                  onChange={(e) => patch(i, { label: e.target.value })}
                  placeholder='Tên mục, vd Khu vực'
                  maxLength={60}
                  aria-label='Tên mục'
                  autoFocus={!f.label}
                />
                {!f.description && !openDesc.has(i) && (
                  <Button
                    type='button'
                    variant='ghost'
                    size='sm'
                    onClick={() => setOpenDesc(new Set(openDesc).add(i))}
                  >
                    Mô tả
                  </Button>
                )}
                <Button
                  type='button'
                  variant='ghost'
                  size='icon-sm'
                  aria-label='Xóa mục'
                  onClick={() => {
                    setFields(current.filter((_, j) => j !== i));
                    setOpenDesc(new Set());
                  }}
                >
                  <Icons.trash />
                </Button>
              </div>
              {(f.description || openDesc.has(i)) && (
                <Input
                  value={f.description}
                  onChange={(e) => patch(i, { description: e.target.value })}
                  placeholder='Ghi gì vào mục này? vd tỉnh/thành khách đang sống'
                  maxLength={200}
                  aria-label='Mô tả'
                />
              )}
            </div>
          ))}
          <Button
            type='button'
            variant='outline'
            size='sm'
            className='w-fit'
            disabled={current.length >= MAX_FIELDS}
            onClick={() => setFields([...current, { key: '', label: '', description: '' }])}
          >
            <Icons.add /> Thêm mục
          </Button>
          {current.length >= MAX_FIELDS && (
            <p className='text-muted-foreground text-xs'>Tối đa {MAX_FIELDS} mục.</p>
          )}
          {labels.length !== new Set(labels).size && (
            <p className='text-destructive text-xs'>Có hai mục trùng tên.</p>
          )}
        </div>
        <details className='text-sm'>
          <summary className='text-muted-foreground cursor-pointer'>
            Nâng cao: những điều không được ghi nhớ
          </summary>
          <div className='mt-2'>
            <FormField
              label='Quy tắc'
              htmlFor='mm-rules'
              optional
              hint='Mật khẩu, OTP, số thẻ, số giấy tờ luôn bị chặn. Thêm vd: không ghi thông tin sức khỏe.'
            >
              <Textarea
                id='mm-rules'
                rows={3}
                value={rules}
                onChange={(e) => setRules(e.target.value)}
                maxLength={500}
              />
            </FormField>
          </div>
        </details>
      </div>
      <DialogFooter>
        <LoadingButton loading={save.isPending} disabled={!valid} onClick={() => save.mutate()}>
          Lưu
        </LoadingButton>
      </DialogFooter>
    </>
  );
}
