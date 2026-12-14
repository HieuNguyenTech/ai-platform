'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { FormField } from '@/components/admin/form-field';
import { StatusBadge } from '@/components/admin/status-badge';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { LoadingButton } from '@/components/ui/loading-button';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { api, type MemoryFieldDef, type MemorySetting } from '@/lib/api';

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


/** Bộ nhớ của chatbot: bật/tắt và chọn những thông tin bot cần nhớ về mỗi khách. */
export function MemoryPanel({ slug }: { slug: string }) {
  const qc = useQueryClient();
  const settings = useSettings();
  const bot = settings.data?.data.find((b) => b.slug === slug);
  const [config, setConfig] = useState<MemorySetting | null>(null);
  const toggle = useMutation({
    mutationFn: (enabled: boolean) => api(`memory/settings/${slug}`, { method: 'PUT', body: { enabled } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['memory'] }),
    onError: (e: Error) => toast.error(e.message)
  });

  return (
    <div className='bg-card grid gap-4 rounded-xl border p-5'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <div className='grid gap-0.5'>
          <span className='font-medium'>Bot nhớ khách quen</span>
          <span className='text-muted-foreground text-sm'>Bot ghi nhớ vài thông tin của khách (tên, khu vực…) để lần sau không phải hỏi lại.</span>
        </div>
        <div className='flex items-center gap-3'>
          <StatusBadge label={bot?.memoryEnabled ? 'Đang bật' : 'Tắt'} tone={bot?.memoryEnabled ? 'success' : 'neutral'} />
          <Switch checked={!!bot?.memoryEnabled} disabled={!bot || toggle.isPending} onCheckedChange={(v) => toggle.mutate(v)} aria-label='Bật bộ nhớ' />
        </div>
      </div>
      {settings.isError && <p className='text-destructive text-sm'>{(settings.error as Error).message}</p>}
      {settings.data && !bot && <p className='text-muted-foreground text-sm'>Chatbot cần bật chat (tab Kết nối) thì mới dùng được bộ nhớ.</p>}
      <div className='flex flex-wrap items-center justify-between gap-3 rounded-md border p-3'>
        <div className='grid'>
          <span className='text-sm font-medium'>Thông tin cần nhớ</span>
          <span className='text-muted-foreground text-xs'>{bot ? (bot.fieldCount ? `${bot.fieldCount} mục đã chọn` : 'Chưa chọn mục nào') : '…'}</span>
        </div>
        <Button variant='outline' size='sm' disabled={!bot} onClick={() => bot && setConfig(bot)}>
          Chọn thông tin
        </Button>
      </div>
      {bot?.memoryEnabled && bot.fieldCount === 0 && <p className='text-destructive text-sm'>Đã bật nhưng chưa chọn thông tin nào nên bot chưa nhớ gì. Bấm “Chọn thông tin”.</p>}
      <p className='text-muted-foreground text-xs'>Chỉ áp dụng với khách đã đăng nhập hoặc được website nhận diện; khách ẩn danh không được nhớ. Tắt thì bot ngừng nhớ thêm.</p>
      <ConfigDialog target={config} onClose={() => setConfig(null)} />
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
  const loaded = useQuery({ queryKey: ['memory', 'fields', bot.slug], queryFn: () => api<{ data: MemoryFieldDef[] }>(`memory/fields/${bot.slug}`) });
  const [fields, setFields] = useState<MemoryFieldDef[] | null>(null);
  const [rules, setRules] = useState(bot.rules);
  const [openDesc, setOpenDesc] = useState<Set<number>>(new Set());
  const current = fields ?? loaded.data?.data ?? [];
  const patch = (i: number, p: Partial<MemoryFieldDef>) => setFields(current.map((f, j) => (j === i ? { ...f, ...p } : f)));

  const save = useMutation({
    mutationFn: async () => {
      await api(`memory/fields/${bot.slug}`, { method: 'PUT', body: { fields: withKeys(current) } });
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
        <DialogDescription>Bot chỉ ghi nhớ đúng các mục dưới đây, ngoài ra không ghi gì. Bạn không cần nhập giá trị: bot tự điền từ lời khách.</DialogDescription>
      </DialogHeader>
      <div className='grid gap-4'>
        <div className='grid gap-2'>
          {loaded.isLoading && <p className='text-muted-foreground text-xs'>Đang tải…</p>}
          {!loaded.isLoading && current.length === 0 && <p className='text-muted-foreground text-sm'>Chưa có mục nào. Ví dụ: Tên gọi, Khu vực, Loại cây trồng.</p>}
          {current.map((f, i) => (
            <div key={f.key || `new-${i}`} className='grid gap-1.5'>
              <div className='flex items-center gap-2'>
                <Input value={f.label} onChange={(e) => patch(i, { label: e.target.value })} placeholder='Tên mục, vd Khu vực' maxLength={60} aria-label='Tên mục' autoFocus={!f.label} />
                {!f.description && !openDesc.has(i) && (
                  <Button type='button' variant='ghost' size='sm' onClick={() => setOpenDesc(new Set(openDesc).add(i))}>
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
                <Input value={f.description} onChange={(e) => patch(i, { description: e.target.value })} placeholder='Ghi gì vào mục này? vd tỉnh/thành khách đang sống' maxLength={200} aria-label='Mô tả' />
              )}
            </div>
          ))}
          <Button type='button' variant='outline' size='sm' className='w-fit' disabled={current.length >= MAX_FIELDS} onClick={() => setFields([...current, { key: '', label: '', description: '' }])}>
            <Icons.add /> Thêm mục
          </Button>
          {current.length >= MAX_FIELDS && <p className='text-muted-foreground text-xs'>Tối đa {MAX_FIELDS} mục.</p>}
          {labels.length !== new Set(labels).size && <p className='text-destructive text-xs'>Có hai mục trùng tên.</p>}
        </div>
        <details className='text-sm'>
          <summary className='text-muted-foreground cursor-pointer'>Nâng cao: những điều không được ghi nhớ</summary>
          <div className='mt-2'>
            <FormField label='Quy tắc' htmlFor='mm-rules' optional hint='Mật khẩu, OTP, số thẻ, số giấy tờ luôn bị chặn. Thêm vd: không ghi thông tin sức khỏe.'>
              <Textarea id='mm-rules' rows={3} value={rules} onChange={(e) => setRules(e.target.value)} maxLength={500} />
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
