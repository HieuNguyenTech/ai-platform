'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { use, useEffect, useState } from 'react';
import { toast } from 'sonner';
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
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { api } from '@/lib/api';
import { formatNumber, formatDate } from '@/lib/format';

type CrawlSchedule = {
  enabled: boolean;
  time: string;
  days: string;
  url: string;
  maxPages: number;
  aiReview: boolean;
  reviewPrompt: string;
  keepDailyVersions: boolean;
};

type CrawlScheduleRecord = CrawlSchedule & { id: string; savedAt: string; run_count?: number; last_run_at?: string | null };
type TestCrawlResult = { url: string; title: string; content: string; status: string; reason?: string };

const defaultSchedule: CrawlSchedule = {
  enabled: true,
  time: '02:00',
  days: 'daily',
  url: '',
  maxPages: 30,
  aiReview: true,
  reviewPrompt: '',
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
  const [scheduleHistory, setScheduleHistory] = useState<CrawlScheduleRecord[]>([]);
  const [testResults, setTestResults] = useState<TestCrawlResult[] | null>(null);
  const [selectedSchedule, setSelectedSchedule] = useState<CrawlScheduleRecord | null>(null);
  const [saved, setSaved] = useState(false);
  const s = source.data;
  const active = s?.status === 'active';
  const schedulesQuery = useQuery({
    queryKey: ['crawl-schedules', id],
    queryFn: () => api<any[]>(`sources/${encodeURIComponent(id)}/schedules`)
  });

  useEffect(() => {
    const rows = schedulesQuery.data ?? [];
    if (!rows.length) return;
    const history = rows.map((row) => ({
      id: row.id,
      savedAt: row.created_at ?? row.createdAt,
      enabled: row.enabled,
      time: row.time,
      days: row.days,
      url: row.url,
      maxPages: row.max_pages ?? row.maxPages,
      aiReview: row.ai_review ?? row.aiReview,
      reviewPrompt: row.review_prompt ?? row.reviewPrompt ?? '',
      keepDailyVersions: row.keep_daily_versions ?? row.keepDailyVersions
      ,run_count: row.run_count ?? row.runCount
      ,last_run_at: row.last_run_at ?? row.lastRunAt
    }));
    setScheduleHistory(history);
    setSchedule({ ...defaultSchedule, ...history[history.length - 1] });
  }, [schedulesQuery.data]);

  const saveSchedule = () => {
    if (!s?.sourceId) return;
    void api(`sources/${encodeURIComponent(s.sourceId)}/schedules`, { method: 'POST', body: schedule })
      .then(() => schedulesQuery.refetch())
      .catch((error) => toast.error(error.message));
    const record: CrawlScheduleRecord = {
      ...schedule,
      id: crypto.randomUUID(),
      savedAt: new Date().toISOString()
    };
    const nextHistory = [...scheduleHistory, record];
    setScheduleHistory(nextHistory);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2000);
  };

  const disableSchedule = () => {
    if (!s?.sourceId) return;
    const current = scheduleHistory.at(-1);
    if (current) {
      void api(`schedules/${encodeURIComponent(current.id)}/disable`, { method: 'POST' })
        .then(() => schedulesQuery.refetch())
        .catch((error) => toast.error(error.message));
    }
    const disabled = { ...schedule, enabled: false };
    setSchedule(disabled);
    const record: CrawlScheduleRecord = { ...disabled, id: crypto.randomUUID(), savedAt: new Date().toISOString() };
    const nextHistory = [...scheduleHistory, record];
    setScheduleHistory(nextHistory);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2000);
  };

  const disableScheduleRecord = (record: CrawlScheduleRecord) => {
    if (!s?.sourceId || !record.enabled) return;
    void api(`schedules/${encodeURIComponent(record.id)}/disable`, { method: 'POST' })
      .then(() => schedulesQuery.refetch())
      .catch((error) => toast.error(error.message));
    const disabled = { ...record, enabled: false };
    const nextRecord: CrawlScheduleRecord = {
      ...disabled,
      id: crypto.randomUUID(),
      savedAt: new Date().toISOString()
    };
    const nextHistory = [...scheduleHistory, nextRecord];
    setSchedule({ ...disabled });
    setScheduleHistory(nextHistory);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2000);
  };

  const testSchedule = useMutation({
    mutationFn: () =>
      api<{ results: TestCrawlResult[] }>(`sources/${encodeURIComponent(id)}/crawl`, {
        method: 'POST',
        body: {
          url: schedule.url.trim(),
          mode: 'site',
          maxPages: schedule.maxPages,
          reviewPrompt: schedule.reviewPrompt.trim() || undefined,
          aiReview: schedule.aiReview
        }
      }),
    onSuccess: (result) => {
      const accepted = result.results.filter((item) => item.status === 'accepted').length;
      const failed = result.results.filter((item) => item.status === 'failed').length;
      setTestResults(result.results);
      toast.success(`Đã chạy thử: ${accepted} trang được nhận${failed ? `, ${failed} trang lỗi` : ''}.`);
      counts.refetch();
      source.refetch();
    },
    onError: (error) => toast.error(error.message)
  });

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
          <Tabs defaultValue='schedule' className='gap-6'>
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
              <div className='flex items-center gap-2 text-sm sm:col-span-2 lg:col-span-1'>
                <span className='size-2 rounded-full bg-success' aria-hidden='true' />
                Lịch tự động đang bật
              </div>
              <label className='grid gap-1 text-sm'>Thời gian<input className='border-input bg-background rounded-md border px-3 py-2' type='time' value={schedule.time} onChange={(e) => setSchedule({ ...schedule, time: e.target.value })} /></label>
              <label className='grid gap-1 text-sm'>Chu kỳ<select className='border-input bg-background rounded-md border px-3 py-2' value={schedule.days} onChange={(e) => setSchedule({ ...schedule, days: e.target.value })}><option value='daily'>Mỗi ngày</option><option value='weekdays'>Thứ 2–6</option><option value='weekends'>Cuối tuần</option><option value='weekly'>Mỗi tuần</option><option value='biweekly'>Hai tuần một lần</option><option value='monthly'>Mỗi tháng</option></select></label>
              <label className='grid gap-1 text-sm lg:col-span-2'>URL gốc<input className='border-input bg-background rounded-md border px-3 py-2' type='url' placeholder='https://example.com/' value={schedule.url} onChange={(e) => setSchedule({ ...schedule, url: e.target.value })} /></label>
              <label className='grid gap-1 text-sm'>Số trang tối đa<input className='border-input bg-background rounded-md border px-3 py-2' type='number' min={1} max={30} value={schedule.maxPages} onChange={(e) => setSchedule({ ...schedule, maxPages: Math.min(30, Math.max(1, Number(e.target.value) || 1)) })} /></label>
            </div>
            <div className='grid gap-2 text-sm'>
              <label className='flex items-center gap-2'><input type='checkbox' checked={schedule.aiReview} onChange={(e) => setSchedule({ ...schedule, aiReview: e.target.checked })} /> AI review: loại nội dung rác, quảng cáo, trang không có giá trị trước khi đưa vào knowledge base</label>
              <label className='flex items-center gap-2'><input type='checkbox' checked={schedule.keepDailyVersions} onChange={(e) => setSchedule({ ...schedule, keepDailyVersions: e.target.checked })} /> Giữ bản ghi theo ngày: dữ liệu giống nhau sẽ gộp, nhưng thay đổi như giá hôm nay khác hôm qua sẽ tạo version mới</label>
            </div>
            <label className='grid gap-1 text-sm'>
              Prompt review riêng cho nguồn này
              <textarea
                className='border-input bg-background min-h-28 rounded-md border px-3 py-2'
                placeholder='Ví dụ: Chỉ giữ giá, tồn kho và ngày cập nhật; loại quảng cáo và menu.'
                value={schedule.reviewPrompt}
                onChange={(e) => setSchedule({ ...schedule, reviewPrompt: e.target.value })}
              />
              <span className='text-muted-foreground text-xs'>Prompt này được lưu riêng theo source và dùng cho các lần crawl tự động.</span>
            </label>
            <div className='flex flex-wrap items-center gap-2'>
              <Button
                onClick={() => testSchedule.mutate()}
                disabled={!schedule.url.trim() || testSchedule.isPending}
              >
                {testSchedule.isPending ? 'Đang chạy thử…' : 'Chạy thử ngay'}
              </Button>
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
            {testResults && (
              <div className='grid gap-2 rounded-lg border p-3'>
                <div className='flex items-center justify-between gap-3'>
                  <h3 className='text-sm font-medium'>Kết quả chạy thử</h3>
                  <span className='text-muted-foreground text-xs'>{testResults.length} trang</span>
                </div>
                <div className='divide-y rounded-md border text-sm'>
                  {testResults.map((result) => (
                    <div key={`${result.url}-${result.title}`} className='grid gap-1 px-3 py-2'>
                      <details>
                        <summary className='cursor-pointer font-medium'>{result.title || result.url}</summary>
                        <div className='bg-muted/40 mt-2 max-h-64 overflow-auto rounded-md p-3 whitespace-pre-wrap text-xs'>
                          {result.content || 'Không có nội dung đọc được.'}
                        </div>
                      </details>
                      <div className='text-muted-foreground break-all text-xs'>
                        {result.url} ·{' '}
                        <span className={result.status === 'accepted' ? 'text-success' : result.status === 'failed' ? 'text-destructive' : 'text-muted-foreground'}>
                          {result.status}
                        </span>
                        {result.reason ? ` · ${result.reason}` : ''}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {scheduleHistory.length > 0 && (
              <div className='grid gap-2'>
                <h3 className='text-sm font-medium'>Lịch sử cấu hình</h3>
                <div className='divide-y rounded-md border text-sm'>
                  {[...scheduleHistory].reverse().map((record) => (
                    <div key={record.id} className='flex items-center justify-between gap-3 px-3 py-2'>
                      <div className='min-w-0'>
                        <div>{new Date(record.savedAt).toLocaleString('vi-VN')}</div>
                        <div className='text-muted-foreground truncate text-xs'>{record.url || 'Chưa có URL'}</div>
                      </div>
                      <span className='flex shrink-0 items-center gap-2'>
                        <span className={record.enabled ? 'text-success' : 'text-muted-foreground'}>
                          {record.enabled ? 'Đang bật' : 'Đã tắt'}
                        </span>
                        <span className='text-muted-foreground text-xs'>{record.run_count ?? 0} lần chạy</span>
                        <Button size='sm' variant='outline' onClick={() => setSelectedSchedule(record)}>Chi tiết</Button>
                        {record.enabled && (
                          <Button size='sm' variant='destructive' onClick={() => disableScheduleRecord(record)}>
                            Tắt tự động
                          </Button>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <p className='text-muted-foreground text-xs'>Lưu ý: cấu hình này mới lưu ở trình duyệt hiện tại. Để chạy cron phía server và dùng AI thật, backend cần endpoint schedule/worker dùng chung cấu hình này.</p>
          </section>
            </TabsContent>
          <CrawlDialog sourceId={s.sourceId} open={crawling} onClose={() => setCrawling(false)} />
          <ImportDialog
            sourceId={s.sourceId}
            open={importing}
            onClose={() => setImporting(false)}
          />
            <TabsContent value='articles' className='rounded-xl border p-5'>
              <SourceArticles sourceId={s.sourceId} counts={counts.data} />
            </TabsContent>
            <TabsContent value='keys' className='grid gap-6 rounded-xl border p-5'>
              <KeysSection sourceId={s.sourceId} />
              <DocsSection s={s} />
            </TabsContent>
          </Tabs>
          <Dialog open={!!selectedSchedule} onOpenChange={(open) => !open && setSelectedSchedule(null)}>
            <DialogContent className='max-h-[90dvh] overflow-y-auto sm:max-w-2xl'>
              <DialogHeader>
                <DialogTitle>Chi tiết cấu hình lịch</DialogTitle>
                <DialogDescription>Toàn bộ cấu hình và trạng thái chạy của bản ghi này.</DialogDescription>
              </DialogHeader>
              {selectedSchedule && (
                <div className='grid gap-4 text-sm'>
                  <dl className='grid grid-cols-2 gap-3 rounded-lg border p-4'>
                    <div><dt className='text-muted-foreground'>Trạng thái</dt><dd>{selectedSchedule.enabled ? 'Đang bật' : 'Đã tắt'}</dd></div>
                    <div><dt className='text-muted-foreground'>Thời điểm lưu</dt><dd>{new Date(selectedSchedule.savedAt).toLocaleString('vi-VN')}</dd></div>
                    <div><dt className='text-muted-foreground'>Chu kỳ</dt><dd>{selectedSchedule.days}</dd></div>
                    <div><dt className='text-muted-foreground'>Giờ chạy</dt><dd>{selectedSchedule.time}</dd></div>
                    <div><dt className='text-muted-foreground'>Số trang tối đa</dt><dd>{selectedSchedule.maxPages}</dd></div>
                    <div><dt className='text-muted-foreground'>Số lần chạy</dt><dd>{selectedSchedule.run_count ?? 0}</dd></div>
                    <div className='col-span-2'><dt className='text-muted-foreground'>URL</dt><dd className='break-all'>{selectedSchedule.url || 'Chưa có URL'}</dd></div>
                  </dl>
                  <div><div className='text-muted-foreground mb-1'>Prompt review</div><pre className='bg-muted/40 whitespace-pre-wrap rounded-lg border p-3 text-xs'>{selectedSchedule.reviewPrompt || 'Không có prompt riêng.'}</pre></div>
                  <div className='text-muted-foreground text-xs'>AI review: {selectedSchedule.aiReview ? 'Bật' : 'Tắt'} · Giữ version theo ngày: {selectedSchedule.keepDailyVersions ? 'Có' : 'Không'} · Lần chạy gần nhất: {selectedSchedule.last_run_at ? new Date(selectedSchedule.last_run_at).toLocaleString('vi-VN') : 'Chưa chạy'}</div>
                </div>
              )}
            </DialogContent>
          </Dialog>
        </>
      )}
    </>
  );
}
