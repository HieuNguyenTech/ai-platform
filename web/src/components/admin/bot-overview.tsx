'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import { Attention, CAUSE_LABEL, DailyChart, Delta } from '@/components/admin/analytics-view';
import { Section } from '@/components/admin/section';
import { SegmentBar } from '@/components/admin/segment-bar';
import { StatCard } from '@/components/admin/stat-card';
import { Button } from '@/components/ui/button';
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent
} from '@/components/ui/chart';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { api, type AnalyticsOverview } from '@/lib/api';
import { formatDuration, formatNumber } from '@/lib/format';

const shortDate = (v: string) => `${v.slice(8, 10)}/${v.slice(5, 7)}`;

/** Mỗi ngày một cột: phần trả lời được và phần lỗi xếp chồng, tổng cột là số câu hỏi. */
function AnswerChart({ data }: { data: AnalyticsOverview['daily'] }) {
  if (!data.some((d) => d.messages > 0)) {
    return (
      <div className='text-muted-foreground flex h-64 items-center justify-center text-sm'>
        Chưa có câu hỏi nào trong khoảng này.
      </div>
    );
  }
  return (
    <ChartContainer
      config={{
        answered: { label: 'Đã trả lời', color: 'var(--primary)' },
        errors: { label: 'Lỗi', color: 'var(--destructive)' }
      }}
      className='aspect-auto h-64 w-full'
    >
      <BarChart
        data={data.map((d) => ({ date: d.date, answered: d.messages - d.errors, errors: d.errors }))}
        margin={{ left: 0, right: 0, top: 8 }}
        accessibilityLayer
      >
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey='date'
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          minTickGap={24}
          tickFormatter={shortDate}
        />
        <YAxis width={40} tickLine={false} axisLine={false} allowDecimals={false} />
        <ChartTooltip
          content={
            <ChartTooltipContent
              labelFormatter={(_, payload) => shortDate(String(payload?.[0]?.payload?.date ?? ''))}
            />
          }
        />
        <ChartLegend content={<ChartLegendContent />} />
        <Bar dataKey='answered' stackId='a' fill='var(--color-answered)' maxBarSize={32} />
        <Bar
          dataKey='errors'
          stackId='a'
          fill='var(--color-errors)'
          radius={[4, 4, 0, 0]}
          maxBarSize={32}
        />
      </BarChart>
    </ChartContainer>
  );
}

/** Trang chủ của tài khoản doanh nghiệp: mỗi ngày bot trả lời ra sao và tốn bao nhiêu token. */
export function BotOverview() {
  const [days, setDays] = useState(30);
  const q = useQuery({
    queryKey: ['analytics', '', days],
    queryFn: () => api<AnalyticsOverview>(`analytics/overview?days=${days}`),
    refetchInterval: 60_000,
    placeholderData: (prev) => prev
  });
  const d = q.data;
  const t = d?.totals;
  const p = d?.previous;
  const rated = t ? t.helpful + t.unhelpful : 0;
  const bots = (d?.bots ?? []).toSorted((a, b) => b.tokens - a.tokens);
  const causes = d?.training.byCause ?? [];
  const maxCause = Math.max(0, ...causes.map((c) => c.occurrences));

  return (
    <div className='grid gap-6'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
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
        <Button variant='outline' nativeButton={false} render={<Link href='/dashboard/analytics' />}>
          Xem thống kê chi tiết
        </Button>
      </div>
      {q.isError && <p className='text-destructive text-sm'>{(q.error as Error).message}</p>}

      {d && <Attention data={d} slug='' />}

      <div className='grid gap-4 sm:grid-cols-2 xl:grid-cols-4'>
        <StatCard
          label='Câu hỏi bot nhận'
          loading={!t}
          value={formatNumber(t?.messages)}
          hint={
            t &&
            p && (
              <>
                {formatNumber(t.errors)} lỗi · <Delta now={t.messages} before={p.messages} />
              </>
            )
          }
        />
        <StatCard
          label='Hài lòng'
          loading={!t}
          value={t?.helpfulRate == null ? '—' : `${Math.round(t.helpfulRate * 100)}%`}
          hint={t && (rated ? `${t.helpful} hữu ích · ${t.unhelpful} không` : 'Chưa có đánh giá')}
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
          label='Token đã dùng'
          loading={!t}
          value={formatNumber(t?.tokens)}
          hint={
            t &&
            p &&
            (t.messages ? (
              <>
                {formatNumber(Math.round(t.tokens / t.messages))}/câu ·{' '}
                <Delta now={t.tokens} before={p.tokens} lowerIsBetter />
              </>
            ) : (
              'Chưa có câu hỏi'
            ))
          }
        />
        <StatCard
          label='Phản hồi trung bình'
          loading={!t}
          value={formatDuration(t?.avgLatencyMs)}
          hint='Thời gian bot trả lời'
        />
      </div>

      <div className='grid gap-6 xl:grid-cols-2'>
        <Section title='Câu hỏi mỗi ngày' description={`${days} ngày gần nhất`}>
          {d && <AnswerChart data={d.daily} />}
        </Section>
        <Section title='Token mỗi ngày' description={`${days} ngày gần nhất`}>
          {d && <DailyChart data={d.daily} metric='tokens' />}
        </Section>
        <Section title='Hội thoại mỗi ngày' description='Số cuộc trò chuyện có tin nhắn'>
          {d && <DailyChart data={d.daily} metric='conversations' />}
        </Section>
        <Section title='Đánh giá không hữu ích mỗi ngày' description='Ngày tăng cao cần xem lại'>
          {d && <DailyChart data={d.daily} metric='unhelpful' />}
        </Section>
      </div>

      <Section title='Vì sao bot trả lời chưa tốt' description='Số lần hỏi của các câu đang chờ huấn luyện'>
        {causes.length ? (
          <ul className='grid gap-3 text-sm'>
            {causes.map((c) => (
              <li key={c.cause} className='grid gap-1.5'>
                <div className='flex justify-between gap-4'>
                  <span>{CAUSE_LABEL[c.cause] ?? c.cause}</span>
                  <span className='font-medium tabular-nums'>{formatNumber(c.occurrences)}</span>
                </div>
                <SegmentBar
                  total={maxCause}
                  segments={[{ label: 'Số lần hỏi', value: c.occurrences, color: 'bg-primary' }]}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className='text-muted-foreground text-sm'>Không có câu nào đang chờ.</p>
        )}
      </Section>

      <Section title='Chatbot nào tốn nhiều token nhất'>
        {bots.length ? (
          <ul className='grid gap-3 text-sm'>
            {bots.map((b) => (
              <li key={b.slug} className='grid gap-1.5'>
                <div className='flex flex-wrap justify-between gap-x-4'>
                  <span className='font-medium'>{b.name}</span>
                  <span className='text-muted-foreground tabular-nums'>
                    {formatNumber(b.messages)} câu hỏi · {formatNumber(b.tokens)} token
                  </span>
                </div>
                <SegmentBar
                  total={bots[0].tokens}
                  segments={[{ label: 'Token', value: b.tokens, color: 'bg-primary' }]}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className='text-muted-foreground text-sm'>Chưa có hoạt động.</p>
        )}
      </Section>
    </div>
  );
}
