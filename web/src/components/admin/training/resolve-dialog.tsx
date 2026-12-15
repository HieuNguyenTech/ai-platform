'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { FormField } from '@/components/admin/form-field';
import { StatusBadge } from '@/components/admin/status-badge';
import { ACTIONS, CAUSES, CauseBadge, RESOLUTION, STATUS } from '@/components/admin/training/meta';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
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
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Textarea } from '@/components/ui/textarea';
import {
  api,
  type Collection,
  type Paginated,
  type Source,
  type TrainingAction,
  type TrainingItem
} from '@/lib/api';
import { cn } from '@/lib/utils';
import { formatDate, formatNumber, formatRelative } from '@/lib/format';

/** Hộp thoại xử lý một câu hỏi trong hàng đợi huấn luyện: tạo FAQ, ghi nhận đã sửa, bỏ qua hoặc mở lại. */
export function ResolveDialog({
  item,
  botName,
  onClose,
  onDone
}: {
  item: TrainingItem | null;
  botName: string;
  onClose: () => void;
  onDone: () => void;
}) {
  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className='max-h-[90vh] gap-5 overflow-y-auto sm:max-w-2xl'>
        {/* key: đổi mục thì form được tạo mới, không giữ chữ đã nhập của mục trước */}
        {item && (
          <ResolveForm
            key={item.id}
            item={item}
            botName={botName}
            onClose={onClose}
            onDone={onDone}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

type Resolution = 'faq' | 'article_update' | 'ignored';

const CHOICES: { value: Resolution; title: string; description: string; confirm: string }[] = [
  {
    value: 'faq',
    title: 'Thêm câu trả lời chuẩn (FAQ)',
    description: 'Viết sẵn câu trả lời đúng. Bot sẽ dùng nó từ những lần hỏi sau',
    confirm: 'Tạo FAQ'
  },
  {
    value: 'article_update',
    title: 'Tôi đã sửa bài viết hoặc prompt',
    description: 'Chỉ đánh dấu đã xử lý, không tạo thêm gì',
    confirm: 'Đánh dấu đã xử lý'
  },
  {
    value: 'ignored',
    title: 'Bỏ qua câu hỏi này',
    description: 'Không cần xử lý, ví dụ câu hỏi ngoài phạm vi của bot',
    confirm: 'Bỏ qua câu hỏi'
  }
];

/** Cách xử lý nên chọn sẵn theo gợi ý của hệ thống. */
const defaultChoice = (a: TrainingAction): Resolution =>
  a === 'review' || a === 'add_faq' ? 'faq' : 'article_update';

const similarityText = (v: number) => (v <= 1 ? `${Math.round(v * 100)}%` : v.toFixed(2));

function ResolveForm({
  item,
  botName,
  onClose,
  onDone
}: {
  item: TrainingItem;
  botName: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const cause = CAUSES[item.cause ?? 'unknown'];
  const action = item.suggestedAction ?? 'review';
  const isOpen = item.status === 'open';
  const suggested = defaultChoice(action);
  const [choice, setChoice] = useState<Resolution>(suggested);
  const [sourceId, setSourceId] = useState('');
  const [question, setQuestion] = useState(item.query);
  const [answer, setAnswer] = useState('');
  const [category, setCategory] = useState('');
  const [note, setNote] = useState(item.note ?? '');
  // Câu vừa được sửa bằng FAQ nên trở thành case kiểm thử, để các lần đổi prompt/kiến thức sau không làm hỏng lại.
  const [addCase, setAddCase] = useState(true);

  // Chatbot chỉ đọc bài khớp luật của nó, nên chỉ cho chọn nguồn mà chatbot này đang đọc; chọn nguồn khác thì FAQ tạo xong vẫn không bao giờ được dùng.
  const bot = useQuery({
    queryKey: ['collection', item.slug],
    queryFn: () => api<Collection>(`collections/${encodeURIComponent(item.slug)}`),
    enabled: isOpen
  });
  const sources = useQuery({
    queryKey: ['sources', 'all'],
    queryFn: () => api<Paginated<Source>>('sources?limit=100'),
    select: (r) => r.data.filter((s) => s.status === 'active'),
    enabled: isOpen
  });
  const rules = bot.data?.rules;
  const readable = (sources.data ?? []).filter(
    (s) => !rules?.sourceIds?.length || rules.sourceIds.includes(s.sourceId)
  );
  const categories = rules?.categories ?? [];
  // Chỉ có một nguồn hợp lệ thì chọn sẵn.
  const effectiveSource = sourceId || (readable.length === 1 ? readable[0].sourceId : '');
  const ready = !bot.isLoading && !sources.isLoading;

  const finish = (message: string) => {
    toast.success(message);
    onDone();
    onClose();
  };
  const resolve = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api<{ ref?: { adjusted?: string[] } | null }>(`training/items/${item.id}/resolve`, {
        method: 'POST',
        body
      }),
    onSuccess: async (r, v) => {
      if (v.resolution === 'faq' && addCase) {
        try {
          await api('evaluation/cases', {
            method: 'POST',
            body: {
              slug: item.slug,
              question: String(v.question),
              expectedAnswer: String(v.answer),
              trainingItemId: item.id
            }
          });
          qc.invalidateQueries({ queryKey: ['evaluation'] });
        } catch (e) {
          // FAQ đã tạo xong; chỉ báo riêng việc thêm case thất bại.
          toast.error(`Đã tạo FAQ nhưng không thêm được vào bộ kiểm thử: ${(e as Error).message}`);
        }
      }
      finish(
        v.resolution === 'faq'
          ? `Đã tạo bài FAQ, bot dùng được sau vài giây khi xử lý xong${r.ref?.adjusted?.length ? `. Đã chỉnh theo luật của bot: ${r.ref.adjusted.join('; ')}` : ''}${addCase ? '. Đã thêm vào bộ kiểm thử' : ''}`
          : v.resolution === 'ignored'
            ? 'Đã bỏ qua'
            : 'Đã ghi nhận'
      );
    },
    onError: (e: Error) => toast.error(e.message)
  });
  const reopen = useMutation({
    mutationFn: () => api(`training/items/${item.id}/reopen`, { method: 'POST', body: {} }),
    onSuccess: () => finish('Đã mở lại mục này'),
    onError: (e: Error) => toast.error(e.message)
  });

  const hits = item.evidence?.hits;
  const sim = item.evidence?.topSimilarity;
  const evidence =
    hits == null
      ? 'Không có log tra cứu của câu hỏi này'
      : hits === 0
        ? 'Kho dữ liệu không có đoạn nào liên quan'
        : `Tìm thấy ${hits} đoạn liên quan${sim != null ? `, độ khớp cao nhất ${similarityText(sim)}` : ''}`;

  const faqReady = !!effectiveSource && answer.trim().length > 0;
  const blocked = choice === 'faq' && !faqReady;
  const current = CHOICES.find((c) => c.value === choice)!;
  const submit = () =>
    resolve.mutate(
      choice === 'faq'
        ? {
            resolution: 'faq',
            sourceId: effectiveSource,
            question: question.trim(),
            answer: answer.trim(),
            category:
              (categories.length ? category || categories[0] : category.trim()) || undefined,
            note
          }
        : { resolution: choice, note }
    );

  return (
    <>
      <DialogHeader>
        <DialogDescription>
          {botName} · hỏi {formatNumber(item.occurrences)} lần · lần cuối{' '}
          {formatRelative(item.lastSeenAt)}
        </DialogDescription>
        <DialogTitle className='pr-6 text-lg leading-snug'>{item.query}</DialogTitle>
      </DialogHeader>

      <section className='grid gap-3'>
        <h3 className='text-sm font-medium'>Vì sao câu này cần xử lý</h3>
        <div className='bg-muted/40 grid gap-2 rounded-lg border p-3 text-sm'>
          <div className='flex flex-wrap items-center gap-2'>
            <CauseBadge cause={item.cause} />
            <span className='text-muted-foreground text-xs'>{evidence}</span>
          </div>
          <p>{cause.hint}</p>
          <p className='text-muted-foreground'>
            <span className='text-foreground font-medium'>Gợi ý:</span> {ACTIONS[action]}
          </p>
        </div>
        {item.payload?.answer && (
          <FormField label='Bot đã trả lời'>
            <p className='bg-muted/40 max-h-32 overflow-y-auto rounded-lg border p-3 text-sm whitespace-pre-wrap'>
              {item.payload.answer}
            </p>
            {item.payload.verdictReason && (
              <p className='text-muted-foreground mt-1.5 text-xs'>Model nhận định: {item.payload.verdictReason}</p>
            )}
          </FormField>
        )}
        {item.payload?.error && (
          <FormField label='Lỗi'>
            <p className='text-destructive bg-destructive-soft rounded-lg p-3 text-sm'>
              {item.payload.error}
            </p>
          </FormField>
        )}
      </section>

      {isOpen ? (
        <section className='grid gap-3'>
          <h3 className='text-sm font-medium'>Bạn muốn làm gì?</h3>
          <RadioGroup
            value={choice}
            onValueChange={(v) => setChoice(v as Resolution)}
            aria-label='Cách xử lý'
          >
            {CHOICES.map((c) => (
              <label
                key={c.value}
                htmlFor={`tr-choice-${c.value}`}
                className={cn(
                  'hover:bg-muted/40 flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors',
                  choice === c.value && 'border-foreground/40 bg-muted/50'
                )}
              >
                <RadioGroupItem id={`tr-choice-${c.value}`} value={c.value} className='mt-0.5' />
                <span className='grid gap-0.5'>
                  <span className='text-sm font-medium'>
                    {c.title}
                    {c.value === suggested && (
                      <span className='text-muted-foreground ml-2 text-xs font-normal'>
                        Đề xuất
                      </span>
                    )}
                  </span>
                  <span className='text-muted-foreground text-xs'>{c.description}</span>
                </span>
              </label>
            ))}
          </RadioGroup>

          {choice === 'faq' && (
            <div className='grid gap-3 rounded-lg border p-4'>
              <FormField
                label='Lưu bài FAQ vào nguồn'
                htmlFor='tr-src'
                hint={
                  !ready
                    ? 'Đang tải luật của chatbot'
                    : readable.length
                      ? `Chỉ hiện các nguồn mà ${botName} đang đọc, để bot dùng được bài này`
                      : undefined
                }
              >
                <NativeSelect
                  id='tr-src'
                  value={effectiveSource}
                  onChange={(e) => setSourceId(e.target.value)}
                  disabled={!ready || !readable.length}
                >
                  <NativeSelectOption value=''>Chọn nguồn</NativeSelectOption>
                  {readable.map((s) => (
                    <NativeSelectOption key={s.sourceId} value={s.sourceId}>
                      {s.name}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </FormField>
              {ready && !readable.length && (
                <p className='text-destructive bg-destructive-soft rounded-lg p-3 text-sm'>
                  {botName} chưa đọc nguồn nào đang hoạt động, nên bài FAQ sẽ không được dùng. Hãy
                  thêm nguồn cho chatbot ở trang Chatbot, tab Dữ liệu.
                </p>
              )}
              <FormField label='Câu hỏi' htmlFor='tr-q'>
                <Input id='tr-q' value={question} onChange={(e) => setQuestion(e.target.value)} />
              </FormField>
              <FormField label='Câu trả lời chuẩn' htmlFor='tr-a'>
                <Textarea
                  id='tr-a'
                  rows={5}
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                  placeholder='Nội dung bot nên trả lời'
                />
              </FormField>
              {categories.length ? (
                <FormField
                  label='Danh mục'
                  htmlFor='tr-c'
                  hint={`${botName} chỉ đọc các danh mục này`}
                >
                  <NativeSelect
                    id='tr-c'
                    value={category || categories[0]}
                    onChange={(e) => setCategory(e.target.value)}
                  >
                    {categories.map((c) => (
                      <NativeSelectOption key={c} value={c}>
                        {c}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </FormField>
              ) : (
                <FormField label='Danh mục' htmlFor='tr-c' optional>
                  <Input id='tr-c' value={category} onChange={(e) => setCategory(e.target.value)} />
                </FormField>
              )}
              <label htmlFor='tr-case' className='flex items-center gap-2 text-sm'>
                <Checkbox
                  id='tr-case'
                  checked={addCase}
                  onCheckedChange={(v) => setAddCase(v === true)}
                />
                Dùng câu trả lời này làm đáp án mong đợi trong bộ kiểm thử
              </label>
            </div>
          )}

          <FormField label='Ghi chú' htmlFor='tr-note' optional>
            <Input id='tr-note' value={note} onChange={(e) => setNote(e.target.value)} />
          </FormField>
        </section>
      ) : (
        <section className='grid gap-3'>
          <h3 className='text-sm font-medium'>Đã xử lý như thế nào</h3>
          <div className='bg-muted/40 grid gap-2 rounded-lg border p-3 text-sm'>
            <div className='flex flex-wrap items-center gap-2'>
              <StatusBadge label={STATUS[item.status].label} tone={STATUS[item.status].tone} />
              {item.resolution && (
                <span className='font-medium'>{RESOLUTION[item.resolution]}</span>
              )}
              {item.resolvedAt && (
                <span className='text-muted-foreground text-xs'>{formatDate(item.resolvedAt)}</span>
              )}
            </div>
            <p className='text-muted-foreground'>
              {item.note ? `Ghi chú: ${item.note}` : 'Không có ghi chú'}
            </p>
          </div>
          {item.resolution === 'faq' && item.resolutionRef && (
            <div className='grid gap-3 rounded-lg border p-4 text-sm'>
              {item.resolutionRef.question && (
                <FormField label='Câu hỏi đã dạy'>
                  <p>{item.resolutionRef.question}</p>
                </FormField>
              )}
              {item.resolutionRef.answer ? (
                <FormField label='Câu trả lời đã dạy'>
                  <p className='max-h-40 overflow-y-auto whitespace-pre-wrap'>
                    {item.resolutionRef.answer}
                  </p>
                </FormField>
              ) : (
                <p className='text-muted-foreground'>
                  Bài FAQ này được tạo trước khi hệ thống lưu nội dung câu trả lời, hãy xem trong
                  danh sách tài liệu của nguồn
                </p>
              )}
              {item.resolutionRef.sourceId && (
                <p className='text-muted-foreground text-xs'>
                  Lưu trong nguồn{' '}
                  <Link
                    href={`/dashboard/sources/${encodeURIComponent(item.resolutionRef.sourceId)}?kind=faq`}
                    className='text-foreground underline underline-offset-4'
                  >
                    {item.resolutionRef.sourceId}
                  </Link>
                  {item.resolutionRef.adjusted?.length
                    ? `. Đã chỉnh theo luật của bot: ${item.resolutionRef.adjusted.join('; ')}`
                    : ''}
                </p>
              )}
            </div>
          )}
        </section>
      )}

      <DialogFooter className='items-center gap-2 sm:justify-between'>
        {isOpen ? (
          <>
            <span className='text-muted-foreground text-xs'>
              {blocked ? 'Chọn nguồn và nhập câu trả lời để tạo FAQ' : ''}
            </span>
            <div className='flex gap-2'>
              <Button variant='ghost' onClick={onClose}>
                Đóng
              </Button>
              <LoadingButton loading={resolve.isPending} disabled={blocked} onClick={submit}>
                {current.confirm}
              </LoadingButton>
            </div>
          </>
        ) : (
          <>
            <span />
            <div className='flex gap-2'>
              <Button variant='ghost' onClick={onClose}>
                Đóng
              </Button>
              <LoadingButton
                variant='outline'
                loading={reopen.isPending}
                onClick={() => reopen.mutate()}
              >
                Mở lại để xử lý
              </LoadingButton>
            </div>
          </>
        )}
      </DialogFooter>
    </>
  );
}
