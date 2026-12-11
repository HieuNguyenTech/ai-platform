'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Icons } from '@/components/icons';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { api, type Collection, type CollectionRules, type Paginated, type Source } from '@/lib/api';
import { formatNumber } from '@/lib/format';
import { SLUG_PATTERN, slugify } from '@/lib/slug';
import { cn } from '@/lib/utils';
import { FormField } from './form-field';

type Saved = Collection & { created: boolean; apiKey?: string };
type Body = { name: string; rules: CollectionRules; allowAll: boolean };

/** Thẻ chọn một trong hai chế độ đọc dữ liệu. */
function ModeCard({
  active,
  onClick,
  icon: Icon,
  title,
  description
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
}) {
  return (
    <button
      type='button'
      role='radio'
      aria-checked={active}
      onClick={onClick}
      className={cn(
        'focus-visible:ring-ring/50 flex items-start gap-3 rounded-xl border p-3 text-left transition-all outline-none focus-visible:ring-3',
        active ? 'border-primary bg-primary/5 ring-primary/20 ring-1' : 'hover:bg-muted/50'
      )}
    >
      <span
        className={cn(
          'grid size-8 shrink-0 place-items-center rounded-lg [&>svg]:size-4',
          active ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'
        )}
      >
        <Icon />
      </span>
      <span className='grid gap-0.5'>
        <span className='text-sm font-medium'>{title}</span>
        <span className='text-muted-foreground text-xs'>{description}</span>
      </span>
    </button>
  );
}

function hasLegacyFilters(rules: CollectionRules) {
  return (['sourceTypes', 'languages', 'categories', 'tags'] as const).some((k) => rules[k]?.length);
}

function CollectionForm({
  current,
  onClose,
  onSaved
}: {
  current: Collection | null;
  onClose: () => void;
  onSaved: (r: Saved) => void;
}) {
  const [name, setName] = useState(current?.name ?? '');
  const [slug, setSlug] = useState(current?.slug ?? '');
  const [slugTouched, setSlugTouched] = useState(false);
  const [allSources, setAllSources] = useState(!!current && !Object.values(current.rules).some((v) => v?.length));
  const [picked, setPicked] = useState<string[]>(current?.rules.sourceIds ?? []);
  const [query, setQuery] = useState('');

  const sources = useQuery({
    queryKey: ['sources', 'all'],
    queryFn: () => api<Paginated<Source>>('sources?limit=100'),
    select: (r) => r.data
  });
  const save = useMutation({
    mutationFn: (body: Body) => api<Saved>(`collections/${encodeURIComponent(slug)}`, { method: 'PUT', body }),
    onSuccess: onSaved,
    onError: (e) => toast.error(e.message)
  });

  const all = sources.data ?? [];
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? all.filter((s) => s.name.toLowerCase().includes(q) || s.sourceId.includes(q)) : all;
  }, [all, query]);
  const pickedArticles = all.filter((s) => picked.includes(s.sourceId)).reduce((n, s) => n + (s.articleCount ?? 0), 0);
  const totalArticles = all.reduce((n, s) => n + (s.articleCount ?? 0), 0);
  // Nguồn đã chọn trước đây nhưng nay không còn trong danh sách (đã xóa).
  const missing = picked.filter((id) => sources.data && !all.some((s) => s.sourceId === id));

  const toggle = (id: string, on: boolean) => setPicked((p) => (on ? [...new Set([...p, id])] : p.filter((x) => x !== id)));
  const allShownPicked = shown.length > 0 && shown.every((s) => picked.includes(s.sourceId));
  const canSave = name.trim() && slug && (allSources || picked.length > 0);

  return (
    <form
      className='flex min-h-0 flex-1 flex-col'
      onSubmit={(e) => {
        e.preventDefault();
        if (!canSave) return;
        save.mutate({
          name: name.trim(),
          rules: allSources ? {} : { sourceIds: picked },
          allowAll: allSources
        });
      }}
    >
      <div className='grid min-h-0 flex-1 gap-6 overflow-y-auto px-6 py-5'>
        <section className='grid gap-4 sm:grid-cols-2'>
          <FormField label='Tên chatbot' htmlFor='name'>
            <Input
              id='name'
              autoFocus
              value={name}
              required
              maxLength={200}
              placeholder='Tư vấn kỹ thuật canh tác'
              onChange={(e) => {
                setName(e.target.value);
                if (!current && !slugTouched) setSlug(slugify(e.target.value));
              }}
            />
          </FormField>
          <FormField
            label='Mã (slug)'
            htmlFor='slug'
            hint={current ? 'Không đổi được sau khi tạo.' : 'Tự tạo theo tên, có thể sửa. Không đổi được sau khi tạo.'}
          >
            <Input
              id='slug'
              value={slug}
              required
              disabled={!!current}
              pattern={SLUG_PATTERN}
              placeholder='tu-van-canh-tac'
              className='font-mono'
              onChange={(e) => {
                setSlugTouched(true);
                setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '-'));
              }}
            />
          </FormField>
        </section>

        <section className='grid gap-3'>
          <div>
            <h3 className='text-sm font-semibold'>Dữ liệu chatbot được đọc</h3>
            <p className='text-muted-foreground text-xs'>Chatbot đọc toàn bộ bài của nguồn được chọn, kể cả bài đẩy vào sau này.</p>
          </div>
          <div role='radiogroup' className='grid gap-2 sm:grid-cols-2'>
            <ModeCard
              active={!allSources}
              onClick={() => setAllSources(false)}
              icon={Icons.checks}
              title='Chọn nguồn'
              description='Chỉ đọc các nguồn bạn tích bên dưới.'
            />
            <ModeCard
              active={allSources}
              onClick={() => setAllSources(true)}
              icon={Icons.plug}
              title='Tất cả nguồn'
              description='Gồm cả nguồn được thêm sau này.'
            />
          </div>

          {!allSources && (
            <div className='overflow-hidden rounded-xl border'>
              <div className='bg-muted/40 flex items-center gap-2 border-b p-2'>
                <div className='relative flex-1'>
                  <Icons.search className='text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2' />
                  <Input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder='Tìm nguồn…'
                    className='bg-background h-8 pl-8'
                    aria-label='Tìm nguồn'
                  />
                </div>
                <Button
                  type='button'
                  size='sm'
                  variant='ghost'
                  disabled={!shown.length}
                  onClick={() =>
                    allShownPicked
                      ? setPicked((p) => p.filter((id) => !shown.some((s) => s.sourceId === id)))
                      : setPicked((p) => [...new Set([...p, ...shown.map((s) => s.sourceId)])])
                  }
                >
                  {allShownPicked ? 'Bỏ chọn' : 'Chọn hết'}
                </Button>
              </div>
              <div className='grid max-h-60 gap-0.5 overflow-y-auto p-1'>
                {sources.isLoading &&
                  Array.from({ length: 3 }, (_, i) => <div key={i} className='bg-muted/60 h-12 animate-pulse rounded-lg' />)}
                {sources.error && <p className='text-destructive p-3 text-sm'>{sources.error.message}</p>}
                {sources.data && !all.length && (
                  <div className='text-muted-foreground flex flex-col items-center gap-1 p-6 text-center text-sm'>
                    <Icons.plug className='size-5' />
                    Chưa có nguồn nào. Tạo nguồn ở trang Nguồn dữ liệu trước.
                  </div>
                )}
                {sources.data && all.length > 0 && !shown.length && (
                  <p className='text-muted-foreground p-3 text-center text-sm'>Không có nguồn khớp “{query}”.</p>
                )}
                {shown.map((src) => {
                  const on = picked.includes(src.sourceId);
                  return (
                    <label
                      key={src.sourceId}
                      className={cn(
                        'flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 transition-colors',
                        on ? 'bg-primary/5' : 'hover:bg-muted/60'
                      )}
                    >
                      <Checkbox checked={on} onCheckedChange={(v) => toggle(src.sourceId, v === true)} />
                      <span className='grid min-w-0 flex-1'>
                        <span className='truncate text-sm font-medium'>{src.name}</span>
                        <span className='text-muted-foreground truncate font-mono text-xs'>{src.sourceId}</span>
                      </span>
                      <span className='text-muted-foreground shrink-0 text-xs tabular-nums'>{formatNumber(src.articleCount ?? 0)} bài</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <p className='text-muted-foreground flex items-center gap-1.5 text-xs'>
            <Icons.info className='size-3.5' />
            {allSources ? (
              <>Đọc tất cả {formatNumber(all.length)} nguồn, khoảng {formatNumber(totalArticles)} bài.</>
            ) : picked.length ? (
              <>
                Đã chọn <b className='text-foreground'>{picked.length}</b> nguồn, khoảng {formatNumber(pickedArticles)} bài.
              </>
            ) : (
              <>Chưa chọn nguồn nào.</>
            )}
          </p>

          {missing.length > 0 && (
            <Alert>
              <Icons.warning />
              <AlertDescription>
                Nguồn <span className='font-mono'>{missing.join(', ')}</span> không còn tồn tại.{' '}
                <button type='button' className='underline' onClick={() => setPicked((p) => p.filter((id) => !missing.includes(id)))}>
                  Bỏ khỏi danh sách
                </button>
              </AlertDescription>
            </Alert>
          )}
          {current && hasLegacyFilters(current.rules) && (
            <Alert>
              <Icons.warning />
              <AlertDescription>
                Chatbot này còn bộ lọc cũ (loại nội dung, ngôn ngữ, danh mục, thẻ). Khi lưu, các bộ lọc đó được bỏ, chỉ còn lọc theo nguồn.
              </AlertDescription>
            </Alert>
          )}
        </section>
      </div>

      <DialogFooter className='border-t px-6 py-4'>
        <Button type='button' variant='outline' onClick={onClose}>
          Hủy
        </Button>
        <Button type='submit' disabled={!canSave || save.isPending}>
          {save.isPending && <Icons.spinner className='animate-spin' />}
          {current ? 'Lưu thay đổi' : 'Tạo chatbot'}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Thêm hoặc sửa chatbot: tên, mã và nguồn dữ liệu được đọc. */
export function CollectionDialog({
  open,
  current,
  onClose,
  onSaved
}: {
  open: boolean;
  current: Collection | null;
  onClose: () => void;
  onSaved: (r: Saved) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className='flex max-h-[90dvh] flex-col gap-0 p-0 sm:max-w-xl'>
        <DialogHeader className='flex-row items-center gap-3 border-b p-6 pb-4'>
          <span className='bg-primary/10 text-primary grid size-10 shrink-0 place-items-center rounded-xl [&>svg]:size-5'>
            {current ? <Icons.edit /> : <Icons.robot />}
          </span>
          <div className='grid gap-0.5 text-left'>
            <DialogTitle>{current ? `Sửa “${current.name}”` : 'Thêm chatbot'}</DialogTitle>
            <DialogDescription>
              {current ? 'Khóa Knowledge hiện tại giữ nguyên.' : 'Sau khi tạo, bạn nhận khóa Knowledge để khai báo trong Dify.'}
            </DialogDescription>
          </div>
        </DialogHeader>
        {open && <CollectionForm key={current?.slug ?? 'new'} current={current} onClose={onClose} onSaved={onSaved} />}
      </DialogContent>
    </Dialog>
  );
}
