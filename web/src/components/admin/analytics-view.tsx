'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Section } from '@/components/admin/section';
import { StatCard } from '@/components/admin/stat-card';
import { StatusBadge } from '@/components/admin/status-badge';
import { Icons } from '@/components/icons';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { api, type AnalyticsOverview, type Collection, type Paginated } from '@/lib/api';
import { formatDuration, formatNumber, formatRelative } from '@/lib/format';
import { cn } from '@/lib/utils';

const CAUSE_LABEL: Record<string, string> = {
  no_knowledge: 'Thiếu kiến thức',
  weak_match: 'Kiến thức khớp yếu',
  bad_answer: 'Trả lời chưa tốt',
  no_retrieval: 'Không tra cứu',
  system_error: 'Lỗi hệ thống',
  unknown: 'Chưa rõ'
};

const pct = (v: number | null | undefined) => (v == null ? '—' : `${(v * 100).toFixed(v < 0.1 && v > 0 ? 1 : 0)}%`);

/** So với kỳ trước: "+12%" / "-5%". `lowerIsBetter` đảo màu cho các chỉ số mà giảm là tốt. */
function Delta({ now, before, lowerIsBetter }: { now: number; before: number; lowerIsBetter?: boolean }) {
  if (!before) return <span className='text-muted-foreground'>{now ? 'Kỳ trước chưa có' : ''}</span>;
  const d = (now - before) / before;
  if (Math.abs(d) < 0.005) return <span className='text-muted-foreground'>Không đổi so với kỳ trước</span>;
  const good = lowerIsBetter ? d < 0 : d > 0;
  return (
    <span className={good ? 'text-success' : 'text-destructive'}>
      {d > 0 ? '+' : ''}
      {(d * 100).toFixed(0)}% so với kỳ trước
    </span>
  );
}

/** Chênh lệch điểm phần trăm giữa hai tỉ lệ (vd 0.8 -> 0.85 = +5 điểm). */
function RateDelta({ now, before, lowerIsBetter }: { now: number | null; before: number | null; lowerIsBetter?: boolean }) {
  if (now == null || before == null) return null;
  const d = (now - before) * 100;
  if (Math.abs(d) < 0.5) return <span className='text-muted-foreground'>Không đổi so với kỳ trước</span>;
  const good = lowerIsBetter ? d < 0 : d > 0;
  return (
    <span className={good ? 'text-success' : 'text-destructive'}>
      {d > 0 ? '+' : ''}
      {d.toFixed(0)} điểm so với kỳ trước
    </span>
  );
}

function DailyChart({ data }: { data: AnalyticsOverview['daily'] }) {
  const max = Math.max(1, ...data.map((d) => d.messages));
  return (
    <div>
      <div className='flex h-40 items-end gap-px' role='img' aria-label='Số tin nhắn mỗi ngày'>
        {data.map((d) => (
          <div key={d.date} className='group relative flex h-full flex-1 items-end' title={`${d.date}: ${d.messages} tin nhắn, ${d.unhelpful} bị đánh giá không hữu ích, ${d.errors} lỗi`}>
            <div className='bg-primary/70 group-hover:bg-primary relative w-full rounded-t-sm' style={{ height: `${(d.messages / max) * 100}%`, minHeight: d.messages ? 2 : 0 }}>
              {d.unhelpful > 0 && <div className='bg-destructive absolute inset-x-0 bottom-0 rounded-t-sm' style={{ height: `${(d.unhelpful / d.messages) * 100}%` }} />}
            </div>
          </div>
        ))}
      </div>
      <div className='text-muted-foreground mt-1 flex justify-between text-xs'>
        <span>{data[0]?.date.slice(5)}</span>
        <span>
          Tối đa {formatNumber(max)} tin/ngày · <span className='text-destructive'>■</span> bị đánh giá không hữu ích
        </span>
        <span>{data[data.length - 1]?.date.slice(5)}</span>
      </div>
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className='text-muted-foreground text-sm'>{children}</p>;
}

/** Thống kê hoạt động chatbot. Backend tự lọc theo doanh nghiệp của người đang đăng nhập. */
export function AnalyticsView() {
  const [slug, setSlug] = useState('');
  const [days, setDays] = useState(30);
  const bots = useQuery({ queryKey: ['collections', 'all'], queryFn: () => api<Paginated<Collection>>('collections?limit=100'), select: (r) => r.data });
  const q = useQuery({
    queryKey: ['analytics', slug, days],
    queryFn: () => api<AnalyticsOverview>(`analytics/overview?days=${days}${slug ? `&slug=${encodeURIComponent(slug)}` : ''}`),
    refetchInterval: 60_000,
    placeholderData: (prev) => prev
  });
  const d = q.data;
  const t = d?.totals;
  const p = d?.previous;

  return (
    <div className='grid gap-6'>
      <div className='flex flex-wrap items-center gap-2'>
        <NativeSelect value={slug} onChange={(e) => setSlug(e.target.value)} aria-label='Chatbot' className='w-auto'>
          <NativeSelectOption value=''>Tất cả chatbot</NativeSelectOption>
          {(bots.data ?? []).map((c) => (
            <NativeSelectOption key={c.slug} value={c.slug}>
              {c.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <NativeSelect value={String(days)} onChange={(e) => setDays(Number(e.target.value))} aria-label='Khoảng thời gian' className='w-auto'>
          {[7, 30, 90].map((n) => (
            <NativeSelectOption key={n} value={String(n)}>
              {n} ngày qua
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      {q.isError && <p className='text-destructive text-sm'>{(q.error as Error).message}</p>}

      <div className='grid gap-4 sm:grid-cols-2 xl:grid-cols-4'>
        <StatCard label='Tin nhắn' icon={Icons.messages} loading={!t} value={formatNumber(t?.messages)} hint={t && p && <Delta now={t.messages} before={p.messages} />} />
        <StatCard label='Hội thoại · Người dùng' icon={Icons.user} loading={!t} value={`${formatNumber(t?.conversations)} · ${formatNumber(t?.users)}`} hint={t && p && <Delta now={t.conversations} before={p.conversations} />} />
        <StatCard
          label='Hài lòng'
          icon={Icons.thumbUp}
          tone='success'
          loading={!t}
          value={pct(t?.helpfulRate)}
          hint={t && p && (t.helpful + t.unhelpful ? <><span>{t.helpful} hữu ích · {t.unhelpful} không hữu ích. </span><RateDelta now={t.helpfulRate} before={p.helpfulRate} /></> : 'Chưa có đánh giá')}
        />
        <StatCard
          label='Chưa trả lời được'
          icon={Icons.help}
          tone={d && d.unanswered.rate != null && d.unanswered.rate > 0.2 ? 'warning' : 'neutral'}
          loading={!d}
          value={pct(d?.unanswered.rate)}
          hint={d && (d.unanswered.total ? <><span>{d.unanswered.unanswered}/{d.unanswered.total} lượt tra cứu. </span><RateDelta now={d.unanswered.rate} before={d.unansweredPrevious.rate} lowerIsBetter /></> : 'Chưa có lượt tra cứu')}
        />
        <StatCard label='Tỉ lệ lỗi' icon={Icons.warning} tone={t && t.errorRate != null && t.errorRate > 0.05 ? 'danger' : 'neutral'} loading={!t} value={pct(t?.errorRate)} hint={t && p && <>{t.errors} lỗi. <RateDelta now={t.errorRate} before={p.errorRate} lowerIsBetter /></>} />
        <StatCard label='Phản hồi TB · p95' icon={Icons.clock} loading={!t} value={`${formatDuration(t?.avgLatencyMs)} · ${formatDuration(t?.p95LatencyMs)}`} hint='Trung bình và 95% lượt nhanh hơn mức này' />
        <StatCard label='Token' icon={Icons.database} loading={!t} value={formatNumber(t?.tokens)} hint={t && p && <Delta now={t.tokens} before={p.tokens} lowerIsBetter />} />
        <StatCard label='Hàng đợi huấn luyện' icon={Icons.school} tone={d && d.training.open > 0 ? 'warning' : 'neutral'} loading={!d} value={formatNumber(d?.training.open)} hint='Câu hỏi bot trả lời chưa tốt, đang chờ xử lý' />
      </div>

      <Section title='Tin nhắn mỗi ngày' description={`${days} ngày gần nhất`}>
        {d ? <DailyChart data={d.daily} /> : <Empty>Đang tải…</Empty>}
      </Section>

      <div className='grid gap-6 xl:grid-cols-2'>
        <Section title='Câu hỏi hay gặp' description='Gộp theo nội dung câu hỏi'>
          {d?.topQuestions.length ? (
            <ol className='divide-y'>
              {d.topQuestions.map((r) => (
                <li key={r.query} className='flex items-center justify-between gap-3 py-2 text-sm'>
                  <span className='min-w-0 truncate' title={r.query}>{r.query}</span>
                  <span className='flex shrink-0 items-center gap-2 tabular-nums'>
                    {r.unhelpful > 0 && <span className='text-destructive text-xs'>{r.unhelpful} không hữu ích</span>}
                    <b>{r.count}</b>
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <Empty>Chưa có câu hỏi nào trong khoảng này.</Empty>
          )}
        </Section>

        <Section title='Cần cải thiện' description='Câu hỏi đang chờ huấn luyện, theo nguyên nhân'>
          {d?.training.byCause.length ? (
            <ul className='grid gap-2'>
              {d.training.byCause.map((c) => (
                <li key={c.cause} className='flex items-center justify-between text-sm'>
                  <span>{CAUSE_LABEL[c.cause] ?? c.cause}</span>
                  <span className='text-muted-foreground tabular-nums'>
                    {c.items} mục · hỏi {c.occurrences} lần
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Không có mục nào đang chờ. </Empty>
          )}
        </Section>

        {!slug && (
          <Section title='Theo chatbot' description='Sắp xếp theo số tin nhắn'>
            {d?.bots.length ? (
              <table className='w-full text-sm'>
                <thead className='text-muted-foreground text-left text-xs'>
                  <tr>
                    <th className='pb-2 font-medium'>Chatbot</th>
                    <th className='pb-2 text-right font-medium'>Tin nhắn</th>
                    <th className='pb-2 text-right font-medium'>Không hữu ích</th>
                    <th className='pb-2 text-right font-medium'>Lỗi</th>
                    <th className='pb-2 text-right font-medium'>Token</th>
                  </tr>
                </thead>
                <tbody className='divide-y tabular-nums'>
                  {d.bots.map((b) => (
                    <tr key={b.slug}>
                      <td className='py-1.5 pr-2'>{b.name}</td>
                      <td className='text-right'>{formatNumber(b.messages)}</td>
                      <td className={cn('text-right', b.unhelpful > 0 && 'text-destructive')}>{b.unhelpful}</td>
                      <td className={cn('text-right', b.errors > 0 && 'text-destructive')}>{b.errors}</td>
                      <td className='text-right'>{formatNumber(b.tokens)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <Empty>Chưa có hoạt động.</Empty>
            )}
          </Section>
        )}

        <Section title='Kiểm thử gần nhất' description='Tỉ lệ đạt của lần chạy xong gần nhất mỗi chatbot'>
          {d?.evaluation.length ? (
            <ul className='grid gap-2'>
              {d.evaluation.map((e) => {
                const drop = e.rate != null && e.previousRate != null && e.rate < e.previousRate - 0.005;
                return (
                  <li key={e.slug} className='flex items-center justify-between gap-3 text-sm'>
                    <span className='min-w-0 truncate'>
                      {e.name} <span className='text-muted-foreground text-xs'>· {formatRelative(e.startedAt)}</span>
                    </span>
                    <span className='flex items-center gap-2 tabular-nums'>
                      {drop && <StatusBadge label='Giảm' tone='danger' />}
                      {e.passed}/{e.total} <b>{pct(e.rate)}</b>
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <Empty>Chưa chạy kiểm thử lần nào.</Empty>
          )}
        </Section>

        {(d?.tools.length ?? 0) > 0 && (
          <Section title='Công cụ' description='Lượt gọi do chatbot thực hiện'>
            <ul className='grid gap-2'>
              {d!.tools.map((x) => (
                <li key={x.name} className='flex items-center justify-between text-sm'>
                  <span className='font-mono'>{x.name}</span>
                  <span className='text-muted-foreground tabular-nums'>
                    {x.calls} lượt · {formatDuration(x.avgLatencyMs)}
                    {x.errors > 0 && <span className='text-destructive'> · {x.errors} lỗi</span>}
                  </span>
                </li>
              ))}
            </ul>
          </Section>
        )}
      </div>
    </div>
  );
}
