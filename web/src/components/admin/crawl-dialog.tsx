'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { FormField, splitList } from './form-field';

type Result = { url: string; title: string; status: 'accepted' | 'ignored' | 'failed'; reason?: string };

/** Crawl nội dung từ website khác vào nguồn; mỗi trang giữ lại URL để chatbot dẫn chứng. */
export function CrawlDialog({ sourceId, open, onClose }: { sourceId: string; open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [url, setUrl] = useState('');
  const [mode, setMode] = useState<'page' | 'site'>('page');
  const [maxPages, setMaxPages] = useState('10');
  const [category, setCategory] = useState('');
  const [tags, setTags] = useState('');
  const [autoCron, setAutoCron] = useState(false);
  const [cronTime, setCronTime] = useState('02:00');
  const [cronDate, setCronDate] = useState('');
  const [reviewPrompt, setReviewPrompt] = useState('');
  const [results, setResults] = useState<Result[] | null>(null);

  const close = () => {
    setResults(null);
    onClose();
  };

  const run = useMutation({
    mutationFn: () =>
      api<{ results: Result[] }>(`sources/${encodeURIComponent(sourceId)}/crawl`, {
        method: 'POST',
        body: {
          url: url.trim(), mode, maxPages: Number(maxPages) || 10,
          category: category.trim() || undefined, tags: splitList(tags),
          autoCron,
          cronTime,
          cronDate: cronDate ? new Date(`${cronDate}T${cronTime}`).toISOString() : undefined,
          reviewPrompt: reviewPrompt.trim() || undefined
        }
      }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['articles', sourceId] });
      qc.invalidateQueries({ queryKey: ['article-counts', sourceId] });
      qc.invalidateQueries({ queryKey: ['source', sourceId] });
      const ok = r.results.filter((x) => x.status === 'accepted').length;
      const same = r.results.filter((x) => x.status === 'ignored').length;
      const failed = r.results.filter((x) => x.status === 'failed');
      if (ok || same) {
        toast.success(ok ? `Đã lấy ${ok} trang. Bài đang được chia đoạn và tạo embedding.` : 'Nội dung không đổi so với lần lấy trước.');
        if (failed.length) toast.warning(`${failed.length} trang không lấy được: ${failed[0].reason ?? 'lỗi không rõ'}`);
        close();
      } else {
        // Không lấy được gì: giữ dialog để người dùng thấy lý do và sửa địa chỉ.
        setResults(r.results);
      }
    },
    onError: (e) => toast.error(e.message)
  });

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className='flex max-h-[90dvh] min-w-0 flex-col gap-0 overflow-hidden p-0 sm:max-w-xl'>
        <DialogHeader className='flex-row items-center gap-3 border-b p-6 pb-4'>
          <span className='bg-muted text-muted-foreground grid size-10 shrink-0 place-items-center rounded-xl [&>svg]:size-5'>
            <Icons.globe />
          </span>
          <div className='grid gap-0.5 text-left'>
            <DialogTitle>Lấy dữ liệu từ website</DialogTitle>
            <DialogDescription>
              Mỗi trang thành một bài của nguồn <span className='font-mono'>{sourceId}</span>. Khi chatbot trả lời dựa vào bài nào, câu trả lời kèm dẫn chứng là link trang đó.
            </DialogDescription>
          </div>
        </DialogHeader>

        <form
          className='flex min-h-0 flex-1 flex-col'
          onSubmit={(e) => {
            e.preventDefault();
            if (url.trim()) run.mutate();
          }}
        >
          <div className='grid min-h-0 min-w-0 flex-1 content-start gap-5 overflow-x-hidden overflow-y-auto px-6 py-5 [&>*]:min-w-0'>
            <FormField label='Địa chỉ trang' htmlFor='crawl-url'>
              <Input id='crawl-url' type='url' value={url} onChange={(e) => setUrl(e.target.value)} placeholder='https://example.com/huong-dan/gieo-ma' />
            </FormField>
            <div className='grid gap-4 sm:grid-cols-2 [&>*]:min-w-0'>
              <FormField label='Phạm vi' htmlFor='crawl-mode' hint={mode === 'site' ? 'Đi theo các link cùng tên miền, nằm trong cùng thư mục với địa chỉ trên.' : undefined}>
                <NativeSelect id='crawl-mode' value={mode} onChange={(e) => setMode(e.target.value as 'page' | 'site')}>
                  <NativeSelectOption value='page'>Chỉ trang này</NativeSelectOption>
                  <NativeSelectOption value='site'>Trang này và các trang liên kết</NativeSelectOption>
                </NativeSelect>
              </FormField>
              {mode === 'site' && (
                <FormField label='Số trang tối đa' htmlFor='crawl-max' hint='Tối đa 30 trang mỗi lần.'>
                  <Input id='crawl-max' type='number' min={1} max={30} value={maxPages} onChange={(e) => setMaxPages(e.target.value)} />
                </FormField>
              )}
              <FormField label='Danh mục' htmlFor='crawl-cat' optional>
                <Input id='crawl-cat' value={category} onChange={(e) => setCategory(e.target.value)} />
              </FormField>
              <FormField label='Thẻ' htmlFor='crawl-tags' optional>
                <Input id='crawl-tags' value={tags} onChange={(e) => setTags(e.target.value)} placeholder='lúa, ngô' />
              </FormField>
            </div>
            <div className='grid gap-3 rounded-lg border bg-muted/20 p-3'>
              <label className='flex items-center gap-2 text-sm'>
                <input
                  type='checkbox'
                  checked={autoCron}
                  onChange={(e) => setAutoCron(e.target.checked)}
                  className='size-4'
                />
                Bật lịch tự động quét website
              </label>
              {autoCron && (
                <div className='grid gap-3 sm:grid-cols-[180px_180px_1fr]'>
                  <FormField label='Ngày bắt đầu' htmlFor='crawl-cron-date'>
                    <Input id='crawl-cron-date' type='date' value={cronDate} onChange={(e) => setCronDate(e.target.value)} />
                  </FormField>
                  <FormField label='Thời gian quét' htmlFor='crawl-cron-time' hint='Theo múi giờ máy chủ'>
                    <Input id='crawl-cron-time' type='time' value={cronTime} onChange={(e) => setCronTime(e.target.value)} />
                  </FormField>
                  <div className='flex items-end pb-2 text-sm'>
                    {cronDate
                      ? <span className='text-muted-foreground'>Lịch đã chọn: <strong className='text-foreground'>{new Date(`${cronDate}T${cronTime}`).toLocaleString('vi-VN')}</strong></span>
                      : <span className='text-muted-foreground'>Hãy chọn ngày và giờ bắt đầu quét.</span>}
                  </div>
                </div>
              )}
            </div>
            <FormField
              label='Prompt hướng dẫn AI review'
              htmlFor='crawl-review-prompt'
              optional
              hint='Mô tả loại thông tin cần giữ, cách chuẩn hóa và dữ liệu cần loại bỏ.'
            >
              <textarea
                id='crawl-review-prompt'
                value={reviewPrompt}
                onChange={(e) => setReviewPrompt(e.target.value)}
                rows={4}
                className='border-input bg-background placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 w-full rounded-md border px-3 py-2 text-sm shadow-xs outline-none focus-visible:ring-[3px]'
                placeholder='Ví dụ: Đây là dữ liệu nông nghiệp. Giữ lại thông tin về cây trồng, sâu bệnh, kỹ thuật canh tác, giá nông sản và thời vụ. Loại bỏ quảng cáo, menu, tin không liên quan và nội dung trùng lặp. Chuẩn hóa đơn vị giá, diện tích và ngày tháng.'
              />
            </FormField>
            <p className='text-muted-foreground text-xs'>
              Chỉ lấy website công khai, tuân theo robots.txt. Hãy chắc bạn có quyền dùng nội dung đó. Lấy lại cùng địa chỉ sẽ cập nhật bài cũ.
            </p>

            {results && (
              <div className='grid gap-1.5'>
                {results.map((r) => (
                  <div key={r.url} className={cn('min-w-0 rounded-lg border p-2 text-sm', r.status === 'failed' && 'border-destructive/50 bg-destructive/5')}>
                    <div className='truncate font-medium'>{r.title || r.url}</div>
                    <div className='text-muted-foreground text-xs break-all'>
                      {r.url} · {r.status === 'accepted' ? 'đã nhận' : r.status === 'ignored' ? 'không đổi' : <span className='text-destructive'>{r.reason}</span>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <DialogFooter className='m-0 px-6 py-4'>
            <Button type='button' variant='outline' onClick={close}>
              {results ? 'Đóng' : 'Hủy'}
            </Button>
            <Button type='submit' disabled={!url.trim() || run.isPending}>
              {run.isPending ? <Icons.spinner className='animate-spin' /> : <Icons.download />}
              {run.isPending ? 'Đang lấy dữ liệu…' : 'Lấy dữ liệu'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
