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
import { useConfirm } from '@/components/admin/confirm';
import { RowActions } from '@/components/admin/row-actions';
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

const CYCLE_LABEL: Record<string, string> = {
  daily: 'Mỗi ngày',
  weekdays: 'Thứ 2–6',
  weekends: 'Cuối tuần',
  weekly: 'Mỗi tuần',
  biweekly: 'Hai tuần một lần',
  monthly: 'Mỗi tháng'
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
  const [showScheduleEditor, setShowScheduleEditor] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState<CrawlScheduleRecord | null>(null);
  const confirm = useConfirm();
  const s = source.data;
  const active = s?.status === 'active';
  const schedulesQuery = useQuery({
    queryKey: ['crawl-schedules', id],
    queryFn: () => api<any[]>(`sources/${encodeURIComponent(id)}/schedules`)
  });
  const scheduleRuns = useQuery({
    queryKey: ['crawl-schedule-runs', selectedSchedule?.id],
    queryFn: () => api<any[]>(`schedules/${encodeURIComponent(selectedSchedule!.id)}/runs`),
    enabled: !!selectedSchedule
  });
  const deleteSchedule = useMutation({
    mutationFn: (scheduleId: string) => api(`schedules/${encodeURIComponent(scheduleId)}`, { method: 'DELETE' }),
    onSuccess: () => { toast.success('Đã xóa lịch tự động'); setSelectedSchedule(null); schedulesQuery.refetch(); },
    onError: (error) => toast.error(error.message)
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
    void api(`sources/${encodeURIComponent(s.sourceId)}/schedules`, { method: 'POST', body: editingSchedule ? { ...schedule, id: editingSchedule.id } : schedule })
      .then(() => schedulesQuery.refetch())
      .catch((error) => toast.error(error.message));
    const record: CrawlScheduleRecord = {
      ...schedule,
      id: editingSchedule?.id ?? crypto.randomUUID(),
      savedAt: new Date().toISOString()
    };
    const nextHistory = [...scheduleHistory, record];
    setScheduleHistory(nextHistory);
    setEditingSchedule(null);
    setShowScheduleEditor(false);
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
          preview: true,
          reviewPrompt: schedule.reviewPrompt.trim() || undefined,
          aiReview: schedule.aiReview
        }
      }),
    onSuccess: (result) => {
      const accepted = result.results.filter((item) => item.status === 'accepted').length;
      const failed = result.results.filter((item) => item.status === 'failed').length;
      setTestResults(result.results);
      toast.success(`Đã chạy thử: ${accepted} trang được nhận${failed ? `, ${failed} trang lỗi` : ''}.`);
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
            <Button className='w-fit' onClick={() => { setSelectedSchedule(null); setEditingSchedule(null); setSchedule({ ...defaultSchedule }); setTestResults(null); setSaved(false); setShowScheduleEditor(true); }}>
              <Icons.add />
              Thêm lịch
            </Button>
            {showScheduleEditor && <Dialog open onOpenChange={setShowScheduleEditor}>
              <DialogContent className='max-h-[90dvh] overflow-y-auto sm:max-w-3xl'>
                <DialogHeader>
                  <DialogTitle>{editingSchedule ? 'Sửa lịch tự động' : 'Thêm lịch tự động'}</DialogTitle>
                  <DialogDescription>Cấu hình lịch crawl và lọc dữ liệu cho nguồn này.</DialogDescription>
                </DialogHeader>
            <div id='schedule-editor' className='grid gap-3 sm:grid-cols-2 lg:grid-cols-4'>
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
              </DialogContent>
            </Dialog>}
            {scheduleHistory.length > 0 && (
              <div className='grid gap-2'>
                <h3 className='text-sm font-medium'>Lịch sử cấu hình</h3>
                <div className='overflow-x-auto rounded-md border text-sm'>
                  <div className='bg-muted/40 text-muted-foreground grid min-w-[900px] grid-cols-[1.3fr_2fr_1fr_0.8fr_0.8fr_1fr_0.7fr] gap-3 px-3 py-2 text-xs font-medium'>
                    <span>Thời điểm lưu</span><span>URL</span><span>Chu kỳ</span><span>Giờ chạy</span><span>Số trang</span><span>Trạng thái</span><span className='text-right'>Thao tác</span>
                  </div>
                  {[...scheduleHistory].reverse().map((record) => (
                    <div key={record.id} className='grid min-w-[900px] grid-cols-[1.3fr_2fr_1fr_0.8fr_0.8fr_1fr_0.7fr] items-center gap-3 border-t px-3 py-3'>
                      <span>{new Date(record.savedAt).toLocaleString('vi-VN')}</span>
                      {record.url ? <a className='text-primary truncate hover:underline' title={record.url} href={record.url} target='_blank' rel='noreferrer'>{record.url}</a> : <span className='text-muted-foreground'>Chưa có URL</span>}
                      <span>{CYCLE_LABEL[record.days] ?? record.days}</span>
                      <span>{record.time}</span>
                      <span>{record.maxPages}</span>
                      <span>
                        <span className={record.enabled ? 'text-success' : 'text-muted-foreground'}>
                          {record.enabled ? 'Đang bật' : 'Đã tắt'}
                        </span>
                      </span>
                      <span className='flex justify-end'>
                        <RowActions actions={[
                          { label: 'Chi tiết', icon: Icons.chevronRight, onClick: () => { setShowScheduleEditor(false); setSelectedSchedule(record); } },
                          { label: 'Sửa', icon: Icons.edit, onClick: () => { setSelectedSchedule(null); setEditingSchedule(record); setSchedule({ ...defaultSchedule, ...record }); setShowScheduleEditor(true); } },
                          ...(record.enabled ? [{ label: 'Tắt tự động', onClick: () => disableScheduleRecord(record) }] : []),
                          'separator',
                          { label: 'Xóa lịch', icon: Icons.trash, destructive: true, onClick: async () => { if (await confirm({ title: 'Xóa lịch tự động?', description: record.url, confirmLabel: 'Xóa', destructive: true })) deleteSchedule.mutate(record.id); } }
                        ]} />
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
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
          {selectedSchedule && <Dialog open onOpenChange={(open) => !open && setSelectedSchedule(null)}>
            <DialogContent className='max-h-[90dvh] overflow-y-auto sm:max-w-3xl'>
              <DialogHeader>
                <DialogTitle>Chi tiết cấu hình lịch</DialogTitle>
                <DialogDescription>Toàn bộ cấu hình và trạng thái chạy của bản ghi này.</DialogDescription>
              </DialogHeader>
              {selectedSchedule && (
                <div className='grid gap-4 text-sm'>
                  <dl className='grid grid-cols-2 gap-3 rounded-xl bg-muted/30 p-4 sm:grid-cols-3'>
                    <div><dt className='text-muted-foreground'>Trạng thái</dt><dd>{selectedSchedule.enabled ? 'Đang bật' : 'Đã tắt'}</dd></div>
                    <div><dt className='text-muted-foreground'>Thời điểm lưu</dt><dd>{new Date(selectedSchedule.savedAt).toLocaleString('vi-VN')}</dd></div>
                    <div><dt className='text-muted-foreground'>Chu kỳ</dt><dd>{CYCLE_LABEL[selectedSchedule.days] ?? selectedSchedule.days}</dd></div>
                    <div><dt className='text-muted-foreground'>Giờ chạy</dt><dd>{selectedSchedule.time}</dd></div>
                    <div><dt className='text-muted-foreground'>Số trang tối đa</dt><dd>{selectedSchedule.maxPages}</dd></div>
                    <div><dt className='text-muted-foreground'>Số lần chạy</dt><dd>{selectedSchedule.run_count ?? 0}</dd></div>
                    <div className='col-span-2'><dt className='text-muted-foreground'>URL</dt><dd className='break-all'>{selectedSchedule.url || 'Chưa có URL'}</dd></div>
                  </dl>
                  <div className='grid gap-2'>
                    <h3 className='font-medium'>Lịch sử lần chạy</h3>
                    {!scheduleRuns.data?.length && <p className='text-muted-foreground text-sm'>Chưa có lần chạy nào.</p>}
                    {(scheduleRuns.data ?? []).map((run: any) => {
                      const results = Array.isArray(run.result?.results) ? run.result.results : [];
                      return <div key={run.id} className='grid gap-2 rounded-xl border p-3 text-sm'>
                        <div className='flex items-center justify-between gap-2'><span>{new Date(run.started_at).toLocaleString('vi-VN')}</span><StatusBadge label={run.status === 'done' ? 'Hoàn tất' : run.status === 'failed' ? 'Lỗi' : run.status} tone={run.status === 'done' ? 'success' : run.status === 'failed' ? 'neutral' : 'info'} /></div>
                        {run.error_message && <p className='text-destructive text-xs'>{run.error_message}</p>}
                        {results.length > 0 && <div className='grid gap-1 border-t pt-2'>{results.map((item: any, index: number) => <a key={`${run.id}-${index}`} className='text-primary truncate text-xs hover:underline' href={item.id ? `/dashboard/sources/${encodeURIComponent(id)}/articles/${item.id}` : item.url} target='_blank' rel='noreferrer'>{item.title || item.url || `Tài liệu ${index + 1}`}</a>)}</div>}
                      </div>;
                    })}
                  </div>
                  <div className='grid gap-2'><h3 className='font-medium'>Thiết lập xử lý tài liệu</h3><div className='rounded-xl border p-3'><div className='text-muted-foreground mb-1'>Prompt review</div><pre className='bg-muted/40 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg p-3 text-xs'>{selectedSchedule.reviewPrompt || 'Không có prompt riêng.'}</pre><div className='mt-3 grid gap-1 text-xs sm:grid-cols-3'><span>AI review: <b>{selectedSchedule.aiReview ? 'Bật' : 'Tắt'}</b></span><span>Giữ version theo ngày: <b>{selectedSchedule.keepDailyVersions ? 'Có' : 'Không'}</b></span><span>Lần chạy gần nhất: <b>{selectedSchedule.last_run_at ? new Date(selectedSchedule.last_run_at).toLocaleString('vi-VN') : 'Chưa chạy'}</b></span></div></div></div>
                </div>
              )}
            </DialogContent>
          </Dialog>}
        </>
      )}
    </>
  );
}
