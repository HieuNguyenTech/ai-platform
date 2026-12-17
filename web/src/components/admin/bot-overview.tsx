'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { Bar, CartesianGrid, ComposedChart, Line, Pie, PieChart, XAxis, YAxis } from 'recharts';
import { Attention, CAUSE_LABEL, Delta } from '@/components/admin/analytics-view';
import { Section } from '@/components/admin/section';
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

type Series = { key: string; label: string; color: string; type: 'bar' | 'line' };

/** Cột chồng kết hợp đường, chung một trục vì mọi chuỗi cùng đơn vị. */
function ComboChart({ data, series }: { data: Record<string, unknown>[]; series: Series[] }) {
  if (!data.some((d) => series.some((x) => Number(d[x.key]) > 0))) {
    return <NoData className='h-72' />;
  }
  const lastBar = series.findLast((x) => x.type === 'bar')?.key;
  return (
    <ChartContainer
      config={Object.fromEntries(series.map((x) => [x.key, { label: x.label, color: x.color }]))}
      className='aspect-auto h-72 w-full'
    >
      <ComposedChart data={data} margin={{ left: 0, right: 0, top: 8 }} accessibilityLayer>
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
        <ChartLegend content={<ChartLegendContent />} />
        {series.map((x) =>
          x.type === 'bar' ? (
            <Bar
              key={x.key}
              dataKey={x.key}
              stackId='a'
              fill={`var(--color-${x.key})`}
              radius={x.key === lastBar ? [4, 4, 0, 0] : 0}
              maxBarSize={32}
            />
          ) : (
            <Line
              key={x.key}
              dataKey={x.key}
              stroke={`var(--color-${x.key})`}
              strokeWidth={2}
              dot={false}
              type='monotone'
            />
          )
        )}
      </ComposedChart>
    </ChartContainer>
  );
}

function NoData({ className }: { className?: string }) {
  return (
    <div
      className={`text-muted-foreground flex items-center justify-center text-sm ${className ?? ''}`}
    >
      Chưa có dữ liệu trong khoảng này.
    </div>
  );
}

const SLICE_COLORS = [1, 2, 3, 4, 5].map((n) => `var(--chart-${n})`);

/** Biểu đồ tròn kèm chú giải ghi số và tỉ lệ. Quá 5 phần thì gộp phần nhỏ vào "Khác". */
function Donut({ items, unit }: { items: { label: string; value: number }[]; unit: string }) {
  const sorted = items.filter((x) => x.value > 0).toSorted((a, b) => b.value - a.value);
  const shown =
    sorted.length > 5
      ? [...sorted.slice(0, 4), { label: 'Khác', value: sorted.slice(4).reduce((n, x) => n + x.value, 0) }]
      : sorted;
  const total = shown.reduce((n, x) => n + x.value, 0);
  if (!total) return <NoData className='h-48' />;
  const slices = shown.map((x, i) => ({ ...x, fill: SLICE_COLORS[i] }));
  return (
    <div className='flex flex-wrap items-center gap-6'>
      <ChartContainer config={{}} className='aspect-square h-48'>
        <PieChart accessibilityLayer>
          <ChartTooltip content={<ChartTooltipContent nameKey='label' hideLabel />} />
          <Pie data={slices} dataKey='value' nameKey='label' innerRadius={52} paddingAngle={2} />
        </PieChart>
      </ChartContainer>
      <ul className='grid min-w-48 flex-1 gap-2 text-sm'>
        {slices.map((x) => (
          <li key={x.label} className='flex items-center justify-between gap-3'>
            <span className='flex min-w-0 items-center gap-2'>
              <span className='size-2.5 shrink-0 rounded-sm' style={{ background: x.fill }} />
              <span className='truncate' title={x.label}>
                {x.label}
              </span>
            </span>
            <span className='shrink-0 tabular-nums'>
              <b className='font-medium'>{formatNumber(x.value)}</b> {unit} ·{' '}
              {Math.round((x.value / total) * 100)}%
            </span>
          </li>
        ))}
      </ul>
    </div>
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
  const daily = (d?.daily ?? []).map((x) => ({ ...x, answered: x.messages - x.errors }));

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
        />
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

      <Section
        title='Hoạt động mỗi ngày'
        description={`${days} ngày gần nhất. Cột: câu hỏi theo kết quả. Đường: hội thoại và đánh giá không hữu ích.`}
      >
        {d && (
          <ComboChart
            data={daily}
            series={[
              { key: 'answered', label: 'Đã trả lời', color: 'var(--chart-3)', type: 'bar' },
              { key: 'errors', label: 'Lỗi', color: 'var(--destructive)', type: 'bar' },
              { key: 'conversations', label: 'Hội thoại', color: 'var(--chart-4)', type: 'line' },
              { key: 'unhelpful', label: 'Không hữu ích', color: 'var(--warning)', type: 'line' }
            ]}
          />
        )}
      </Section>

      <Section title='Token mỗi ngày' description='Tách phần gửi vào model và phần bot viết ra'>
        {d && (
          <ComboChart
            data={daily}
            series={[
              { key: 'promptTokens', label: 'Token đầu vào', color: 'var(--chart-3)', type: 'bar' },
              { key: 'completionTokens', label: 'Token trả lời', color: 'var(--chart-4)', type: 'bar' },
              { key: 'tokens', label: 'Tổng', color: 'var(--chart-5)', type: 'line' }
            ]}
          />
        )}
      </Section>

      <div className='grid gap-6 xl:grid-cols-2'>
        <Section title='Token theo chatbot' description='Chatbot nào đang tốn nhiều nhất'>
          <Donut
            unit='token'
            items={(d?.bots ?? []).map((b) => ({ label: b.name, value: b.tokens }))}
          />
        </Section>
        <Section
          title='Vì sao bot trả lời chưa tốt'
          description='Số lần hỏi của các câu đang chờ huấn luyện'
        >
          <Donut
            unit='lần'
            items={(d?.training.byCause ?? []).map((c) => ({
              label: CAUSE_LABEL[c.cause] ?? c.cause,
              value: c.occurrences
            }))}
          />
        </Section>
      </div>
    </div>
  );
}
