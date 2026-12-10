'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { use, useState } from 'react';
import { toast } from 'sonner';
import { CodeBlock } from '@/components/admin/code-block';
import { PageHeader } from '@/components/admin/page-header';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { api, formatDate, type Source } from '@/lib/api';
import {
  curlSample,
  nodeSample,
  phpSample,
  pythonSample,
  samplePayload,
  type IntegrationInfo
} from '@/lib/integration-docs';

type SourceDetail = Source & {
  integration: {
    baseUrl: string;
    ingestPath: string;
    maxItemsPerRequest: number;
    maxBodyMb: number;
    signatureWindowSec: number;
  };
};

function SecretCard({ sourceId }: { sourceId: string }) {
  const [secret, setSecret] = useState<string | null>(null);
  const reveal = useMutation({
    mutationFn: () => api<{ secret: string }>(`sources/${encodeURIComponent(sourceId)}/secret`),
    onSuccess: (r) => setSecret(r.secret),
    onError: (e) => toast.error(e.message)
  });
  const rotate = useMutation({
    mutationFn: () =>
      api<{ secret: string }>(`sources/${encodeURIComponent(sourceId)}/rotate-secret`, { method: 'POST' }),
    onSuccess: (r) => {
      setSecret(r.secret);
      toast.success('Đã cấp secret mới. Cập nhật ngay trên hệ thống nguồn.');
    },
    onError: (e) => toast.error(e.message)
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Khóa kết nối</CardTitle>
        <CardDescription>Hệ thống nguồn dùng hai giá trị này để ký mọi request. Giữ secret ở phía server, không đưa vào trình duyệt hay app.</CardDescription>
      </CardHeader>
      <CardContent className='grid gap-4'>
        <div className='grid gap-1'>
          <span className='text-muted-foreground text-xs'>Source ID (header X-Source-Id)</span>
          <code className='bg-muted rounded-md px-3 py-2 text-sm'>{sourceId}</code>
        </div>
        <div className='grid gap-1'>
          <span className='text-muted-foreground text-xs'>Secret HMAC</span>
          <div className='flex flex-wrap items-center gap-2'>
            <code className='bg-muted min-w-0 flex-1 rounded-md px-3 py-2 text-sm break-all'>
              {secret ?? '•'.repeat(32)}
            </code>
            {secret ? (
              <>
                <Button
                  variant='outline'
                  onClick={() => {
                    void navigator.clipboard.writeText(secret);
                    toast.success('Đã sao chép');
                  }}
                >
                  Sao chép
                </Button>
                <Button variant='outline' onClick={() => setSecret(null)}>Ẩn</Button>
              </>
            ) : (
              <Button variant='outline' disabled={reveal.isPending} onClick={() => reveal.mutate()}>
                Hiện secret
              </Button>
            )}
            <Button
              variant='destructive'
              disabled={rotate.isPending}
              onClick={() => {
                if (confirm('Cấp secret mới? Secret cũ hết hiệu lực ngay, hệ thống nguồn sẽ bị từ chối cho đến khi cập nhật.')) rotate.mutate();
              }}
            >
              Cấp secret mới
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function Docs({ s }: { s: SourceDetail }) {
  const info: IntegrationInfo = {
    sourceId: s.sourceId,
    sourceType: s.allowedTypes?.[0] ?? 'article',
    baseUrl: s.integration.baseUrl,
    ingestPath: s.integration.ingestPath
  };
  const url = `${info.baseUrl}${info.ingestPath}`;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Tài liệu tích hợp</CardTitle>
        <CardDescription>
          Hệ thống nguồn đẩy bài viết sang; platform tự chia đoạn, tạo embedding và đưa vào các chatbot có luật lọc khớp.
          Gửi lại cùng bài với version lớn hơn để cập nhật.
        </CardDescription>
      </CardHeader>
      <CardContent className='grid gap-6 text-sm'>
        {s.integration.baseUrl.includes('localhost') && (
          <Alert>
            <AlertDescription>
              Địa chỉ trong ví dụ đang là {s.integration.baseUrl}. Đặt PUBLIC_BASE_URL trên server thành địa chỉ hệ thống nguồn gọi tới được.
            </AlertDescription>
          </Alert>
        )}

        <section className='grid gap-2'>
          <h3 className='font-semibold'>1. Gọi API</h3>
          <Table>
            <TableBody>
              <TableRow><TableCell className='w-48 font-medium'>Thêm hoặc cập nhật</TableCell><TableCell><code>POST {url}</code></TableCell></TableRow>
              <TableRow><TableCell className='font-medium'>Xóa bài</TableCell><TableCell><code>DELETE {url}/:id?sourceType=…&version=…&language=vi</code></TableCell></TableRow>
              <TableRow><TableCell className='font-medium'>Xem bài đã đẩy</TableCell><TableCell><code>GET {url}?status=&language=&limit=&cursor=</code></TableCell></TableRow>
              <TableRow><TableCell className='font-medium'>Giới hạn</TableCell><TableCell>{s.integration.maxItemsPerRequest} bài mỗi request, body tối đa {s.integration.maxBodyMb} MB</TableCell></TableRow>
              <TableRow><TableCell className='font-medium'>Loại nội dung (sourceType)</TableCell><TableCell>{s.allowedTypes?.length ? s.allowedTypes.join(', ') : 'Mọi loại'}</TableCell></TableRow>
            </TableBody>
          </Table>
        </section>

        <section className='grid gap-2'>
          <h3 className='font-semibold'>2. Ký request (HMAC-SHA256)</h3>
          <p>Mỗi request gửi 4 header. Chữ ký là HMAC-SHA256 dạng hex, khóa là secret, nội dung là 5 phần nối bằng ký tự xuống dòng:</p>
          <CodeBlock label='Chuỗi cần ký' code={'timestamp + "\\n" + nonce + "\\n" + METHOD + "\\n" + pathAndQuery + "\\n" + rawBody'} />
          <Table>
            <TableHeader>
              <TableRow><TableHead>Header</TableHead><TableHead>Giá trị</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              <TableRow><TableCell><code>X-Source-Id</code></TableCell><TableCell><code>{s.sourceId}</code></TableCell></TableRow>
              <TableRow><TableCell><code>X-Timestamp</code></TableCell><TableCell>Unix time tính bằng giây; lệch quá {s.integration.signatureWindowSec} giây so với server sẽ bị từ chối</TableCell></TableRow>
              <TableRow><TableCell><code>X-Nonce</code></TableCell><TableCell>Chuỗi ngẫu nhiên mỗi request (khuyến nghị)</TableCell></TableRow>
              <TableRow><TableCell><code>X-Signature</code></TableCell><TableCell>Chữ ký hex, chữ thường</TableCell></TableRow>
            </TableBody>
          </Table>
          <ul className='text-muted-foreground list-disc space-y-1 ps-5'>
            <li><b>pathAndQuery</b> là đường dẫn cùng query đúng như gửi đi, không gồm tên miền (ví dụ <code>{info.ingestPath}</code>).</li>
            <li><b>rawBody</b> phải là đúng chuỗi byte gửi đi. Request GET và DELETE dùng chuỗi rỗng.</li>
            <li>Đồng hồ máy chủ nguồn cần đồng bộ (NTP).</li>
          </ul>
        </section>

        <section className='grid gap-2'>
          <h3 className='font-semibold'>3. Nội dung gửi</h3>
          <CodeBlock label='JSON' code={samplePayload(info)} />
          <Table>
            <TableHeader>
              <TableRow><TableHead>Trường</TableHead><TableHead>Bắt buộc</TableHead><TableHead>Ý nghĩa</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              <TableRow><TableCell><code>id</code></TableCell><TableCell>Có</TableCell><TableCell>Mã bài ở hệ thống nguồn (chuỗi)</TableCell></TableRow>
              <TableRow><TableCell><code>language</code></TableCell><TableCell>Có</TableCell><TableCell><code>vi</code> hoặc <code>en</code>; cùng một id có thể có nhiều ngôn ngữ</TableCell></TableRow>
              <TableRow><TableCell><code>title</code>, <code>content</code></TableCell><TableCell>Có</TableCell><TableCell>Nội dung là HTML hoặc văn bản; thẻ h1-h3 được dùng để chia đoạn</TableCell></TableRow>
              <TableRow><TableCell><code>version</code></TableCell><TableCell>Có</TableCell><TableCell>Số tăng dần, thường là updatedAt tính bằng ms. Bản có version nhỏ hơn hoặc bằng bản đang lưu sẽ bị bỏ qua</TableCell></TableRow>
              <TableRow><TableCell><code>category</code>, <code>metadata.tags</code></TableCell><TableCell>Không</TableCell><TableCell>Dùng cho luật lọc của chatbot</TableCell></TableRow>
              <TableRow><TableCell><code>visibility</code></TableCell><TableCell>Không</TableCell><TableCell>Chỉ bài <code>public</code> được chatbot dùng</TableCell></TableRow>
              <TableRow><TableCell><code>metadata.url</code></TableCell><TableCell>Không</TableCell><TableCell>Link bài gốc, chatbot có thể dẫn nguồn</TableCell></TableRow>
            </TableBody>
          </Table>
        </section>

        <section className='grid gap-2'>
          <h3 className='font-semibold'>4. Code mẫu</h3>
          <p className='text-muted-foreground'>Secret đọc từ biến môi trường <code>GST_AI_SECRET</code>; đừng ghi thẳng vào code.</p>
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
        </section>

        <section className='grid gap-2'>
          <h3 className='font-semibold'>5. Phản hồi và lỗi thường gặp</h3>
          <Table>
            <TableHeader>
              <TableRow><TableHead className='w-24'>Mã</TableHead><TableHead>Ý nghĩa</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              <TableRow><TableCell>202</TableCell><TableCell>Đã nhận. Body có <code>accepted</code>, <code>ignored</code> (version cũ hoặc nội dung không đổi), <code>failed</code> và kết quả từng bài; bài được xử lý ngầm trong vài giây</TableCell></TableRow>
              <TableRow><TableCell>400</TableCell><TableCell>Body sai: thiếu trường, sourceId không khớp X-Source-Id, sourceType không được phép, quá số bài mỗi request</TableCell></TableRow>
              <TableRow><TableCell>401</TableCell><TableCell>Chữ ký sai (thường do ký khác body gửi đi, sai path), timestamp lệch giờ, hoặc nguồn không tồn tại hoặc đã tắt</TableCell></TableRow>
              <TableRow><TableCell>413</TableCell><TableCell>Body quá {s.integration.maxBodyMb} MB, hãy chia nhỏ batch</TableCell></TableRow>
            </TableBody>
          </Table>
          <p className='text-muted-foreground'>
            Tiến độ xử lý xem ở trang <Link href='/dashboard' className='underline'>Tổng quan</Link> và{' '}
            <Link href='/dashboard/jobs' className='underline'>Job lỗi</Link>. Gửi lại cùng dữ liệu không tạo bản trùng.
          </p>
        </section>
      </CardContent>
    </Card>
  );
}

export default function SourceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const source = useQuery({ queryKey: ['source', id], queryFn: () => api<SourceDetail>(`sources/${encodeURIComponent(id)}`) });
  const s = source.data;

  return (
    <>
      <PageHeader
        title={s ? s.name : id}
        description={s ? `Nguồn ${s.sourceId} · tạo ${formatDate(s.createdAt)}` : undefined}
        action={
          <Button variant='outline' nativeButton={false} render={<Link href='/dashboard/sources' />}>
            Quay lại
          </Button>
        }
      />
      {source.error && <p className='text-destructive text-sm'>{source.error.message}</p>}
      {s && (
        <>
          <div>
            <Badge variant={s.status === 'active' ? 'secondary' : 'outline'}>{s.status}</Badge>
          </div>
          <SecretCard sourceId={s.sourceId} />
          <Docs s={s} />
        </>
      )}
    </>
  );
}
