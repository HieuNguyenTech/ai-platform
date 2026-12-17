'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { toast } from 'sonner';
import { useConfirm } from '@/components/admin/confirm';
import { DataTable } from '@/components/data-table/data-table';
import { PageHeader } from '@/components/admin/page-header';
import { Section } from '@/components/admin/section';
import { SegmentBar } from '@/components/admin/segment-bar';
import { StatCard } from '@/components/admin/stat-card';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { BotOverview } from '@/components/admin/bot-overview';
import { useMe } from '@/hooks/use-me';
import {
  api,
  type Collection,
  type Paginated,
  type ServerStats,
  type Source,
  type Status,
  type StatusCount
} from '@/lib/api';
import { formatBytes, formatNumber, formatRelative } from '@/lib/format';
import { cn } from '@/lib/utils';

const sum = (list: StatusCount[] | undefined, ...statuses: string[]) =>
  (list ?? [])
    .filter((s) => !statuses.length || statuses.includes(s.status))
    .reduce((n, s) => n + s.count, 0);

function GettingStarted({
  steps
}: {
  steps: { title: string; description: string; done: boolean; href: string; cta: string }[];
}) {
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;
  const next = steps.findIndex((s) => !s.done);
  return (
    <Section
      title='Bắt đầu'
      description={`Hoàn thành ${done}/${steps.length} bước để có chatbot trả lời bằng dữ liệu của bạn.`}
      action={<Progress value={(done / steps.length) * 100} className='w-32' />}
    >
      <ol className='grid gap-3 md:grid-cols-2 xl:grid-cols-4'>
        {steps.map((s, i) => (
          <li
            key={s.title}
            className={cn(
              'flex min-h-40 flex-col gap-3 rounded-[var(--console-radius-card)] border p-4',
              i === next ? 'border-foreground/30 bg-muted/40' : 'bg-background'
            )}
          >
            <div className='flex items-center gap-2'>
              <span
                className={cn(
                  'flex size-6 shrink-0 items-center justify-center rounded-md text-xs font-medium',
                  s.done
                    ? 'bg-success text-background'
                    : i === next
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted text-muted-foreground'
                )}
              >
                {s.done ? <Icons.check className='size-3.5' /> : i + 1}
              </span>
              <span className={cn('font-medium', s.done && 'text-muted-foreground')}>
                {s.title}
              </span>
            </div>
            <p className='text-muted-foreground flex-1 text-sm'>{s.description}</p>
            {!s.done && (
              <Button
                size='sm'
                variant={i === next ? 'default' : 'outline'}
                className='mt-auto w-full justify-between'
                nativeButton={false}
                render={<Link href={s.href} />}
              >
                {s.cta}
                <Icons.arrowRight />
              </Button>
            )}
          </li>
        ))}
      </ol>
    </Section>
  );
}

const segments = (indexed: number, pending: number, failed: number) => [
  { label: 'Đã xử lý', value: indexed, color: 'bg-primary' },
  { label: 'Đang chờ', value: pending, color: 'bg-muted-foreground/40' },
  { label: 'Lỗi', value: failed, color: 'bg-destructive' }
];

function PipelineCard({
  indexed,
  pending,
  failed,
  total,
  loading,
  action
}: {
  indexed: number;
  pending: number;
  failed: number;
  total: number;
  loading?: boolean;
  action?: React.ReactNode;
}) {
  const parts = segments(indexed, pending, failed);
  return (
    <Section title='Bài viết' description='Tiến độ chia đoạn và tạo embedding' action={action}>
      <div className='flex flex-col gap-4'>
        <p className='text-4xl font-medium tracking-tight tabular-nums'>
          {loading ? '—' : total ? `${Math.floor((indexed / total) * 100)}%` : '0%'}
          <span className='text-muted-foreground ms-2 text-base'>
            đã xử lý · {loading ? '—' : `${formatNumber(indexed)} / ${formatNumber(total)} bài`}
          </span>
        </p>
        <SegmentBar segments={parts} total={total} className='h-3' />
        <ul className='text-muted-foreground flex flex-wrap gap-x-6 gap-y-1 text-sm'>
          {parts.map((l) => (
            <li key={l.label} className='flex items-center gap-2'>
              <span className={cn('size-2 rounded-full', l.color)} />
              {l.label}
              <span className='text-foreground font-medium tabular-nums'>
                {formatNumber(l.value)}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  );
}

type SourceRow = {
  sourceId: string;
  total: number;
  indexed: number;
  pending: number;
  failed: number;
  lastUpdated: string;
};

/** API trả một dòng cho mỗi cặp (nguồn, trạng thái); gộp lại mỗi nguồn một dòng, nguồn có lỗi lên đầu. */
function bySource(rows: Status['perSource']): SourceRow[] {
  const map = new Map<string, SourceRow>();
  for (const r of rows) {
    const row = map.get(r.sourceId) ?? {
      sourceId: r.sourceId,
      total: 0,
      indexed: 0,
      pending: 0,
      failed: 0,
      lastUpdated: r.lastUpdated
    };
    row.total += r.count;
    if (r.status === 'indexed') row.indexed += r.count;
    else if (r.status === 'pending' || r.status === 'processing') row.pending += r.count;
    else if (r.status === 'failed') row.failed += r.count;
    if (r.lastUpdated > row.lastUpdated) row.lastUpdated = r.lastUpdated;
    map.set(r.sourceId, row);
  }
  return [...map.values()].toSorted((a, b) => b.failed - a.failed || b.total - a.total);
}

function PlatformOverview() {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const status = useQuery({
    queryKey: ['status'],
    queryFn: () => api<Status>('status'),
    refetchInterval: 15_000
  });
  const sources = useQuery({
    queryKey: ['sources', 'all'],
    queryFn: () => api<Paginated<Source>>('sources?limit=100'),
    select: (r) => r.data
  });
  const collections = useQuery({
    queryKey: ['collections', 'all'],
    queryFn: () => api<Paginated<Collection>>('collections?limit=100'),
    select: (r) => r.data
  });
  const server = useQuery({
    queryKey: ['server'],
    queryFn: () => api<ServerStats>('server'),
    refetchInterval: 60_000
  });
  const reindex = useMutation({
    mutationFn: () => api<{ queued: number }>('reindex', { method: 'POST' }),
    onSuccess: (r) =>
      toast.success(
        r.queued
          ? `Đã đưa ${r.queued} bài vào hàng đợi xử lý lại`
          : 'Không có bài nào cần xử lý lại'
      ),
    onError: (e) => toast.error(e.message),
    onSettled: () => qc.invalidateQueries({ queryKey: ['status'] })
  });

  const d = status.data;
  const loading = status.isLoading;
  const firstSource = sources.data?.[0]?.sourceId;
  const disk = server.data?.disk;
  const used = disk ? disk.totalBytes - disk.freeBytes : 0;
  const diskLow = !!disk && disk.freeBytes / disk.totalBytes < 0.1;
  const steps = [
    {
      title: 'Tạo nguồn dữ liệu',
      description: 'Mỗi hệ thống gửi bài (CMS, website…) là một nguồn, có khóa riêng.',
      done: !!sources.data?.length,
      href: '/dashboard/sources',
      cta: 'Thêm nguồn'
    },
    {
      title: 'Đẩy bài viết đầu tiên',
      description:
        'Hệ thống nguồn gửi bài theo tài liệu tích hợp; platform tự chia đoạn và tạo embedding.',
      done: sum(d?.articles, 'indexed') > 0,
      href: firstSource
        ? `/dashboard/sources/${encodeURIComponent(firstSource)}`
        : '/dashboard/sources',
      cta: 'Xem tài liệu'
    },
    {
      title: 'Tạo chatbot',
      description: 'Chọn dữ liệu chatbot được đọc (theo nguồn, ngôn ngữ, danh mục, thẻ).',
      done: !!collections.data?.length,
      href: '/dashboard/collections',
      cta: 'Thêm chatbot'
    },
    {
      title: 'Bật chat và nhúng website',
      description: 'Gắn app Dify, khai báo website rồi dán mã nhúng.',
      done: !!collections.data?.some((c) => c.chatEnabled),
      href: '/dashboard/collections',
      cta: 'Cấu hình chat'
    }
  ];

  return (
    <>
      <PageHeader
        icon={Icons.dashboard}
        title='Tổng quan'
        description='Tình trạng dữ liệu và hàng đợi xử lý. Tự làm mới mỗi 15 giây.'
        actions={
          <Button
            variant='outline'
            disabled={reindex.isPending}
            onClick={async () => {
              if (
                await confirm({
                  title: 'Xử lý lại bài lỗi?',
                  description:
                    'Các bài bị lỗi hoặc xử lý bằng phiên bản cũ sẽ được đưa vào hàng đợi để chia đoạn và tạo embedding lại.',
                  confirmLabel: 'Xử lý lại'
                })
              )
                reindex.mutate();
            }}
          >
            <Icons.refresh />
            Xử lý lại bài lỗi
          </Button>
        }
      />

      {status.error && <p className='text-destructive text-sm'>{status.error.message}</p>}

      {server.data && server.data.queue.pending > 0 && server.data.queue.oldestSec > 600 && (
        <div className='bg-destructive-soft text-destructive flex flex-wrap items-center justify-between gap-3 rounded-lg px-4 py-3 text-sm'>
          <span className='flex items-center gap-2'>
            <Icons.warning className='size-4 shrink-0' />
            Hàng đợi đang tồn {server.data.queue.pending} job, job cũ nhất chờ{' '}
            {Math.round(server.data.queue.oldestSec / 60)} phút. Kiểm tra dịch vụ embedding.
          </span>
          <Link href='/dashboard/jobs' className='text-foreground font-medium hover:underline'>
            Xem hàng đợi
          </Link>
        </div>
      )}

      {sources.data && collections.data && d && <GettingStarted steps={steps} />}

      <PipelineCard
        loading={loading}
        indexed={sum(d?.articles, 'indexed')}
        pending={sum(d?.articles, 'pending', 'processing')}
        failed={sum(d?.articles, 'failed')}
        total={sum(d?.articles)}
      />

      <div className='grid gap-3 sm:grid-cols-2 xl:grid-cols-4'>
        <StatCard
          label='Job trong hàng đợi'
          value={formatNumber(sum(d?.jobs, 'pending', 'processing'))}
          hint={
            server.data?.queue.pending
              ? `Job cũ nhất chờ ${Math.round(server.data.queue.oldestSec / 60)} phút`
              : 'Không có job chờ'
          }
          tone={server.data && server.data.queue.oldestSec > 600 ? 'danger' : 'neutral'}
          loading={loading}
        />
        <StatCard
          label='Chatbot đang bật'
          value={`${collections.data?.filter((c) => c.chatEnabled).length ?? 0}/${collections.data?.length ?? 0}`}
          hint='Chatbot có bật chat'
          loading={collections.isLoading}
        />
        <StatCard
          label='Cơ sở dữ liệu'
          value={formatBytes(server.data?.dbBytes)}
          hint='Dung lượng thực tế'
          loading={server.isLoading}
        />
        <StatCard
          label='Ổ đĩa server'
          tone={diskLow ? 'danger' : 'neutral'}
          value={disk ? `${Math.round((used / disk.totalBytes) * 100)}%` : '—'}
          hint={
            disk
              ? `${formatBytes(used)} / ${formatBytes(disk.totalBytes)} · còn ${formatBytes(disk.freeBytes)}`
              : undefined
          }
          loading={server.isLoading}
        >
          {disk && (
            <SegmentBar
              className='my-1'
              total={disk.totalBytes}
              segments={[
                { label: 'Đã dùng', value: used, color: diskLow ? 'bg-destructive' : 'bg-primary' }
              ]}
            />
          )}
        </StatCard>
      </div>

      <Section
        title='Dữ liệu theo nguồn'
        description='Tiến độ xử lý của từng nguồn. Nguồn có lỗi được xếp lên đầu.'
      >
        <DataTable
          data={d && bySource(d.perSource)}
          loading={loading}
          rowKey={(r) => r.sourceId}
          empty={{
            icon: Icons.plug,
            title: 'Chưa có dữ liệu',
            description: 'Khi hệ thống nguồn đẩy bài sang, số liệu sẽ hiện ở đây.',
            action: (
              <Button size='sm' nativeButton={false} render={<Link href='/dashboard/sources' />}>
                Đến Nguồn dữ liệu
              </Button>
            )
          }}
          columns={[
            {
              id: 'source',
              header: 'Nguồn',
              cell: (r) => (
                <Link
                  href={`/dashboard/sources/${encodeURIComponent(r.sourceId)}`}
                  className='font-medium hover:underline'
                >
                  {r.sourceId}
                </Link>
              )
            },
            {
              id: 'progress',
              header: 'Tiến độ',
              cell: (r) => (
                <SegmentBar
                  segments={segments(r.indexed, r.pending, r.failed)}
                  total={r.total}
                  className='w-24 sm:w-48'
                />
              )
            },
            { id: 'count', header: 'Tổng bài', align: 'right', cell: (r) => formatNumber(r.total) },
            {
              id: 'pending',
              header: 'Đang chờ',
              align: 'right',
              cell: (r) => (
                <span className={cn(!r.pending && 'text-muted-foreground')}>
                  {formatNumber(r.pending)}
                </span>
              )
            },
            {
              id: 'failed',
              header: 'Lỗi',
              align: 'right',
              cell: (r) => (
                <span
                  className={r.failed ? 'text-destructive font-medium' : 'text-muted-foreground'}
                >
                  {formatNumber(r.failed)}
                </span>
              )
            },
            {
              id: 'updated',
              header: 'Cập nhật',
              align: 'right',
              cell: (r) => (
                <span className='text-muted-foreground'>{formatRelative(r.lastUpdated)}</span>
              )
            }
          ]}
        />
      </Section>
    </>
  );
}

/** Tài khoản doanh nghiệp không có quyền xem trạng thái máy chủ, nên trang chủ của họ chỉ tập trung vào bot. */
export default function OverviewPage() {
  const me = useMe();
  if (me.isLoading) return null;
  if (me.data?.tenantId) {
    return (
      <>
        <PageHeader
          icon={Icons.chart}
          title='Tổng quan'
          description='Bot trả lời mỗi ngày ra sao và tốn bao nhiêu.'
        />
        <BotOverview />
      </>
    );
  }
  return <PlatformOverview />;
}
