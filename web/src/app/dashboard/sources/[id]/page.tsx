'use client';

import { useQuery } from '@tanstack/react-query';
import { use, useEffect, useState } from 'react';
import { CrawlDialog } from '@/components/admin/crawl-dialog';
import { ImportDialog } from '@/components/admin/import-dialog';
import { PageHeader } from '@/components/admin/page-header';
import { DocsSection, type SourceDetail } from '@/components/admin/source/docs-section';
import { KeysSection } from '@/components/admin/source/keys-section';
import { StorageLimit } from '@/components/admin/source/storage-limit';
import { SourceArticles, type ArticleKind } from '@/components/admin/source-articles';
import { StatusBadge } from '@/components/admin/status-badge';
import { Icons } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { api } from '@/lib/api';
import { formatNumber, formatDate } from '@/lib/format';

type CrawlSchedule = {
  enabled: boolean;
  time: string;
  days: string;
  url: string;
  maxPages: number;
  aiReview: boolean;
  keepDailyVersions: boolean;
};

const defaultSchedule: CrawlSchedule = {
  enabled: false,
  time: '02:00',
  days: 'daily',
  url: '',
  maxPages: 30,
  aiReview: true,
  keepDailyVersions: true
};

const totalOf = (c?: Partial<Record<ArticleKind, number>>) =>
  c ? (c.sync ?? 0) + (c.crawl ?? 0) + (c.manual ?? 0) + (c.faq ?? 0) : undefined;

export default function SourceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const source = useQuery({
    queryKey: ['source', id],
    queryFn: () => api<SourceDetail>(`sources/${encodeURIComponent(id)}`)
  });
  const counts = useQuery({
    queryKey: ['article-counts', id],
    queryFn: () =>
      api<Record<ArticleKind, number>>(`sources/${encodeURIComponent(id)}/article-counts`)
  });
  const [importing, setImporting] = useState(false);
  const [crawling, setCrawling] = useState(false);
  const [schedule, setSchedule] = useState<CrawlSchedule>(defaultSchedule);
  const [saved, setSaved] = useState(false);
  const s = source.data;
  const active = s?.status === 'active';

  useEffect(() => {
    if (!s?.sourceId) return;
    try {
      const value = localStorage.getItem(`crawl-schedule:${s.sourceId}`);
      if (value) setSchedule({ ...defaultSchedule, ...JSON.parse(value) });
    } catch { /* localStorage có thể bị chặn trong chế độ riêng tư */ }
  }, [s?.sourceId]);

  const saveSchedule = () => {
    if (!s?.sourceId) return;
    localStorage.setItem(`crawl-schedule:${s.sourceId}`, JSON.stringify(schedule));
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2000);
  };

  const disableSchedule = () => {
    if (!s?.sourceId) return;
    const disabled = { ...schedule, enabled: false };
    localStorage.setItem(`crawl-schedule:${s.sourceId}`, JSON.stringify(disabled));
    setSchedule(disabled);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2000);
  };

  return (
    <>
      <PageHeader
        title={s ? s.name : <Skeleton className='h-7 w-48' />}
        description={
          s && (
            <span className='flex flex-wrap items-center gap-x-2 gap-y-1'>
              <span className='font-mono'>{s.sourceId}</span>
              <StatusBadge status={s.status} />
              <span>Tạo {formatDate(s.createdAt)}</span>
            </span>
          )
        }
        actions={
          active && (
            <>
              <Button variant='outline' onClick={() => setCrawling(true)}>
                <Icons.globe />
                Lấy từ website
              </Button>
              <Button onClick={() => setImporting(true)}>
                <Icons.upload />
                Nhập tài liệu
              </Button>
            </>
          )
        }
      />
      {source.error && <p className='text-destructive text-sm'>{source.error.message}</p>}
      {s && (
        <>
          <StorageLimit
            sourceId={s.sourceId}
            used={s.sizeBytes ?? 0}
            limit={s.storageLimitBytes ?? null}
          />
          <Tabs defaultValue='articles' className='gap-6'>
            <TabsList variant='line' className='border-b'>
              <TabsTrigger value='articles'>Tài liệu</TabsTrigger>
              <TabsTrigger value='schedule'>Lịch tự động</TabsTrigger>
              <TabsTrigger value='keys'>Khóa và tích hợp</TabsTrigger>
            </TabsList>
            <TabsContent value='schedule'>
          <section className='grid gap-4 rounded-xl border p-5'>
            <div>
              <h2 className='font-medium'>Tự động crawl và lọc dữ liệu</h2>
              <p className='text-muted-foreground mt-1 text-sm'>Lịch chạy theo múi giờ của máy chủ. Website chỉ được crawl trong phạm vi cùng tên miền và tuân thủ robots.txt.</p>
            </div>
            <div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-4'>
              <label className='flex items-center gap-2 text-sm sm:col-span-2 lg:col-span-1'>
                <input type='checkbox' checked={schedule.enabled} onChange={(e) => setSchedule({ ...schedule, enabled: e.target.checked })} /> Bật lịch tự động
              </label>
              <label className='grid gap-1 text-sm'>Thời gian<input className='border-input bg-background rounded-md border px-3 py-2' type='time' value={schedule.time} onChange={(e) => setSchedule({ ...schedule, time: e.target.value })} /></label>
              <label className='grid gap-1 text-sm'>Chu kỳ<select className='border-input bg-background rounded-md border px-3 py-2' value={schedule.days} onChange={(e) => setSchedule({ ...schedule, days: e.target.value })}><option value='daily'>Mỗi ngày</option><option value='weekdays'>Thứ 2–6</option><option value='weekly'>Mỗi tuần</option></select></label>
              <label className='grid gap-1 text-sm lg:col-span-2'>URL gốc<input className='border-input bg-background rounded-md border px-3 py-2' type='url' placeholder='https://example.com/' value={schedule.url} onChange={(e) => setSchedule({ ...schedule, url: e.target.value })} /></label>
              <label className='grid gap-1 text-sm'>Số trang tối đa<input className='border-input bg-background rounded-md border px-3 py-2' type='number' min={1} max={30} value={schedule.maxPages} onChange={(e) => setSchedule({ ...schedule, maxPages: Math.min(30, Math.max(1, Number(e.target.value) || 1)) })} /></label>
            </div>
            <div className='grid gap-2 text-sm'>
              <label className='flex items-center gap-2'><input type='checkbox' checked={schedule.aiReview} onChange={(e) => setSchedule({ ...schedule, aiReview: e.target.checked })} /> AI review: loại nội dung rác, quảng cáo, trang không có giá trị trước khi đưa vào knowledge base</label>
              <label className='flex items-center gap-2'><input type='checkbox' checked={schedule.keepDailyVersions} onChange={(e) => setSchedule({ ...schedule, keepDailyVersions: e.target.checked })} /> Giữ bản ghi theo ngày: dữ liệu giống nhau sẽ gộp, nhưng thay đổi như giá hôm nay khác hôm qua sẽ tạo version mới</label>
            </div>
            <div className='flex flex-wrap items-center gap-2'>
              <Button variant='outline' onClick={saveSchedule}>
                {saved ? 'Đã lưu' : 'Lưu cấu hình lịch'}
              </Button>
              {schedule.enabled ? (
                <Button variant='destructive' onClick={disableSchedule}>
                  Tắt lịch tự động
                </Button>
              ) : (
                <span className='text-muted-foreground text-sm'>Lịch tự động đang tắt</span>
              )}
            </div>
            <p className='text-muted-foreground text-xs'>Lưu ý: cấu hình này mới lưu ở trình duyệt hiện tại. Để chạy cron phía server và dùng AI thật, backend cần endpoint schedule/worker dùng chung cấu hình này.</p>
          </section>
            </TabsContent>
          </Tabs>
          <CrawlDialog sourceId={s.sourceId} open={crawling} onClose={() => setCrawling(false)} />
          <ImportDialog
            sourceId={s.sourceId}
            open={importing}
            onClose={() => setImporting(false)}
          />
          <Tabs defaultValue='articles' className='gap-6'>
            <TabsList variant='line' className='border-b'>
              <TabsTrigger value='articles'>
                Tài liệu
                <Badge variant='secondary' className='tabular-nums'>
                  {counts.data ? formatNumber(totalOf(counts.data)) : '–'}
                </Badge>
              </TabsTrigger>
              <TabsTrigger value='keys'>Khóa và tích hợp</TabsTrigger>
            </TabsList>
            <TabsContent value='articles'>
              <SourceArticles sourceId={s.sourceId} counts={counts.data} />
            </TabsContent>
            <TabsContent value='keys' className='grid gap-6'>
              <KeysSection sourceId={s.sourceId} />
              <DocsSection s={s} />
            </TabsContent>
          </Tabs>
        </>
      )}
    </>
  );
}
