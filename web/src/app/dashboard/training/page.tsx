'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { DataTable } from '@/components/data-table/data-table';
import { FilterSelect } from '@/components/data-table/filter-select';
import { FormField } from '@/components/admin/form-field';
import { PageHeader } from '@/components/admin/page-header';
import { StatusBadge } from '@/components/admin/status-badge';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { LoadingButton } from '@/components/ui/loading-button';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import { useListParams } from '@/hooks/use-list-params';
import {
  api,
  type Collection,
  type Paginated,
  type Source,
  type TrainingAction,
  type TrainingCause,
  type TrainingInsight,
  type TrainingItem
} from '@/lib/api';
import type { Tone } from '@/lib/format';
import { formatNumber, formatRelative } from '@/lib/format';
import { cn } from '@/lib/utils';

const CAUSES: Record<TrainingCause, { label: string; tone: Tone; hint: string }> = {
  no_knowledge: { label: 'Thiếu kiến thức', tone: 'danger', hint: 'Kho dữ liệu không có nội dung liên quan đến câu hỏi.' },
  weak_match: { label: 'Nội dung chưa khớp', tone: 'warning', hint: 'Có bài gần giống nhưng chưa trả lời đúng ý câu hỏi.' },
  bad_answer: { label: 'Trả lời chưa tốt', tone: 'info', hint: 'Đã tìm đúng nội dung nhưng câu trả lời vẫn bị đánh giá thấp.' },
  no_retrieval: { label: 'Không tra cứu kho', tone: 'warning', hint: 'Bot trả lời mà không tìm trong kho kiến thức.' },
  system_error: { label: 'Lỗi hệ thống', tone: 'danger', hint: 'Dify báo lỗi khi xử lý câu hỏi.' },
  unknown: { label: 'Chưa phân loại', tone: 'neutral', hint: 'Chưa đủ dữ liệu để kết luận nguyên nhân.' }
};

const ACTIONS: Record<TrainingAction, string> = {
  add_faq: 'Tạo bài hỏi-đáp (FAQ) cho câu hỏi này.',
  improve_article: 'Mở bài viết liên quan và bổ sung hoặc viết lại phần trả lời cho rõ ý.',
  review_prompt: 'Xem lại system prompt của bot: nội dung đã đúng nhưng cách trả lời chưa tốt.',
  review_workflow: 'Kiểm tra workflow Dify: câu hỏi này không đi qua bước tra cứu kiến thức.',
  check_workflow: 'Kiểm tra workflow, khóa API và model của app Dify.',
  review: 'Xem xét thủ công.'
};

const SOURCES: Record<TrainingItem['source'], string> = {
  feedback: 'Bị đánh giá thấp',
  unanswered: 'Không tìm thấy nội dung',
  error: 'Lỗi',
  manual: 'Nhập tay'
};

const STATUS: Record<TrainingItem['status'], { label: string; tone: Tone }> = {
  open: { label: 'Chờ xử lý', tone: 'warning' },
  resolved: { label: 'Đã xử lý', tone: 'success' },
  ignored: { label: 'Đã bỏ qua', tone: 'neutral' }
};

/** Backend tự quét log mỗi phút; trang hỏi lại thường xuyên để hiện mục mới mà không cần tải lại (tạm dừng khi tab bị ẩn). */
const REFRESH_MS = 30_000;

const CAUSE_ORDER =Object.keys(CAUSES) as TrainingCause[];

function CauseBadge({ cause }: { cause: TrainingCause | null }) {
  const c = CAUSES[cause ?? 'unknown'];
  return <StatusBadge label={c.label} tone={c.tone} title={c.hint} />;
}

/** Hàng đợi huấn luyện bot: câu hỏi bot trả lời chưa tốt, nguyên nhân dự đoán và cách xử lý. */
export default function TrainingPage() {
  const qc = useQueryClient();
  const list = useListParams({ filterKeys: ['slug', 'cause', 'source', 'status'] });
  const [open, setOpen] = useState<TrainingItem | null>(null);

  const collections = useQuery({ queryKey: ['collections', 'all'], queryFn: () => api<Paginated<Collection>>('collections?limit=100'), select: (r) => r.data });
  const slug = list.filters.slug;
  const insights = useQuery({
    queryKey: ['training', 'insights', slug ?? ''],
    queryFn: () => api<TrainingInsight[]>(`training/insights${slug ? `?slug=${encodeURIComponent(slug)}` : ''}`),
    refetchInterval: REFRESH_MS
  });
  const rows = useQuery({
    queryKey: ['training', 'items', list.query],
    queryFn: () => api<Paginated<TrainingItem>>(`training/items?${list.query}`),
    placeholderData: (prev) => prev,
    refetchInterval: REFRESH_MS
  });
  const nameOf = (s: string) => collections.data?.find((c) => c.slug === s)?.name ?? s;
  const refresh = () => qc.invalidateQueries({ queryKey: ['training'] });

  const collect = useMutation({
    mutationFn: () => api<{ collected: Record<string, number> }>('training/collect', { method: 'POST', body: {} }),
    onSuccess: (r) => {
      const n = Object.values(r.collected).reduce((a, b) => a + b, 0);
      toast.success(n ? `Đã quét log: ${n} câu hỏi được thêm hoặc cập nhật.` : 'Không có câu hỏi mới cần xử lý.');
      refresh();
    },
    onError: (e: Error) => toast.error(e.message)
  });

  const byCause = new Map((insights.data ?? []).map((i) => [i.cause, i]));
  const totalOpen = (insights.data ?? []).reduce((a, i) => a + i.items, 0);

  return (
    <>
      <PageHeader
        icon={Icons.school}
        title='Huấn luyện bot'
        description='Câu hỏi bot trả lời chưa tốt, tự động thu thập từ đánh giá, lỗi và log tra cứu, rồi gom theo nguyên nhân dự đoán. Xử lý từng câu: tạo FAQ, sửa bài viết, chỉnh prompt hoặc bỏ qua.'
        actions={
          <LoadingButton loading={collect.isPending} loadingLabel='Đang quét log' onClick={() => collect.mutate()}>
            <Icons.refresh /> Quét ngay
          </LoadingButton>
        }
      />

      <div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-3'>
        {CAUSE_ORDER.map((c) => {
          const i = byCause.get(c);
          const active = list.filters.cause === c;
          return (
            <button
              key={c}
              type='button'
              onClick={() => list.set({ cause: active ? null : c })}
              aria-pressed={active}
              className={cn(
                'bg-card hover:border-primary/50 grid gap-1 rounded-xl border px-4 py-3 text-left transition-colors',
                active && 'border-primary ring-primary/20 ring-2'
              )}
            >
              <div className='flex items-center justify-between gap-2'>
                <CauseBadge cause={c} />
                <span className='text-2xl font-semibold tabular-nums'>{formatNumber(i?.items ?? 0)}</span>
              </div>
              <p className='text-muted-foreground text-xs'>{CAUSES[c].hint}</p>
              {i && <p className='text-muted-foreground text-xs'>Được hỏi {formatNumber(i.occurrences)} lần</p>}
            </button>
          );
        })}
      </div>

      <DataTable
        list={list}
        data={rows.data?.data}
        meta={rows.data?.meta}
        loading={rows.isLoading}
        error={rows.error}
        rowKey={(r) => r.id}
        onRowClick={setOpen}
        searchPlaceholder='Tìm câu hỏi…'
        filters={
          <>
            <FilterSelect
              label='Mọi chatbot'
              items={(collections.data ?? []).map((c) => ({ value: c.slug, label: c.name }))}
              value={list.filters.slug}
              onChange={(v) => list.set({ slug: v })}
            />
            <FilterSelect
              label='Mọi nguyên nhân'
              items={CAUSE_ORDER.map((c) => ({ value: c, label: CAUSES[c].label }))}
              value={list.filters.cause}
              onChange={(v) => list.set({ cause: v })}
            />
            <FilterSelect
              label='Mọi nguồn'
              items={(Object.keys(SOURCES) as TrainingItem['source'][]).map((s) => ({ value: s, label: SOURCES[s] }))}
              value={list.filters.source}
              onChange={(v) => list.set({ source: v })}
            />
            <FilterSelect
              label='Chờ xử lý'
              items={[
                { value: 'resolved', label: 'Đã xử lý' },
                { value: 'ignored', label: 'Đã bỏ qua' },
                { value: 'all', label: 'Tất cả trạng thái' }
              ]}
              value={list.filters.status}
              onChange={(v) => list.set({ status: v })}
            />
          </>
        }
        empty={{
          icon: Icons.school,
          title: totalOpen ? 'Không có mục nào khớp bộ lọc' : 'Chưa có câu hỏi cần xử lý',
          description: 'Các câu bị đánh giá thấp, lỗi hoặc không tìm thấy nội dung sẽ tự xuất hiện ở đây (cập nhật mỗi phút).'
        }}
        columns={[
          {
            id: 'q',
            header: 'Câu hỏi',
            hideable: false,
            className: 'max-w-md',
            cell: (r) => <span className='block truncate font-medium' title={r.query}>{r.query}</span>
          },
          { id: 'bot', header: 'Chatbot', cell: (r) => nameOf(r.slug) },
          { id: 'cause', header: 'Nguyên nhân', cell: (r) => <CauseBadge cause={r.cause} /> },
          { id: 'src', header: 'Phát hiện qua', cell: (r) => <span className='text-muted-foreground'>{SOURCES[r.source]}</span> },
          { id: 'count', header: 'Số lần', sortKey: 'occurrences', align: 'right', cell: (r) => formatNumber(r.occurrences) },
          { id: 'status', header: 'Trạng thái', cell: (r) => <StatusBadge label={STATUS[r.status].label} tone={STATUS[r.status].tone} /> },
          { id: 'last', header: 'Lần cuối', sortKey: 'last', align: 'right', cell: (r) => <span className='text-muted-foreground'>{formatRelative(r.lastSeenAt)}</span> }
        ]}
      />

      <ResolveDialog item={open} botName={open ? nameOf(open.slug) : ''} onClose={() => setOpen(null)} onDone={refresh} />
    </>
  );
}

function ResolveDialog({ item, botName, onClose, onDone }: { item: TrainingItem | null; botName: string; onClose: () => void; onDone: () => void }) {
  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className='max-h-[90vh] overflow-y-auto sm:max-w-2xl'>
        {/* key: đổi mục thì form được tạo mới, không giữ chữ đã nhập của mục trước */}
        {item && <ResolveForm key={item.id} item={item} botName={botName} onClose={onClose} onDone={onDone} />}
      </DialogContent>
    </Dialog>
  );
}

function ResolveForm({ item, botName, onClose, onDone }: { item: TrainingItem; botName: string; onClose: () => void; onDone: () => void }) {
  const qc = useQueryClient();
  const cause = CAUSES[item.cause ?? 'unknown'];
  const action = item.suggestedAction ?? 'review';
  const isOpen = item.status === 'open';
  const [mode, setMode] = useState<'faq' | null>(action === 'add_faq' ? 'faq' : null);
  const [sourceId, setSourceId] = useState('');
  const [question, setQuestion] = useState(item.query);
  const [answer, setAnswer] = useState('');
  const [category, setCategory] = useState('');
  const [note, setNote] = useState(item.note ?? '');
  // Câu vừa được sửa bằng FAQ nên trở thành case kiểm thử, để các lần đổi prompt/kiến thức sau không làm hỏng lại.
  const [addCase, setAddCase] = useState(true);

  const sources = useQuery({
    queryKey: ['sources', 'all'],
    queryFn: () => api<Paginated<Source>>('sources?limit=100'),
    select: (r) => r.data.filter((s) => s.status === 'active'),
    enabled: isOpen
  });

  const finish = (message: string) => {
    toast.success(message);
    onDone();
    onClose();
  };
  const resolve = useMutation({
    mutationFn: (body: Record<string, unknown>) => api(`training/items/${item.id}/resolve`, { method: 'POST', body }),
    onSuccess: async (_r, v) => {
      if (v.resolution === 'faq' && addCase) {
        try {
          await api('evaluation/cases', {
            method: 'POST',
            body: { slug: item.slug, question: String(v.question), expectedAnswer: String(v.answer), trainingItemId: item.id }
          });
          qc.invalidateQueries({ queryKey: ['evaluation'] });
        } catch (e) {
          // FAQ đã tạo xong; chỉ báo riêng việc thêm case thất bại.
          toast.error(`Đã tạo FAQ nhưng không thêm được vào bộ kiểm thử: ${(e as Error).message}`);
        }
      }
      finish(
        v.resolution === 'faq'
          ? `Đã tạo bài FAQ, bài đang được chia đoạn và tạo embedding.${addCase ? ' Đã thêm vào bộ kiểm thử.' : ''}`
          : v.resolution === 'ignored'
            ? 'Đã bỏ qua.'
            : 'Đã ghi nhận.'
      );
    },
    onError: (e: Error) => toast.error(e.message)
  });
  const reopen = useMutation({
    mutationFn: () => api(`training/items/${item.id}/reopen`, { method: 'POST', body: {} }),
    onSuccess: () => finish('Đã mở lại mục này.'),
    onError: (e: Error) => toast.error(e.message)
  });

  const sim = item.evidence?.topSimilarity;
  const canFaq = !!sourceId && answer.trim().length > 0;

  return (
    <>
      <DialogHeader>
        <DialogTitle className='pr-6 leading-snug'>{item.query}</DialogTitle>
        <DialogDescription>
          {botName} · hỏi {formatNumber(item.occurrences)} lần · lần cuối {formatRelative(item.lastSeenAt)}
        </DialogDescription>
      </DialogHeader>

      <div className='grid gap-4'>
        <div className='bg-muted/40 grid gap-2 rounded-lg border p-3 text-sm'>
          <div className='flex flex-wrap items-center gap-2'>
            <CauseBadge cause={item.cause} />
            <span className='text-muted-foreground text-xs'>
              {item.evidence?.hits == null ? 'Không có log tra cứu khớp' : `Tìm thấy ${item.evidence.hits} đoạn`}
              {sim != null && ` · độ giống cao nhất ${sim.toFixed(2)}`}
            </span>
          </div>
          <p>{cause.hint}</p>
          <p className='text-muted-foreground flex gap-1.5'>
            <Icons.sparkles className='mt-0.5 size-4 shrink-0' />
            <span>Gợi ý: {ACTIONS[action]}</span>
          </p>
        </div>

        {item.payload?.answer && (
          <FormField label='Bot đã trả lời'>
            <p className='bg-muted/40 max-h-40 overflow-y-auto rounded-lg border p-3 text-sm whitespace-pre-wrap'>{item.payload.answer}</p>
          </FormField>
        )}
        {item.payload?.error && (
          <FormField label='Lỗi'>
            <p className='text-destructive bg-destructive/5 rounded-lg border p-3 text-sm'>{item.payload.error}</p>
          </FormField>
        )}

        {isOpen && mode === 'faq' && (
          <div className='grid gap-3 rounded-lg border p-3'>
            <FormField label='Lưu bài FAQ vào nguồn' htmlFor='tr-src' hint='Bài FAQ được nhập như mọi tài liệu khác; chatbot phải đọc nguồn này (và loại “faq”) thì mới dùng được.'>
              <NativeSelect id='tr-src' value={sourceId} onChange={(e) => setSourceId(e.target.value)}>
                <NativeSelectOption value=''>Chọn nguồn…</NativeSelectOption>
                {(sources.data ?? []).map((s) => (
                  <NativeSelectOption key={s.sourceId} value={s.sourceId}>
                    {s.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </FormField>
            <FormField label='Câu hỏi' htmlFor='tr-q'>
              <Input id='tr-q' value={question} onChange={(e) => setQuestion(e.target.value)} />
            </FormField>
            <FormField label='Câu trả lời chuẩn' htmlFor='tr-a'>
              <Textarea id='tr-a' rows={6} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder='Nội dung bot nên trả lời…' />
            </FormField>
            <FormField label='Danh mục' htmlFor='tr-c' optional>
              <Input id='tr-c' value={category} onChange={(e) => setCategory(e.target.value)} />
            </FormField>
            <label className='flex items-center gap-2 text-sm'>
              <input type='checkbox' checked={addCase} onChange={(e) => setAddCase(e.target.checked)} className='size-4' />
              Thêm vào bộ kiểm thử (dùng câu trả lời chuẩn làm đáp án mong đợi)
            </label>
          </div>
        )}

        {isOpen ? (
          <FormField label='Ghi chú' htmlFor='tr-note' optional>
            <Input id='tr-note' value={note} onChange={(e) => setNote(e.target.value)} />
          </FormField>
        ) : (
          <div className='flex items-center gap-2 text-sm'>
            <StatusBadge label={STATUS[item.status].label} tone={STATUS[item.status].tone} />
            {item.note && <span className='text-muted-foreground'>{item.note}</span>}
          </div>
        )}
      </div>

      <DialogFooter className='gap-2 sm:justify-between'>
        {isOpen ? (
          <>
            <div className='flex flex-wrap gap-2'>
              <Button variant='ghost' disabled={resolve.isPending} onClick={() => resolve.mutate({ resolution: 'ignored', note })}>
                Bỏ qua
              </Button>
              <Button variant='outline' disabled={resolve.isPending} onClick={() => resolve.mutate({ resolution: 'article_update', note })}>
                <Icons.check /> Đã sửa bài viết / prompt
              </Button>
            </div>
            {mode === 'faq' ? (
              <LoadingButton
                loading={resolve.isPending}
                disabled={!canFaq}
                onClick={() => resolve.mutate({ resolution: 'faq', sourceId, question: question.trim(), answer: answer.trim(), category: category.trim() || undefined, note })}
              >
                Tạo FAQ
              </LoadingButton>
            ) : (
              <Button onClick={() => setMode('faq')}>
                <Icons.add /> Tạo FAQ
              </Button>
            )}
          </>
        ) : (
          <>
            <span />
            <LoadingButton variant='outline' loading={reopen.isPending} onClick={() => reopen.mutate()}>
              Mở lại
            </LoadingButton>
          </>
        )}
      </DialogFooter>
    </>
  );
}
