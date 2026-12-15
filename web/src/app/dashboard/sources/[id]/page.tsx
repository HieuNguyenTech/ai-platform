'use client';

import { useQuery } from '@tanstack/react-query';
import { use, useState } from 'react';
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
  const s = source.data;
  const active = s?.status === 'active';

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
