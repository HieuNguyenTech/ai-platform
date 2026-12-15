'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { toast } from 'sonner';
import { useConfirm } from '@/components/admin/confirm';
import { DataTable } from '@/components/data-table/data-table';
import { PageHeader } from '@/components/admin/page-header';
import { Section } from '@/components/admin/section';
import { StatCard } from '@/components/admin/stat-card';
import { StatusBadge } from '@/components/admin/status-badge';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { AnalyticsView } from '@/components/admin/analytics-view';
import { useMe } from '@/hooks/use-me';
import { api, type Collection, type Paginated, type ServerStats, type Source, type Status, type StatusCount } from '@/lib/api';
import { formatBytes, formatNumber, formatRelative } from '@/lib/format';
import { cn } from '@/lib/utils';

const sum = (list: StatusCount[] | undefined, ...statuses: string[]) =>
  (list ?? []).filter((s) => !statuses.length || statuses.includes(s.status)).reduce((n, s) => n + s.count, 0);

function GettingStarted({ steps }: { steps: { title: string; description: string; done: boolean; href: string; cta: string }[] }) {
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
              'flex flex-col gap-3 rounded-lg border p-4',
              i === next ? 'border-foreground/30 bg-muted/40' : 'bg-background'
            )}
          >
            <div className='flex items-center gap-2'>
              <span
                className={cn(
                  'flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-medium',
                  s.done ? 'bg-success text-background' : i === next ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'
                )}
              >
                {s.done ? <Icons.check className='size-3.5' /> : i + 1}
              </span>
              <span className={cn('font-medium', s.done && 'text-muted-foreground')}>{s.title}</span>
            </div>
            <p className='text-muted-foreground flex-1 text-sm'>{s.description}</p>
            {!s.done && (
              <Button size='sm' variant={i === next ? 'default' : 'outline'} nativeButton={false} render={<Link href={s.href} />}>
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

function PipelineCard({ indexed, pending, failed, total, loading }: { indexed: number; pending: number; failed: number; total: number; loading?: boolean }) {
  const pct = (n: number) => (total ? (n / total) * 100 : 0);
  const legend = [
    { label: 'Đã xử lý', n: indexed, dot: 'bg-primary' },
    { label: 'Đang chờ', n: pending, dot: 'bg-muted-foreground/40' },
    { label: 'Lỗi', n: failed, dot: 'bg-destructive' }
  ];
  return (
    <Section title='Bài viết' description='Tiến độ chia đoạn và tạo embedding'>
      <div className='flex flex-col gap-4'>
        <p className='text-4xl font-medium tabular-nums'>
          {loading ? '—' : formatNumber(indexed)}
          <span className='text-muted-foreground ms-2 text-base'>/ {loading ? '—' : formatNumber(total)} bài</span>
        </p>
        <div className='bg-muted flex h-2 overflow-hidden rounded-full'>
          <div className='bg-primary' style={{ width: `${pct(indexed)}%` }} />
          <div className='bg-muted-foreground/40' style={{ width: `${pct(pending)}%` }} />
          <div className='bg-destructive' style={{ width: `${pct(failed)}%` }} />
        </div>
        <ul className='text-muted-foreground flex flex-wrap gap-x-6 gap-y-1 text-sm'>
          {legend.map((l) => (
            <li key={l.label} className='flex items-center gap-2'>
              <span className={cn('size-1.5 rounded-full', l.dot)} />
              {l.label}
              <span className='text-foreground tabular-nums'>{formatNumber(l.n)}</span>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  );
}

function PlatformOverview() {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const status = useQuery({ queryKey: ['status'], queryFn: () => api<Status>('status'), refetchInterval: 15_000 });
  const sources = useQuery({ queryKey: ['sources', 'all'], queryFn: () => api<Paginated<Source>>('sources?limit=100'), select: (r) => r.data });
  const collections = useQuery({ queryKey: ['collections', 'all'], queryFn: () => api<Paginated<Collection>>('collections?limit=100'), select: (r) => r.data });
  const server = useQuery({ queryKey: ['server'], queryFn: () => api<ServerStats>('server'), refetchInterval: 60_000 });
  const reindex = useMutation({
    mutationFn: () => api<{ queued: number }>('reindex', { method: 'POST' }),
    onSuccess: (r) => toast.success(r.queued ? `Đã đưa ${r.queued} bài vào hàng đợi xử lý lại` : 'Không có bài nào cần xử lý lại'),
    onError: (e) => toast.error(e.message),
    onSettled: () => qc.invalidateQueries({ queryKey: ['status'] })
  });

  const d = status.data;
  const loading = status.isLoading;
  const firstSource = sources.data?.[0]?.sourceId;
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
      description: 'Hệ thống nguồn gửi bài theo tài liệu tích hợp; platform tự chia đoạn và tạo embedding.',
      done: sum(d?.articles, 'indexed') > 0,
      href: firstSource ? `/dashboard/sources/${encodeURIComponent(firstSource)}` : '/dashboard/sources',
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
                  description: 'Các bài bị lỗi hoặc xử lý bằng phiên bản cũ sẽ được đưa vào hàng đợi để chia đoạn và tạo embedding lại.',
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

      {sources.data && collections.data && d && <GettingStarted steps={steps} />}

      {status.error && <p className='text-destructive text-sm'>{status.error.message}</p>}

      <PipelineCard
        loading={loading}
        indexed={sum(d?.articles, 'indexed')}
        pending={sum(d?.articles, 'pending', 'processing')}
        failed={sum(d?.articles, 'failed')}
        total={sum(d?.articles)}
      />

      <div className='grid gap-4 sm:grid-cols-2 xl:grid-cols-4'>
        <StatCard label='Job trong hàng đợi' value={formatNumber(sum(d?.jobs, 'pending', 'processing'))} hint={server.data?.queue.pending ? `Job cũ nhất chờ ${Math.round(server.data.queue.oldestSec / 60)} phút` : 'Không có job chờ'} tone={server.data && server.data.queue.oldestSec > 600 ? 'danger' : 'neutral'} loading={loading} />
        <StatCard label='Chatbot đang bật' value={`${collections.data?.filter((c) => c.chatEnabled).length ?? 0}/${collections.data?.length ?? 0}`} hint='Chatbot có bật chat' loading={collections.isLoading} />
        <StatCard label='Cơ sở dữ liệu' value={formatBytes(server.data?.dbBytes)} hint='Dung lượng thực tế' loading={server.isLoading} />
        <StatCard
          label='Ổ đĩa server'
          tone={server.data && server.data.disk.freeBytes / server.data.disk.totalBytes < 0.1 ? 'danger' : 'neutral'}
          value={server.data ? `${formatBytes(server.data.disk.totalBytes - server.data.disk.freeBytes)} / ${formatBytes(server.data.disk.totalBytes)}` : '—'}
          hint={server.data ? `Còn trống ${formatBytes(server.data.disk.freeBytes)}` : undefined}
          loading={server.isLoading}
        />
      </div>

      {server.data && server.data.queue.pending > 0 && server.data.queue.oldestSec > 600 && (
        <div className='bg-destructive-soft text-destructive rounded-lg px-4 py-3 text-sm'>
          Hàng đợi đang tồn {server.data.queue.pending} job, job cũ nhất chờ {Math.round(server.data.queue.oldestSec / 60)} phút. Kiểm tra dịch vụ embedding.
        </div>
      )}

      <Section title='Dữ liệu theo nguồn' description='Số bài của từng nguồn theo trạng thái xử lý.'>
        <DataTable
          data={d?.perSource}
          loading={loading}
          rowKey={(r) => `${r.sourceId}-${r.status}`}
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
                <Link href={`/dashboard/sources/${encodeURIComponent(r.sourceId)}`} className='font-medium hover:underline'>
                  {r.sourceId}
                </Link>
              )
            },
            { id: 'status', header: 'Trạng thái', cell: (r) => <StatusBadge status={r.status} /> },
            { id: 'count', header: 'Số bài', align: 'right', cell: (r) => formatNumber(r.count) },
            { id: 'updated', header: 'Cập nhật', align: 'right', cell: (r) => <span className='text-muted-foreground'>{formatRelative(r.lastUpdated)}</span> }
          ]}
        />
      </Section>
    </>
  );
}

/** Tài khoản doanh nghiệp không có quyền xem trạng thái máy chủ, nên trang chủ của họ là thống kê chatbot. */
export default function OverviewPage() {
  const me = useMe();
  if (me.isLoading) return null;
  if (me.data?.tenantId) {
    return (
      <>
        <PageHeader icon={Icons.chart} title='Tổng quan' description='Hoạt động chatbot của doanh nghiệp bạn.' />
        <AnalyticsView />
      </>
    );
  }
  return <PlatformOverview />;
}
