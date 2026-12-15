'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CrawlDialog } from '@/components/admin/crawl-dialog';
import { ImportDialog } from '@/components/admin/import-dialog';
import Link from 'next/link';
import { use, useState } from 'react';
import { toast } from 'sonner';
import { useConfirm } from '@/components/admin/confirm';
import { CodeBlock, CopyField } from '@/components/admin/copy';
import { PageHeader } from '@/components/admin/page-header';
import { Section } from '@/components/admin/section';
import { SourceArticles, type ArticleKind } from '@/components/admin/source-articles';
import { StatusBadge } from '@/components/admin/status-badge';
import { Icons } from '@/components/icons';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { api, type Source } from '@/lib/api';
import { formatBytes, formatDate } from '@/lib/format';
import { curlSample, nodeSample, phpSample, pythonSample, rawSamplePayload, samplePayload, type IntegrationInfo } from '@/lib/integration-docs';

type SourceDetail = Source & {
  integration: { baseUrl: string; ingestPath: string; maxItemsPerRequest: number; maxBodyMb: number; signatureWindowSec: number };
};

function StorageLimit({ sourceId, used, limit }: { sourceId: string; used: number; limit: number | null }) {
  const qc = useQueryClient();
  const [mb, setMb] = useState(limit ? String(Math.round(limit / 1048576)) : '');
  const save = useMutation({
    mutationFn: () => api(`sources/${encodeURIComponent(sourceId)}/storage-limit`, { method: 'PUT', body: { limitBytes: Number(mb) > 0 ? Number(mb) * 1048576 : null } }),
    onSuccess: () => {
      toast.success('Đã lưu giới hạn dung lượng');
      qc.invalidateQueries({ queryKey: ['source', sourceId] });
    },
    onError: (e) => toast.error(e.message)
  });
  const pct = limit ? Math.min(100, (used / limit) * 100) : 0;
  return (
    <div className='flex flex-wrap items-center gap-4 rounded-lg border p-4'>
      <div className='grid min-w-48 flex-1 gap-1'>
        <span className='text-sm font-medium'>
          Dung lượng: {formatBytes(used)}
          {limit ? ` / ${formatBytes(limit)}` : ' (không giới hạn)'}
        </span>
        {limit ? <Progress value={pct} /> : null}
        <span className='text-muted-foreground text-xs'>Tính theo mức chiếm DB thực tế (bài + đoạn + vector). Hết hạn mức thì nguồn không nhận thêm bài.</span>
      </div>
      <div className='flex items-center gap-2'>
        <Input className='w-28' type='number' min={0} placeholder='MB' value={mb} onChange={(e) => setMb(e.target.value)} />
        <Button variant='outline' disabled={save.isPending} onClick={() => save.mutate()}>
          Lưu giới hạn (MB)
        </Button>
      </div>
    </div>
  );
}

function KeyValueTable({ rows, head }: { rows: [React.ReactNode, React.ReactNode][]; head?: [string, string] }) {
  return (
    <div className='overflow-hidden rounded-lg border'>
      <Table>
        {head && (
          <TableHeader>
            <TableRow className='bg-muted/40 hover:bg-muted/40'>
              <TableHead className='w-56 ps-4'>{head[0]}</TableHead>
              <TableHead className='pe-4'>{head[1]}</TableHead>
            </TableRow>
          </TableHeader>
        )}
        <TableBody>
          {rows.map(([k, v], i) => (
            <TableRow key={i} className='hover:bg-transparent'>
              <TableCell className='w-56 ps-4 align-top font-medium whitespace-normal'>{k}</TableCell>
              <TableCell className='text-muted-foreground pe-4 whitespace-normal'>{v}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className='grid gap-3'>
      <h3 className='flex items-center gap-2 font-medium'>
        <span className='bg-muted text-muted-foreground flex size-6 items-center justify-center rounded-full text-xs'>{n}</span>
        {title}
      </h3>
      <div className='grid gap-3 text-sm'>{children}</div>
    </section>
  );
}

function KeysSection({ sourceId }: { sourceId: string }) {
  const confirm = useConfirm();
  const [secret, setSecret] = useState<string | null>(null);
  const reveal = useMutation({
    mutationFn: () => api<{ secret: string }>(`sources/${encodeURIComponent(sourceId)}/secret`),
    onSuccess: (r) => setSecret(r.secret),
    onError: (e) => toast.error(e.message)
  });
  const rotate = useMutation({
    mutationFn: () => api<{ secret: string }>(`sources/${encodeURIComponent(sourceId)}/rotate-secret`, { method: 'POST' }),
    onSuccess: (r) => {
      setSecret(r.secret);
      toast.success('Đã cấp secret mới. Cập nhật ngay trên hệ thống nguồn.');
    },
    onError: (e) => toast.error(e.message)
  });

  return (
    <Section
      title='Khóa kết nối'
      description='Hệ thống nguồn dùng hai giá trị này để ký mọi request. Giữ secret ở phía server, không đưa vào trình duyệt hay ứng dụng di động.'
      action={
        <Button
          variant='outline'
          size='sm'
          disabled={rotate.isPending}
          onClick={async () => {
            if (
              await confirm({
                title: 'Cấp secret mới?',
                description: 'Secret cũ hết hiệu lực ngay. Hệ thống nguồn sẽ bị từ chối cho đến khi cập nhật secret mới.',
                confirmLabel: 'Cấp secret mới',
                destructive: true
              })
            )
              rotate.mutate();
          }}
        >
          <Icons.refresh />
          Cấp secret mới
        </Button>
      }
    >
      <div className='grid gap-4 md:grid-cols-2'>
        <CopyField label='Source ID' value={sourceId} hint='Gửi trong header X-Source-Id' />
        <CopyField
          label='Secret HMAC'
          value={secret}
          masked
          onReveal={() => reveal.mutate()}
          hint='Đặt vào biến môi trường GST_AI_SECRET trên máy chủ nguồn'
          actions={
            secret && (
              <Button variant='ghost' size='sm' onClick={() => setSecret(null)}>
                Ẩn
              </Button>
            )
          }
        />
      </div>
    </Section>
  );
}

function DocsSection({ s }: { s: SourceDetail }) {
  const info: IntegrationInfo = {
    sourceId: s.sourceId,
    sourceType: 'article',
    baseUrl: s.integration.baseUrl,
    ingestPath: s.integration.ingestPath
  };
  const url = `${info.baseUrl}${info.ingestPath}`;
  const code = (v: string) => <code className='bg-muted rounded px-1 py-0.5 font-mono text-xs'>{v}</code>;

  return (
    <Section
      title='Tài liệu tích hợp'
      description='Hệ thống nguồn gửi dữ liệu sang; platform tự chia đoạn, tạo embedding và đưa vào các chatbot có luật lọc khớp. Gửi lại cùng bài với version lớn hơn để cập nhật.'
    >
      <div className='grid gap-8'>
        {s.integration.baseUrl.includes('localhost') && (
          <Alert>
            <Icons.info />
            <AlertDescription>
              Địa chỉ trong ví dụ đang là {s.integration.baseUrl}. Đặt PUBLIC_BASE_URL trên server thành địa chỉ hệ thống nguồn gọi tới được.
            </AlertDescription>
          </Alert>
        )}

        <Step n={1} title='Gọi API'>
          <KeyValueTable
            rows={[
              ['Thêm hoặc cập nhật bài', code(`POST ${url}`)],
              ['Xóa bài', code(`DELETE ${url}/:id?sourceType=…&version=…&language=vi`)],
              ['Xem bài đã gửi', code(`GET ${url}?status=&language=&limit=&cursor=`)],
              ['Giới hạn', `${s.integration.maxItemsPerRequest} bài mỗi request, body tối đa ${s.integration.maxBodyMb} MB`],
              ['Loại nội dung (sourceType)', 'Tự đặt cho từng bài, ví dụ article, product. Cùng mã bài nhưng khác loại là hai bài khác nhau.']
            ]}
          />
        </Step>

        <Step n={2} title='Ký request bằng HMAC-SHA256'>
          <p className='text-muted-foreground'>
            Mỗi request gửi 4 header. Chữ ký là HMAC-SHA256 dạng hex, khóa là secret, nội dung là 5 phần nối bằng ký tự xuống dòng:
          </p>
          <CodeBlock label='Chuỗi cần ký' code={'timestamp\\nnonce\\nMETHOD\\npathAndQuery\\nrawBody'} />
          <KeyValueTable
            head={['Header', 'Giá trị']}
            rows={[
              [code('X-Source-Id'), code(s.sourceId)],
              [code('X-Timestamp'), `Unix time (giây). Lệch quá ${s.integration.signatureWindowSec} giây so với server sẽ bị từ chối`],
              [code('X-Nonce'), 'Chuỗi ngẫu nhiên cho mỗi request (khuyến nghị)'],
              [code('X-Signature'), 'Chữ ký hex, chữ thường']
            ]}
          />
          <ul className='text-muted-foreground list-disc space-y-1 ps-5'>
            <li>
              <b className='text-foreground'>pathAndQuery</b>: đường dẫn kèm query đúng như gửi đi, không gồm tên miền (ví dụ {code(info.ingestPath)}).
            </li>
            <li>
              <b className='text-foreground'>rawBody</b>: đúng chuỗi byte gửi đi; request GET và DELETE dùng chuỗi rỗng.
            </li>
            <li>Đồng hồ máy chủ nguồn cần đồng bộ (NTP).</li>
          </ul>
        </Step>

        <Step n={3} title='Nội dung gửi'>
          <p className='text-muted-foreground'>
            Cách đơn giản nhất: đưa nguyên bản ghi của bạn vào {code('items')}, tên field tùy ý. Platform tự tìm mã, tiêu đề, thời gian cập nhật và quét
            mọi field còn lại. Mọi field gửi sang đều có thể được chatbot trả lời cho khách, nên đừng gửi thông tin nội bộ.
          </p>
          <CodeBlock label='Nguyên bản ghi' code={rawSamplePayload(info)} />
          <p className='text-muted-foreground'>Hoặc tự soạn theo mẫu chuẩn để kiểm soát chính xác nội dung:</p>
          <CodeBlock label='Mẫu chuẩn' code={samplePayload(info)} />
          <KeyValueTable
            head={['Trường', 'Ý nghĩa']}
            rows={[
              [<>{code('id')} · bắt buộc</>, 'Mã bài ở hệ thống nguồn (chuỗi)'],
              [code('language'), <>{code('vi')} (mặc định) hoặc {code('en')}; cùng một id có thể có nhiều ngôn ngữ</>],
              [<>{code('title')} · bắt buộc</>, 'Tên bài. Với bản ghi nguyên gốc, các tên như name, ten, productName cũng được nhận'],
              [code('content'), 'Nội dung là HTML hoặc văn bản; thẻ h1-h3 dùng để chia đoạn'],
              [<>{code('version')} hoặc {code('updatedAt')}</>, 'Version là số tăng dần; không gửi thì lấy từ updatedAt (ms). Bản có version không lớn hơn bản đang lưu sẽ bị bỏ qua'],
              [<>{code('category')}, {code('metadata.tags')}</>, 'Dùng cho luật lọc của chatbot'],
              [code('visibility'), <>Chỉ bài {code('public')} được chatbot dùng</>],
              [code('metadata.url'), 'Link bài gốc, chatbot có thể dẫn nguồn']
            ]}
          />
        </Step>

        <Step n={4} title='Code mẫu'>
          <p className='text-muted-foreground'>Secret đọc từ biến môi trường {code('GST_AI_SECRET')}; đừng ghi thẳng vào code.</p>
          <Tabs defaultValue='node'>
            <TabsList>
              <TabsTrigger value='node'>Node.js</TabsTrigger>
              <TabsTrigger value='php'>PHP</TabsTrigger>
              <TabsTrigger value='python'>Python</TabsTrigger>
              <TabsTrigger value='curl'>curl</TabsTrigger>
            </TabsList>
            <TabsContent value='node'><CodeBlock label='gst-ai.mjs' code={nodeSample(info)} /></TabsContent>
            <TabsContent value='php'><CodeBlock label='gst-ai.php' code={phpSample(info)} /></TabsContent>
            <TabsContent value='python'><CodeBlock label='gst_ai.py' code={pythonSample(info)} /></TabsContent>
            <TabsContent value='curl'><CodeBlock label='test.sh' code={curlSample(info)} /></TabsContent>
          </Tabs>
        </Step>

        <Step n={5} title='Phản hồi và lỗi thường gặp'>
          <KeyValueTable
            head={['Mã', 'Ý nghĩa']}
            rows={[
              [<StatusBadge key='202' label='202' tone='success' />, <>Đã nhận. Body có {code('accepted')}, {code('ignored')} (version cũ hoặc nội dung không đổi), {code('failed')} và kết quả từng bài; bài được xử lý ngầm trong vài giây.</>],
              [<StatusBadge key='400' label='400' tone='warning' />, 'Body sai: thiếu trường, sourceId không khớp X-Source-Id, quá số bài mỗi request.'],
              [<StatusBadge key='401' label='401' tone='danger' />, 'Chữ ký sai (thường do ký khác body gửi đi hoặc sai path), timestamp lệch giờ, hoặc nguồn không tồn tại hay đã tắt.'],
              [<StatusBadge key='413' label='413' tone='danger' />, `Body quá ${s.integration.maxBodyMb} MB, hãy chia nhỏ batch.`]
            ]}
          />
          <p className='text-muted-foreground'>
            Theo dõi tiến độ ở{' '}
            <Link href='/dashboard' className='text-foreground underline underline-offset-4'>Tổng quan</Link> và{' '}
            <Link href='/dashboard/jobs' className='text-foreground underline underline-offset-4'>Job lỗi</Link>. Gửi lại cùng dữ liệu không tạo bản trùng.
          </p>
        </Step>
      </div>
    </Section>
  );
}

export default function SourceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const source = useQuery({ queryKey: ['source', id], queryFn: () => api<SourceDetail>(`sources/${encodeURIComponent(id)}`) });
  const s = source.data;
  const [importing, setImporting] = useState(false);
  const [crawling, setCrawling] = useState(false);
  const counts = useQuery({
    queryKey: ['article-counts', id],
    queryFn: () => api<Record<ArticleKind, number>>(`sources/${encodeURIComponent(id)}/article-counts`)
  });

  return (
    <>
      <PageHeader
        icon={Icons.plug}
        title={s ? s.name : <Skeleton className='h-7 w-48' />}
        description={
          s && (
            <span className='flex flex-wrap items-center gap-2'>
              <span className='font-mono'>{s.sourceId}</span>·<StatusBadge status={s.status} />·<span>tạo {formatDate(s.createdAt)}</span>
            </span>
          )
        }
        actions={
          <>
            <Button variant='outline' nativeButton={false} render={<Link href='/dashboard/sources' />}>
              <Icons.chevronLeft />
              Danh sách nguồn
            </Button>
            {s?.status === 'active' && (
              <Button variant='outline' onClick={() => setCrawling(true)}>
                <Icons.globe />
                Lấy từ website
              </Button>
            )}
            {s?.status === 'active' && (
              <Button onClick={() => setImporting(true)}>
                <Icons.upload />
                Nhập tài liệu
              </Button>
            )}
          </>
        }
      />
      {s && <StorageLimit sourceId={s.sourceId} used={s.sizeBytes ?? 0} limit={s.storageLimitBytes ?? null} />}
      {s && <CrawlDialog sourceId={s.sourceId} open={crawling} onClose={() => setCrawling(false)} />}
      {s && <ImportDialog sourceId={s.sourceId} open={importing} onClose={() => setImporting(false)} />}
      {source.error && <p className='text-destructive text-sm'>{source.error.message}</p>}
      {s && (
        <Tabs defaultValue='articles' className='gap-6'>
          <TabsList>
            <TabsTrigger value='articles'>
              <Icons.post />
              Tài liệu
              <Badge variant='secondary' className='tabular-nums'>
                {counts.data ? ((counts.data.sync ?? 0) + (counts.data.crawl ?? 0) + (counts.data.manual ?? 0) + (counts.data.faq ?? 0)).toLocaleString('vi-VN') : '–'}
              </Badge>
            </TabsTrigger>
            <TabsTrigger value='keys'>
              <Icons.book />
              Khóa và tài liệu
            </TabsTrigger>
          </TabsList>
          <TabsContent value='articles'>
            <SourceArticles sourceId={s.sourceId} counts={counts.data} />
          </TabsContent>
          <TabsContent value='keys' className='grid gap-6'>
            <KeysSection sourceId={s.sourceId} />
            <DocsSection s={s} />
          </TabsContent>
        </Tabs>
      )}
    </>
  );
}
