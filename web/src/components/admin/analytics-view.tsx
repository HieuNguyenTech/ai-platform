'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import { Section } from '@/components/admin/section';
import { StatCard } from '@/components/admin/stat-card';
import { StatusBadge } from '@/components/admin/status-badge';
import { SegmentBar } from '@/components/admin/segment-bar';
import { Icons } from '@/components/icons';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { api, type AnalyticsOverview, type Collection, type Paginated } from '@/lib/api';
import { formatDuration, formatNumber, formatRelative } from '@/lib/format';
import { TONE_SOFT } from '@/lib/tone';
import { cn } from '@/lib/utils';

export const CAUSE_LABEL: Record<string, string> = {
  no_knowledge: 'Thiếu kiến thức',
  weak_match: 'Kiến thức khớp yếu',
  bad_answer: 'Trả lời chưa tốt',
  no_retrieval: 'Không tra cứu',
  system_error: 'Lỗi hệ thống',
  unknown: 'Chưa rõ'
};

const pct = (v: number | null | undefined) =>
  v == null ? '—' : `${(v * 100).toFixed(v < 0.1 && v > 0 ? 1 : 0)}%`;

/** So với kỳ trước: "+12%" / "-5%". `lowerIsBetter` đảo màu cho các chỉ số mà giảm là tốt. */
export function Delta({
  now,
  before,
  lowerIsBetter
}: {
  now: number;
  before: number;
  lowerIsBetter?: boolean;
}) {
  if (!before)
    return <span className='text-muted-foreground'>{now ? 'Kỳ trước chưa có' : ''}</span>;
  const d = (now - before) / before;
  if (Math.abs(d) < 0.005)
    return <span className='text-muted-foreground'>Không đổi so với kỳ trước</span>;
  const good = lowerIsBetter ? d < 0 : d > 0;
  return (
    <span className={good ? 'text-success' : 'text-destructive'}>
      {d > 0 ? '+' : ''}
      {(d * 100).toFixed(0)}% so với kỳ trước
    </span>
  );
}

/** Chênh lệch điểm phần trăm giữa hai tỉ lệ (vd 0.8 -> 0.85 = +5 điểm). */
function RateDelta({
  now,
  before,
  lowerIsBetter
}: {
  now: number | null;
  before: number | null;
  lowerIsBetter?: boolean;
}) {
  if (now == null || before == null) return null;
  const d = (now - before) * 100;
  if (Math.abs(d) < 0.5)
    return <span className='text-muted-foreground'>Không đổi so với kỳ trước</span>;
  const good = lowerIsBetter ? d < 0 : d > 0;
  return (
    <span className={good ? 'text-success' : 'text-destructive'}>
      {d > 0 ? '+' : ''}
      {d.toFixed(0)} điểm so với kỳ trước
    </span>
  );
}

const METRICS = [
  { key: 'messages', label: 'Tin nhắn', color: 'var(--primary)' },
  { key: 'conversations', label: 'Hội thoại', color: 'var(--primary)' },
  { key: 'unhelpful', label: 'Không hữu ích', color: 'var(--destructive)' },
  { key: 'errors', label: 'Lỗi', color: 'var(--destructive)' },
  { key: 'tokens', label: 'Token', color: 'var(--primary)' }
] as const;

type MetricKey = (typeof METRICS)[number]['key'];

const shortDate = (v: string) => `${v.slice(8, 10)}/${v.slice(5, 7)}`;

/** Mỗi lần chỉ vẽ một chỉ số để giá trị nhỏ (lỗi, không hữu ích) không bị chìm dưới tổng tin nhắn. */
export function DailyChart({ data, metric }: { data: AnalyticsOverview['daily']; metric: MetricKey }) {
  const m = METRICS.find((x) => x.key === metric)!;
  if (!data.some((d) => d[metric] > 0)) {
    return (
      <div className='text-muted-foreground flex h-64 items-center justify-center text-sm'>
        Không có dữ liệu "{m.label}" trong khoảng này.
      </div>
    );
  }
  return (
    <ChartContainer
      config={{ [metric]: { label: m.label, color: m.color } }}
      className='aspect-auto h-64 w-full'
    >
      <BarChart data={data} margin={{ left: 0, right: 0, top: 8 }} accessibilityLayer>
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey='date'
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          minTickGap={24}
          tickFormatter={shortDate}
        />
        <YAxis
          width={48}
          tickLine={false}
          axisLine={false}
          allowDecimals={false}
          tickFormatter={(v: number) => v.toLocaleString('vi-VN', { notation: 'compact' })}
        />
        <ChartTooltip
          content={
            <ChartTooltipContent
              labelFormatter={(_, payload) => shortDate(String(payload?.[0]?.payload?.date ?? ''))}
            />
          }
        />
        <Bar
          dataKey={metric}
          fill={`var(--color-${metric})`}
          radius={[4, 4, 0, 0]}
          maxBarSize={32}
        />
      </BarChart>
    </ChartContainer>
  );
}

/** Dòng xếp hạng: nhãn, số, và thanh so sánh với dòng lớn nhất. */
function RankRow({
  label,
  value,
  extra
}: {
  label: string;
  value: number;
  extra?: React.ReactNode;
}) {
  return (
    <li className='flex items-center justify-between gap-4 rounded-lg border bg-card px-3 py-2.5 text-sm'>
      <span className='min-w-0' title={label}>
        <span className='line-clamp-2'>{label}</span>
      </span>
      <span className='flex shrink-0 items-baseline gap-2 tabular-nums'>
        {extra}
        <b className='text-base font-semibold'>{formatNumber(value)}</b>
      </span>
    </li>
  );
}

/** Những việc cần xử lý ngay, mỗi mục dẫn tới trang giải quyết được nó. */
export function Attention({ data, slug }: { data: AnalyticsOverview; slug: string }) {
  const query = slug ? `?slug=${encodeURIComponent(slug)}` : '';
  const dropped = data.evaluation.filter(
    (e) => e.rate != null && e.previousRate != null && e.rate < e.previousRate - 0.005
  );
  const items = [
    data.totals.errorRate != null &&
      data.totals.errorRate > 0.05 && {
        tone: 'danger' as const,
        text: `Tỉ lệ lỗi ${pct(data.totals.errorRate)} (${data.totals.errors} lỗi)`,
        href: '',
        cta: ''
      },
    data.unanswered.rate != null &&
      data.unanswered.rate > 0.2 && {
        tone: 'warning' as const,
        text: `${pct(data.unanswered.rate)} lượt tra cứu chưa trả lời được`,
        href: '/dashboard/unanswered',
        cta: 'Xem câu hỏi'
      },
    data.training.open > 0 && {
      tone: 'warning' as const,
      text: `${formatNumber(data.training.open)} câu hỏi đang chờ huấn luyện`,
      href: `/dashboard/training${query}`,
      cta: 'Xử lý'
    },
    dropped.length > 0 && {
      tone: 'danger' as const,
      text: `Kết quả kiểm thử giảm: ${dropped.map((e) => e.name).join(', ')}`,
      href: '/dashboard/evaluation',
      cta: 'Xem kiểm thử'
    }
  ].filter((x) => !!x);
  if (!items.length) return null;
  return (
    <ul className='grid gap-2 lg:grid-cols-2' aria-label='Cần chú ý'>
      {items.map((x) => (
        <li
          key={x.text}
          className={cn(
            'flex items-center justify-between gap-3 rounded-[var(--console-radius-card)] px-4 py-3 text-sm',
            TONE_SOFT[x.tone]
          )}
        >
          <span className='flex min-w-0 items-center gap-2'>
            <Icons.warning className='size-4 shrink-0' />
            {x.text}
          </span>
          {x.href && (
            <Link
              href={x.href}
              className='text-foreground flex shrink-0 items-center gap-1 font-medium hover:underline'
            >
              {x.cta}
              <Icons.arrowRight className='size-3.5' />
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className='text-muted-foreground text-sm'>{children}</p>;
}

/** Thống kê hoạt động chatbot. Backend tự lọc theo doanh nghiệp của người đang đăng nhập. */
export function AnalyticsView() {
  const [slug, setSlug] = useState('');
  const [days, setDays] = useState(30);
  const [metric, setMetric] = useState<MetricKey>('messages');
  const bots = useQuery({
    queryKey: ['collections', 'all'],
    queryFn: () => api<Paginated<Collection>>('collections?limit=100'),
    select: (r) => r.data
  });
  const q = useQuery({
    queryKey: ['analytics', slug, days],
    queryFn: () =>
      api<AnalyticsOverview>(
        `analytics/overview?days=${days}${slug ? `&slug=${encodeURIComponent(slug)}` : ''}`
      ),
    refetchInterval: 60_000,
    placeholderData: (prev) => prev
  });
  const d = q.data;
  const t = d?.totals;
  const p = d?.previous;

  return (
    <div className='grid gap-6'>
      <div className='flex flex-wrap items-center gap-2'>
        <NativeSelect
          value={slug}
          onChange={(e) => setSlug(e.target.value)}
          aria-label='Chatbot'
          className='w-auto'
        >
          <NativeSelectOption value=''>Tất cả chatbot</NativeSelectOption>
          {(bots.data ?? []).map((c) => (
            <NativeSelectOption key={c.slug} value={c.slug}>
              {c.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {slug && (
          <button
            type='button'
            className='text-muted-foreground hover:text-foreground text-sm underline-offset-4 hover:underline'
            onClick={() => setSlug('')}
          >
            Bỏ lọc chatbot
          </button>
        )}
        <ToggleGroup
          variant='outline'
          spacing={0}
          value={[String(days)]}
          onValueChange={(v) => v[0] && setDays(Number(v[0]))}
          aria-label='Khoảng thời gian'
        >
          {[7, 30, 90].map((n) => (
            <ToggleGroupItem key={n} value={String(n)}>
              {n} ngày
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      {q.isError && <p className='text-destructive text-sm'>{(q.error as Error).message}</p>}

      {d && <Attention data={d} slug={slug} />}

      <div className='grid gap-4 sm:grid-cols-2 xl:grid-cols-4'>
        <StatCard
          label='Tin nhắn'
          loading={!t}
          value={formatNumber(t?.messages)}
          hint={t && p && <Delta now={t.messages} before={p.messages} />}
        />
        <StatCard
          label='Hội thoại'
          loading={!t}
          value={formatNumber(t?.conversations)}
          hint={
            t &&
            p && (
              <>
                {formatNumber(t.users)} người dùng ·{' '}
                <Delta now={t.conversations} before={p.conversations} />
              </>
            )
          }
        />
        <StatCard
          label='Hài lòng'
          loading={!t}
          value={pct(t?.helpfulRate)}
          hint={
            t &&
            p &&
            (t.helpful + t.unhelpful ? (
              <>
                {t.helpful} hữu ích · {t.unhelpful} không.{' '}
                <RateDelta now={t.helpfulRate} before={p.helpfulRate} />
              </>
            ) : (
              'Chưa có đánh giá'
            ))
          }
        >
          {t && (
            <SegmentBar
              className='my-1'
              segments={[
                { label: 'Hữu ích', value: t.helpful, color: 'bg-success' },
                { label: 'Không hữu ích', value: t.unhelpful, color: 'bg-destructive' }
              ]}
            />
          )}
        </StatCard>
        <StatCard
          label='Chưa trả lời được'
          tone={d && d.unanswered.rate != null && d.unanswered.rate > 0.2 ? 'warning' : 'neutral'}
          loading={!d}
          value={pct(d?.unanswered.rate)}
          hint={
            d &&
            (d.unanswered.total ? (
              <>
                {d.unanswered.unanswered}/{d.unanswered.total} lượt tra cứu.{' '}
                <RateDelta
                  now={d.unanswered.rate}
                  before={d.unansweredPrevious.rate}
                  lowerIsBetter
                />
              </>
            ) : (
              'Chưa có lượt tra cứu'
            ))
          }
        >
          {d && (
            <SegmentBar
              className='my-1'
              total={d.unanswered.total}
              segments={[
                { label: 'Chưa trả lời được', value: d.unanswered.unanswered, color: 'bg-warning' }
              ]}
            />
          )}
        </StatCard>
      </div>

      {/* Chỉ số vận hành: ít xem hơn nên gom vào một dải gọn. */}
      <dl className='bg-card grid grid-cols-2 gap-4 rounded-[var(--console-radius-card)] border px-5 py-4 xl:grid-cols-4'>
        {[
          {
            label: 'Tỉ lệ lỗi',
            value: pct(t?.errorRate),
            hint: t && p && (
              <>
                {t.errors} lỗi. <RateDelta now={t.errorRate} before={p.errorRate} lowerIsBetter />
              </>
            )
          },
          {
            label: 'Phản hồi trung bình',
            value: formatDuration(t?.avgLatencyMs),
            hint: t && <>95% lượt dưới {formatDuration(t.p95LatencyMs)}</>
          },
          {
            label: 'Token',
            value: formatNumber(t?.tokens),
            hint: t && p && <Delta now={t.tokens} before={p.tokens} lowerIsBetter />
          },
          {
            label: 'Chờ huấn luyện',
            value: formatNumber(d?.training.open),
            hint: 'Câu trả lời chưa tốt'
          }
        ].map((x) => (
          <div key={x.label} className='min-w-0'>
            <dt className='text-muted-foreground text-xs'>{x.label}</dt>
            <dd className='text-lg font-medium tabular-nums'>{x.value}</dd>
            <dd className='text-muted-foreground text-xs'>{x.hint}</dd>
          </div>
        ))}
      </dl>

      <Section
        title='Xu hướng theo ngày'
        description={`${days} ngày gần nhất`}
        action={
          <ToggleGroup
            variant='outline'
            size='sm'
            spacing={0}
            value={[metric]}
            onValueChange={(v) => v[0] && setMetric(v[0] as MetricKey)}
            aria-label='Chỉ số hiển thị'
            className='flex-wrap'
          >
            {METRICS.map((m) => (
              <ToggleGroupItem key={m.key} value={m.key}>
                {m.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        }
      >
        {d ? <DailyChart data={d.daily} metric={metric} /> : <Empty>Đang tải…</Empty>}
      </Section>

      <div className='flex items-center justify-between gap-3'>
        <p className='text-muted-foreground text-sm'>Quản lý và cập nhật các câu hỏi gợi ý cho chatbot.</p>
        <Link href='/dashboard/questions' className='shrink-0 text-sm font-medium hover:underline'>
          Quản lý câu hỏi gợi ý <Icons.arrowRight className='ml-1 inline-block size-3.5' />
        </Link>
      </div>

      <div className='grid gap-6 xl:grid-cols-2'>
        <Section title='Câu hỏi hay gặp' description='Gộp theo nội dung câu hỏi'>
          {d?.topQuestions.length ? (
            <ol className='grid gap-3'>
              {d.topQuestions.map((r) => (
                <RankRow
                  key={r.query}
                  label={r.query}
                  value={r.count}
                  extra={
                    r.unhelpful > 0 && (
                      <span className='text-destructive text-xs'>{r.unhelpful} không hữu ích</span>
                    )
                  }
                />
              ))}
            </ol>
          ) : (
            <Empty>Chưa có câu hỏi nào trong khoảng này.</Empty>
          )}
        </Section>

        <Section title='Cần cải thiện' description='Câu hỏi đang chờ huấn luyện, theo nguyên nhân'>
          {d?.training.byCause.length ? (
            <ul className='grid gap-3'>
              {d.training.byCause.map((c) => (
                <RankRow
                  key={c.cause}
                  label={CAUSE_LABEL[c.cause] ?? c.cause}
                  value={c.items}
                  extra={
                    <span className='text-muted-foreground text-xs'>hỏi {c.occurrences} lần</span>
                  }
                />
              ))}
            </ul>
          ) : (
            <Empty>Không có mục nào đang chờ. </Empty>
          )}
        </Section>

        {!slug && (
          <Section
            title='Theo chatbot'
            description='Bấm tên chatbot để lọc cả trang'
            className='xl:col-span-2'
          >
            {d?.bots.length ? (
              <div className='overflow-x-auto'>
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
                        <td className='py-1.5 pr-2'>
                          <button
                            type='button'
                            className='cursor-pointer text-left font-medium hover:underline'
                            onClick={() => setSlug(b.slug)}
                          >
                            {b.name}
                          </button>
                        </td>
                        <td className='text-right'>{formatNumber(b.messages)}</td>
                        <td className={cn('text-right', b.unhelpful > 0 && 'text-destructive')}>
                          {b.unhelpful}
                        </td>
                        <td className={cn('text-right', b.errors > 0 && 'text-destructive')}>
                          {b.errors}
                        </td>
                        <td className='text-right'>{formatNumber(b.tokens)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty>Chưa có hoạt động.</Empty>
            )}
          </Section>
        )}

        <Section
          title='Kiểm thử gần nhất'
          description='Tỉ lệ đạt của lần chạy xong gần nhất mỗi chatbot'
        >
          {d?.evaluation.length ? (
            <ul className='grid gap-2'>
              {d.evaluation.map((e) => {
                const drop =
                  e.rate != null && e.previousRate != null && e.rate < e.previousRate - 0.005;
                return (
                  <li key={e.slug} className='flex items-center justify-between gap-3 text-sm'>
                    <span className='min-w-0 truncate'>
                      {e.name}{' '}
                      <span className='text-muted-foreground text-xs'>
                        · {formatRelative(e.startedAt)}
                      </span>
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
