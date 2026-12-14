'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { DataTable } from '@/components/data-table/data-table';
import { FilterSelect } from '@/components/data-table/filter-select';
import { useConfirm } from '@/components/admin/confirm';
import { FormField } from '@/components/admin/form-field';
import { PageHeader } from '@/components/admin/page-header';
import { StatCard } from '@/components/admin/stat-card';
import { StatusBadge } from '@/components/admin/status-badge';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { LoadingButton } from '@/components/ui/loading-button';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useListParams } from '@/hooks/use-list-params';
import { api, type Collection, type EvalCase, type EvalFailReason, type EvalResult, type EvalRun, type EvalRunDetail, type Paginated } from '@/lib/api';
import type { Tone } from '@/lib/format';
import { formatDuration, formatNumber, formatRelative } from '@/lib/format';
import { cn } from '@/lib/utils';

const REASONS: Record<EvalFailReason, { label: string; hint: string }> = {
  error: { label: 'Lỗi', hint: 'Không gọi được bot hoặc không chấm được.' },
  missing_phrase: { label: 'Thiếu cụm bắt buộc', hint: 'Câu trả lời không chứa cụm từ bắt buộc.' },
  forbidden_phrase: { label: 'Có cụm bị cấm', hint: 'Câu trả lời chứa cụm từ không được phép.' },
  low_similarity: { label: 'Khác đáp án', hint: 'Câu trả lời không cùng ý với đáp án mong đợi.' },
  ungrounded: { label: 'Không có căn cứ', hint: 'Không tìm thấy nội dung đủ giống trong kho kiến thức: bot có thể đang trả lời theo trí nhớ của model.' }
};

const RUN_STATUS: Record<EvalRun['status'], { label: string; tone: Tone }> = {
  running: { label: 'Đang chạy', tone: 'info' },
  done: { label: 'Hoàn tất', tone: 'success' },
  failed: { label: 'Thất bại', tone: 'danger' }
};

const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);
const pct = (n: number, total: number) => (total ? `${Math.round((n / total) * 100)}%` : '—');

/** Kiểm thử chất lượng chatbot: bộ câu hỏi chuẩn, chạy lại sau mỗi lần đổi prompt hoặc kiến thức. */
export default function EvaluationPage() {
  const [tab, setTab] = useState<'cases' | 'runs'>('cases');
  const [openRun, setOpenRun] = useState<string | null>(null);
  const [runDialog, setRunDialog] = useState(false);
  const [editing, setEditing] = useState<EvalCase | 'new' | null>(null);

  return (
    <>
      <PageHeader
        icon={Icons.flask}
        title='Kiểm thử bot'
        description='Lập bộ câu hỏi chuẩn cho từng chatbot rồi chạy lại sau mỗi lần đổi prompt hoặc kiến thức để biết chất lượng tăng hay giảm. Bot trả lời đúng nhưng không dựa vào kho kiến thức cũng bị tính là không đạt.'
        actions={
          <>
            <Button variant='outline' onClick={() => setEditing('new')}>
              <Icons.add /> Thêm case
            </Button>
            <Button onClick={() => setRunDialog(true)}>
              <Icons.rocket /> Chạy kiểm thử
            </Button>
          </>
        }
      />

      <Tabs value={tab} onValueChange={(v) => setTab(v as 'cases' | 'runs')} className='gap-4'>
        <TabsList>
          <TabsTrigger value='cases'>Bộ kiểm thử</TabsTrigger>
          <TabsTrigger value='runs'>Các lần chạy</TabsTrigger>
        </TabsList>
        <TabsContent value='cases'>
          <CasesTable onEdit={setEditing} />
        </TabsContent>
        <TabsContent value='runs'>
          <RunsTable onOpen={setOpenRun} />
        </TabsContent>
      </Tabs>

      <CaseDialog target={editing} onClose={() => setEditing(null)} />
      <RunDialog
        open={runDialog}
        onClose={() => setRunDialog(false)}
        onStarted={(id) => {
          setRunDialog(false);
          setTab('runs');
          setOpenRun(id);
        }}
      />
      <RunDetailDialog id={openRun} onClose={() => setOpenRun(null)} />
    </>
  );
}

function useCollections() {
  return useQuery({ queryKey: ['collections', 'all'], queryFn: () => api<Paginated<Collection>>('collections?limit=100'), select: (r) => r.data });
}

function CasesTable({ onEdit }: { onEdit: (c: EvalCase) => void }) {
  const list = useListParams({ filterKeys: ['slug'], prefix: 'c_' });
  const collections = useCollections();
  const rows = useQuery({
    queryKey: ['evaluation', 'cases', list.query],
    queryFn: () => api<Paginated<EvalCase>>(`evaluation/cases?${list.query}`),
    placeholderData: (prev) => prev
  });
  const nameOf = (s: string) => collections.data?.find((c) => c.slug === s)?.name ?? s;

  return (
    <DataTable
      list={list}
      data={rows.data?.data}
      meta={rows.data?.meta}
      loading={rows.isLoading}
      error={rows.error}
      rowKey={(r) => r.id}
      onRowClick={onEdit}
      searchPlaceholder='Tìm câu hỏi…'
      filters={
        <FilterSelect
          label='Mọi chatbot'
          items={(collections.data ?? []).map((c) => ({ value: c.slug, label: c.name }))}
          value={list.filters.slug}
          onChange={(v) => list.set({ slug: v })}
        />
      }
      empty={{
        icon: Icons.flask,
        title: 'Chưa có case kiểm thử',
        description: 'Thêm câu hỏi kèm đáp án mong đợi hoặc cụm từ bắt buộc. Câu bạn vừa tạo FAQ ở trang Huấn luyện bot cũng có thể thêm vào đây.'
      }}
      columns={[
        { id: 'q', header: 'Câu hỏi', hideable: false, className: 'max-w-lg', cell: (r) => <span className='block truncate font-medium' title={r.question}>{r.question}</span> },
        { id: 'bot', header: 'Chatbot', cell: (r) => nameOf(r.slug) },
        {
          id: 'crit',
          header: 'Tiêu chí',
          cell: (r) => (
            <span className='text-muted-foreground text-xs'>
              {[r.expectedAnswer && 'đáp án', r.mustInclude.length && `${r.mustInclude.length} cụm bắt buộc`, r.mustNotInclude.length && `${r.mustNotInclude.length} cụm cấm`]
                .filter(Boolean)
                .join(' · ')}
            </span>
          )
        },
        { id: 'on', header: 'Trạng thái', cell: (r) => <StatusBadge label={r.enabled ? 'Đang bật' : 'Tạm tắt'} tone={r.enabled ? 'success' : 'neutral'} /> },
        { id: 'created', header: 'Tạo lúc', align: 'right', cell: (r) => <span className='text-muted-foreground'>{formatRelative(r.createdAt)}</span> }
      ]}
    />
  );
}

function RunsTable({ onOpen }: { onOpen: (id: string) => void }) {
  const list = useListParams({ filterKeys: ['slug'], prefix: 'r_' });
  const collections = useCollections();
  const rows = useQuery({
    queryKey: ['evaluation', 'runs', list.query],
    queryFn: () => api<Paginated<EvalRun>>(`evaluation/runs?${list.query}`),
    placeholderData: (prev) => prev,
    refetchInterval: (q) => (q.state.data?.data.some((r) => r.status === 'running') ? 3000 : false)
  });
  const nameOf = (s: string) => collections.data?.find((c) => c.slug === s)?.name ?? s;

  return (
    <DataTable
      list={list}
      data={rows.data?.data}
      meta={rows.data?.meta}
      loading={rows.isLoading}
      error={rows.error}
      rowKey={(r) => r.id}
      onRowClick={(r) => onOpen(r.id)}
      filters={
        <FilterSelect
          label='Mọi chatbot'
          items={(collections.data ?? []).map((c) => ({ value: c.slug, label: c.name }))}
          value={list.filters.slug}
          onChange={(v) => list.set({ slug: v })}
        />
      }
      empty={{ icon: Icons.rocket, title: 'Chưa có lần chạy nào', description: 'Bấm “Chạy kiểm thử” để chạy bộ câu hỏi của một chatbot.' }}
      columns={[
        {
          id: 'label',
          header: 'Lần chạy',
          hideable: false,
          cell: (r) => (
            <div className='grid'>
              <span className='font-medium'>{r.label ?? 'Không đặt tên'}</span>
              <span className='text-muted-foreground text-xs'>{nameOf(r.slug)}</span>
            </div>
          )
        },
        { id: 'status', header: 'Trạng thái', cell: (r) => <StatusBadge label={RUN_STATUS[r.status].label} tone={RUN_STATUS[r.status].tone} /> },
        {
          id: 'pass',
          header: 'Đạt',
          sortKey: 'passed',
          align: 'right',
          cell: (r) => (
            <span className='tabular-nums'>
              {r.status === 'running' ? `${r.completed}/${r.total}` : `${r.passed}/${r.total}`}{' '}
              <span className='text-muted-foreground'>{r.status === 'running' ? '' : `(${pct(r.passed, r.total)})`}</span>
            </span>
          )
        },
        { id: 'sim', header: 'Độ giống TB', align: 'right', cell: (r) => (r.avgSimilarity == null ? '—' : r.avgSimilarity.toFixed(2)) },
        { id: 'lat', header: 'Phản hồi TB', align: 'right', cell: (r) => formatDuration(r.avgLatencyMs) },
        { id: 'tok', header: 'Token', align: 'right', cell: (r) => formatNumber(r.totalTokens) },
        { id: 'started', header: 'Bắt đầu', sortKey: 'started', align: 'right', cell: (r) => <span className='text-muted-foreground'>{formatRelative(r.startedAt)}</span> }
      ]}
    />
  );
}

function CaseDialog({ target, onClose }: { target: EvalCase | 'new' | null; onClose: () => void }) {
  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className='max-h-[90vh] overflow-y-auto sm:max-w-xl'>
        {target && <CaseForm key={target === 'new' ? 'new' : target.id} target={target} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function CaseForm({ target, onClose }: { target: EvalCase | 'new'; onClose: () => void }) {
  const qc = useQueryClient();
  const existing = target === 'new' ? null : target;
  const collections = useCollections();
  const [slug, setSlug] = useState(existing?.slug ?? '');
  const [question, setQuestion] = useState(existing?.question ?? '');
  const [expected, setExpected] = useState(existing?.expectedAnswer ?? '');
  const [include, setInclude] = useState((existing?.mustInclude ?? []).join('\n'));
  const [exclude, setExclude] = useState((existing?.mustNotInclude ?? []).join('\n'));
  const [enabled, setEnabled] = useState(existing?.enabled ?? true);
  const confirm = useConfirm();

  const done = (msg: string) => {
    toast.success(msg);
    qc.invalidateQueries({ queryKey: ['evaluation', 'cases'] });
    onClose();
  };
  const body = { slug, question: question.trim(), expectedAnswer: expected.trim() || null, mustInclude: lines(include), mustNotInclude: lines(exclude), enabled };
  const save = useMutation({
    mutationFn: () => (existing ? api(`evaluation/cases/${existing.id}`, { method: 'PUT', body }) : api('evaluation/cases', { method: 'POST', body })),
    onSuccess: () => done(existing ? 'Đã lưu case.' : 'Đã thêm case.'),
    onError: (e: Error) => toast.error(e.message)
  });
  const remove = useMutation({
    mutationFn: () => api(`evaluation/cases/${existing!.id}`, { method: 'DELETE' }),
    onSuccess: () => done('Đã xóa case.'),
    onError: (e: Error) => toast.error(e.message)
  });
  const valid = !!slug && !!question.trim() && (!!expected.trim() || lines(include).length > 0 || lines(exclude).length > 0);

  return (
    <>
      <DialogHeader>
        <DialogTitle>{existing ? 'Sửa case kiểm thử' : 'Thêm case kiểm thử'}</DialogTitle>
        <DialogDescription>Cần ít nhất một tiêu chí chấm: đáp án mong đợi, cụm bắt buộc hoặc cụm bị cấm.</DialogDescription>
      </DialogHeader>
      <div className='grid gap-4'>
        <FormField label='Chatbot' htmlFor='ev-slug'>
          <NativeSelect id='ev-slug' value={slug} onChange={(e) => setSlug(e.target.value)} disabled={!!existing}>
            <NativeSelectOption value=''>Chọn chatbot…</NativeSelectOption>
            {(collections.data ?? []).map((c) => (
              <NativeSelectOption key={c.slug} value={c.slug}>
                {c.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </FormField>
        <FormField label='Câu hỏi' htmlFor='ev-q'>
          <Input id='ev-q' value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={2000} />
        </FormField>
        <FormField label='Đáp án mong đợi' htmlFor='ev-a' optional hint='Chấm độ giống về ý nghĩa với câu bot trả lời (không cần giống từng chữ).'>
          <Textarea id='ev-a' rows={4} value={expected} onChange={(e) => setExpected(e.target.value)} />
        </FormField>
        <div className='grid gap-4 sm:grid-cols-2'>
          <FormField label='Cụm bắt buộc có' htmlFor='ev-in' optional hint='Mỗi dòng một cụm. Không phân biệt hoa thường và dấu.'>
            <Textarea id='ev-in' rows={3} value={include} onChange={(e) => setInclude(e.target.value)} placeholder={'tháng 1\nvụ xuân'} />
          </FormField>
          <FormField label='Cụm không được có' htmlFor='ev-out' optional hint='Mỗi dòng một cụm, vd. thông tin sai hoặc đã lỗi thời.'>
            <Textarea id='ev-out' rows={3} value={exclude} onChange={(e) => setExclude(e.target.value)} />
          </FormField>
        </div>
        {existing && (
          <label className='flex items-center gap-2 text-sm'>
            <input type='checkbox' checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className='size-4' />
            Đang bật (tắt thì bị bỏ qua khi chạy kiểm thử)
          </label>
        )}
      </div>
      <DialogFooter className='gap-2 sm:justify-between'>
        {existing ? (
          <Button
            variant='ghost'
            className='text-destructive'
            disabled={remove.isPending}
            onClick={async () => {
              if (await confirm({ title: 'Xóa case này?', description: 'Kết quả của các lần chạy trước vẫn được giữ lại.', confirmLabel: 'Xóa', destructive: true })) remove.mutate();
            }}
          >
            <Icons.trash /> Xóa
          </Button>
        ) : (
          <span />
        )}
        <LoadingButton loading={save.isPending} disabled={!valid} onClick={() => save.mutate()}>
          {existing ? 'Lưu' : 'Thêm case'}
        </LoadingButton>
      </DialogFooter>
    </>
  );
}

function RunDialog({ open, onClose, onStarted }: { open: boolean; onClose: () => void; onStarted: (id: string) => void }) {
  const qc = useQueryClient();
  const collections = useCollections();
  const [slug, setSlug] = useState('');
  const [label, setLabel] = useState('');
  const start = useMutation({
    mutationFn: () => api<{ id: string; total: number }>('evaluation/runs', { method: 'POST', body: { slug, label: label.trim() || undefined } }),
    onSuccess: (r) => {
      toast.success(`Đang chạy ${r.total} câu hỏi.`);
      qc.invalidateQueries({ queryKey: ['evaluation', 'runs'] });
      setLabel('');
      onStarted(r.id);
    },
    onError: (e: Error) => toast.error(e.message)
  });
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>Chạy kiểm thử</DialogTitle>
          <DialogDescription>Mỗi câu hỏi là một lượt gọi Dify thật nên có tốn token. Lượt chạy không ghi vào nhật ký hội thoại.</DialogDescription>
        </DialogHeader>
        <div className='grid gap-4'>
          <FormField label='Chatbot' htmlFor='run-slug'>
            <NativeSelect id='run-slug' value={slug} onChange={(e) => setSlug(e.target.value)}>
              <NativeSelectOption value=''>Chọn chatbot…</NativeSelectOption>
              {(collections.data ?? [])
                .filter((c) => c.chatEnabled)
                .map((c) => (
                  <NativeSelectOption key={c.slug} value={c.slug}>
                    {c.name}
                  </NativeSelectOption>
                ))}
            </NativeSelect>
          </FormField>
          <FormField label='Tên lần chạy' htmlFor='run-label' optional hint='Ghi lại thay đổi vừa làm, vd. “Sửa prompt: trả lời ngắn hơn”.'>
            <Input id='run-label' value={label} onChange={(e) => setLabel(e.target.value)} maxLength={200} />
          </FormField>
        </div>
        <DialogFooter>
          <LoadingButton loading={start.isPending} disabled={!slug} onClick={() => start.mutate()}>
            Bắt đầu chạy
          </LoadingButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RunDetailDialog({ id, onClose }: { id: string | null; onClose: () => void }) {
  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className='max-h-[90vh] overflow-y-auto sm:max-w-3xl'>{id && <RunDetail key={id} id={id} />}</DialogContent>
    </Dialog>
  );
}

function RunDetail({ id }: { id: string }) {
  const [onlyFailed, setOnlyFailed] = useState(false);
  const run = useQuery({
    queryKey: ['evaluation', 'run', id],
    queryFn: () => api<EvalRunDetail>(`evaluation/runs/${id}`),
    refetchInterval: (q) => (q.state.data?.status === 'running' ? 2000 : false)
  });
  const r = run.data;
  if (run.error) return <p className='text-destructive text-sm'>{(run.error as Error).message}</p>;
  if (!r) return <p className='text-muted-foreground text-sm'>Đang tải…</p>;

  const regressed = new Set(r.compare?.regressed ?? []);
  const fixed = new Set(r.compare?.fixed ?? []);
  const shown = r.results.filter((x) => !onlyFailed || !x.passed);
  const delta = r.compare ? r.passed - r.compare.previous.passed : null;

  return (
    <>
      <DialogHeader>
        <DialogTitle>{r.label ?? 'Lần chạy không đặt tên'}</DialogTitle>
        <DialogDescription>
          Bắt đầu {formatRelative(r.startedAt)} · <StatusBadge label={RUN_STATUS[r.status].label} tone={RUN_STATUS[r.status].tone} />
        </DialogDescription>
      </DialogHeader>

      <div className='grid gap-3 sm:grid-cols-3'>
        <StatCard
          label={r.status === 'running' ? 'Tiến độ' : 'Đạt'}
          value={r.status === 'running' ? `${r.completed}/${r.total}` : `${r.passed}/${r.total}`}
          hint={r.status === 'running' ? 'Đang chạy…' : pct(r.passed, r.total)}
          icon={r.status === 'running' ? Icons.spinner : Icons.circleCheck}
          tone={r.status === 'running' ? 'info' : r.passed === r.total ? 'success' : 'warning'}
        />
        <StatCard label='Độ giống đáp án TB' value={r.avgSimilarity == null ? '—' : r.avgSimilarity.toFixed(2)} icon={Icons.sparkles} />
        <StatCard label='Phản hồi TB' value={formatDuration(r.avgLatencyMs)} hint={`${formatNumber(r.totalTokens)} token`} icon={Icons.clock} />
      </div>

      {r.errorMessage && <p className='text-destructive bg-destructive/5 rounded-lg border p-3 text-sm'>{r.errorMessage}</p>}

      {r.compare && (
        <div className='bg-muted/40 grid gap-1 rounded-lg border p-3 text-sm'>
          <p className='font-medium'>
            So với lần trước ({r.compare.previous.label ?? formatRelative(r.compare.previous.startedAt)}: {r.compare.previous.passed}/{r.compare.previous.total}){' '}
            {delta !== null && delta !== 0 && (
              <span className={delta > 0 ? 'text-emerald-600' : 'text-destructive'}>
                {delta > 0 ? '+' : ''}
                {delta} case đạt
              </span>
            )}
          </p>
          <p className='text-muted-foreground'>
            {regressed.size} case hỏng đi · {fixed.size} case được sửa
            {r.compare.promptChanged && ' · system prompt đã đổi so với lần trước'}
          </p>
        </div>
      )}

      <label className='flex items-center gap-2 text-sm'>
        <input type='checkbox' checked={onlyFailed} onChange={(e) => setOnlyFailed(e.target.checked)} className='size-4' />
        Chỉ hiện case không đạt ({r.results.filter((x) => !x.passed).length})
      </label>

      <div className='grid gap-2'>
        {shown.map((x) => (
          <ResultCard key={x.caseId} result={x} regressed={regressed.has(x.caseId)} fixed={fixed.has(x.caseId)} />
        ))}
        {!shown.length && <p className='text-muted-foreground py-4 text-center text-sm'>{r.results.length ? 'Mọi case đều đạt.' : 'Chưa có kết quả.'}</p>}
      </div>
    </>
  );
}

function ResultCard({ result: x, regressed, fixed }: { result: EvalResult; regressed: boolean; fixed: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={cn('rounded-lg border', !x.passed && 'border-destructive/30')}>
      <button type='button' onClick={() => setOpen(!open)} aria-expanded={open} className='flex w-full items-start gap-3 p-3 text-left'>
        {x.passed ? <Icons.circleCheck className='mt-0.5 size-4 shrink-0 text-emerald-600' /> : <Icons.circleX className='text-destructive mt-0.5 size-4 shrink-0' />}
        <div className='grid min-w-0 flex-1 gap-1'>
          <span className='font-medium'>{x.question}</span>
          <div className='flex flex-wrap items-center gap-1.5'>
            {regressed && <StatusBadge label='Hỏng đi' tone='danger' />}
            {fixed && <StatusBadge label='Được sửa' tone='success' />}
            {x.failReasons.map((f) => (
              <StatusBadge key={f} label={REASONS[f].label} tone='warning' title={REASONS[f].hint} />
            ))}
          </div>
        </div>
        <Icons.chevronDown className={cn('text-muted-foreground mt-0.5 size-4 shrink-0 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className='grid gap-2 border-t p-3 text-sm'>
          {x.errorMessage ? (
            <p className='text-destructive'>{x.errorMessage}</p>
          ) : (
            <p className='bg-muted/40 max-h-48 overflow-y-auto rounded-md border p-2 whitespace-pre-wrap'>{x.answer || '(trống)'}</p>
          )}
          <dl className='text-muted-foreground grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-4'>
            <div>
              <dt>Độ giống đáp án</dt>
              <dd className='text-foreground tabular-nums'>{x.answerSimilarity == null ? '—' : x.answerSimilarity.toFixed(2)}</dd>
            </div>
            <div>
              <dt>Tra cứu kho</dt>
              <dd className='text-foreground tabular-nums'>
                {x.retrievalHits == null ? '—' : `${x.retrievalHits} đoạn`}
                {x.retrievalTopSimilarity != null && ` · ${x.retrievalTopSimilarity.toFixed(2)}`}
              </dd>
            </div>
            <div>
              <dt>Phản hồi</dt>
              <dd className='text-foreground'>{formatDuration(x.latencyMs)}</dd>
            </div>
          </dl>
          {x.missing.length > 0 && <p>Thiếu: <span className='font-medium'>{x.missing.join(', ')}</span></p>}
          {x.forbidden.length > 0 && <p>Có cụm cấm: <span className='font-medium'>{x.forbidden.join(', ')}</span></p>}
        </div>
      )}
    </div>
  );
}
