'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { use, useState } from 'react';
import { toast } from 'sonner';
import { useConfirm } from '@/components/admin/confirm';
import { FormField, splitList } from '@/components/admin/form-field';
import { PageHeader } from '@/components/admin/page-header';
import { QuestionTable } from '@/components/admin/question-table';
import { Section } from '@/components/admin/section';
import { StatusBadge } from '@/components/admin/status-badge';
import { Icons } from '@/components/icons';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { api, type ArticleChunk, type ArticleDetail } from '@/lib/api';
import { formatDate, formatNumber, formatRelative } from '@/lib/format';

function Meta({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className='grid gap-0.5'>
      <span className='text-muted-foreground text-xs'>{label}</span>
      <span className='min-w-0 truncate text-sm font-medium'>{children}</span>
    </div>
  );
}

function ArticleForm({ a, onSaved }: { a: ArticleDetail; onSaved: () => void }) {
  const [preview, setPreview] = useState(false);
  const [content, setContent] = useState(a.content);
  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => api<{ changed: boolean }>(`articles/${a.id}`, { method: 'PUT', body }),
    onSuccess: (r) => {
      toast.success(r.changed ? 'Đã lưu. Bài đang được chia đoạn và tạo embedding lại.' : 'Không có thay đổi');
      onSaved();
    },
    onError: (e) => toast.error(e.message)
  });

  return (
    <Section
      title='Nội dung bài'
      description='Lưu xong, bài được chia đoạn và tạo embedding lại trong vài giây.'
    >
      <form
        className='grid gap-5'
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          save.mutate({
            title: String(f.get('title')),
            content,
            summary: String(f.get('summary') ?? ''),
            category: String(f.get('category') ?? ''),
            visibility: String(f.get('visibility')),
            tags: splitList(String(f.get('tags') ?? '')),
            url: String(f.get('url') ?? '')
          });
        }}
      >
        <Alert>
          <Icons.info />
          <AlertDescription>
            Nếu hệ thống nguồn gửi lại bài này với version mới hơn, bản sửa ở đây sẽ bị ghi đè. Sửa lâu dài thì nên sửa ở hệ thống nguồn.
          </AlertDescription>
        </Alert>
        <FormField label='Tiêu đề' htmlFor='title'>
          <Input id='title' name='title' defaultValue={a.title} required />
        </FormField>
        <div className='grid gap-4 sm:grid-cols-2 lg:grid-cols-4'>
          <FormField label='Danh mục' htmlFor='category' optional>
            <Input id='category' name='category' defaultValue={a.category ?? ''} />
          </FormField>
          <FormField label='Thẻ' htmlFor='tags' optional hint='Cách nhau bằng dấu phẩy'>
            <Input id='tags' name='tags' defaultValue={a.metadata.tags?.join(', ') ?? ''} />
          </FormField>
          <FormField label='Hiển thị' htmlFor='visibility' hint='Chỉ bài công khai được chatbot dùng'>
            <NativeSelect id='visibility' name='visibility' defaultValue={a.visibility} className='w-full'>
              <NativeSelectOption value='public'>Công khai</NativeSelectOption>
              <NativeSelectOption value='internal'>Nội bộ</NativeSelectOption>
              <NativeSelectOption value='private'>Riêng tư</NativeSelectOption>
            </NativeSelect>
          </FormField>
          <FormField label='Link bài gốc' htmlFor='url' optional>
            <Input id='url' name='url' type='url' defaultValue={a.metadata.url ?? ''} />
          </FormField>
        </div>
        <FormField label='Tóm tắt' htmlFor='summary' optional>
          <Textarea id='summary' name='summary' rows={2} defaultValue={a.summary ?? ''} />
        </FormField>
        <div className='grid gap-1.5'>
          <div className='flex items-center justify-between'>
            <span className='text-sm font-medium'>Nội dung (HTML hoặc văn bản)</span>
            <Button type='button' size='sm' variant='ghost' onClick={() => setPreview(!preview)}>
              {preview ? <Icons.edit /> : <Icons.eye />}
              {preview ? 'Sửa' : 'Xem trước'}
            </Button>
          </div>
          {preview ? (
            <div
              className='prose prose-sm dark:prose-invert bg-background max-h-[32rem] max-w-none overflow-auto rounded-md border p-4 [&_h1]:text-lg [&_h1]:font-medium [&_h2]:mt-4 [&_h2]:font-medium [&_h3]:font-medium [&_p]:my-2'
              // Chỉ quản trị viên xem nội dung do chính hệ thống của mình gửi lên.
              dangerouslySetInnerHTML={{ __html: content.replace(/<script[\s\S]*?<\/script>/gi, '') }}
            />
          ) : (
            <Textarea value={content} onChange={(e) => setContent(e.target.value)} rows={18} className='font-mono text-xs leading-relaxed' required />
          )}
          <p className='text-muted-foreground text-xs'>Thẻ h1–h3 dùng để chia đoạn. {formatNumber(content.length)} ký tự.</p>
        </div>
        <div className='flex justify-end gap-2'>
          <Button type='submit' disabled={save.isPending}>
            <Icons.check />
            {save.isPending ? 'Đang lưu…' : 'Lưu và tạo embedding lại'}
          </Button>
        </div>
      </form>
    </Section>
  );
}

function ChunkCard({ articleId, c, onSaved }: { articleId: number; c: ArticleChunk; onSaved: () => void }) {
  const [editing, setEditing] = useState(false);
  const [showVec, setShowVec] = useState(false);
  const save = useMutation({
    mutationFn: (body: { heading: string; content: string }) => api(`articles/${articleId}/chunks/${c.index}`, { method: 'PUT', body }),
    onSuccess: () => {
      toast.success(`Đã lưu đoạn #${c.index + 1} và tạo embedding mới`);
      setEditing(false);
      onSaved();
    },
    onError: (e) => toast.error(e.message)
  });

  return (
    <div className='bg-background grid gap-3 rounded-lg border p-4'>
      <div className='flex flex-wrap items-center gap-2'>
        <span className='bg-muted text-muted-foreground rounded-md px-2 py-0.5 font-mono text-xs font-medium'>#{c.index + 1}</span>
        <span className='font-medium'>{c.heading ?? <span className='text-muted-foreground italic'>Không có tiêu đề đoạn</span>}</span>
        <span className='text-muted-foreground text-xs'>
          {formatNumber(c.chars)} ký tự · vector {c.embedding.dims} chiều · tạo {formatRelative(c.createdAt)}
        </span>
        <div className='ms-auto flex gap-1'>
          <Button size='sm' variant='ghost' onClick={() => setShowVec(!showVec)}>
            <Icons.code />
            Vector
          </Button>
          {!editing && (
            <Button size='sm' variant='outline' onClick={() => setEditing(true)}>
              <Icons.edit />
              Sửa đoạn
            </Button>
          )}
        </div>
      </div>
      {editing ? (
        <form
          className='grid gap-3'
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            save.mutate({ heading: String(f.get('heading')), content: String(f.get('content')) });
          }}
        >
          <Input name='heading' defaultValue={c.heading ?? ''} placeholder='Tiêu đề đoạn (không bắt buộc)' />
          <Textarea name='content' defaultValue={c.content} rows={6} required className='text-sm' />
          <div className='flex justify-end gap-2'>
            <Button type='button' variant='outline' size='sm' onClick={() => setEditing(false)}>Hủy</Button>
            <Button type='submit' size='sm' disabled={save.isPending}>{save.isPending ? 'Đang tạo embedding…' : 'Lưu đoạn'}</Button>
          </div>
        </form>
      ) : (
        <p className='text-sm leading-relaxed whitespace-pre-wrap'>{c.content}</p>
      )}
      {showVec && (
        <div className='bg-muted/50 rounded-md p-3 font-mono text-xs'>
          <span className='text-muted-foreground'>
            {c.embedding.dims} chiều, độ dài {c.embedding.norm}. 12 giá trị đầu:
          </span>
          <div className='mt-1 break-all'>[{c.embedding.head.join(', ')}, …]</div>
        </div>
      )}
    </div>
  );
}

export default function ArticlePage({ params }: { params: Promise<{ id: string; articleId: string }> }) {
  const { id, articleId } = use(params);
  const qc = useQueryClient();
  const router = useRouter();
  const confirm = useConfirm();
  const back = `/dashboard/sources/${encodeURIComponent(id)}`;
  const key = ['article', articleId];
  const article = useQuery({
    queryKey: key,
    queryFn: () => api<ArticleDetail>(`articles/${articleId}`),
    // Đang chờ xử lý thì tự làm mới để thấy các đoạn mới.
    refetchInterval: (q) => (q.state.data && ['pending'].includes(q.state.data.status) ? 2000 : false)
  });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: key });
    void qc.invalidateQueries({ queryKey: ['articles', id] });
  };
  const reindex = useMutation({
    mutationFn: () => api(`articles/${articleId}/reindex`, { method: 'POST' }),
    onSuccess: () => (toast.success('Đã đưa bài vào hàng đợi xử lý lại'), refresh()),
    onError: (e) => toast.error(e.message)
  });
  const remove = useMutation({
    mutationFn: () => api(`articles/${articleId}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Đã xóa bài khỏi chatbot');
      refresh();
      router.push(back);
    },
    onError: (e) => toast.error(e.message)
  });
  const a = article.data;

  return (
    <>
      <PageHeader
        icon={Icons.post}
        title={a ? a.title : <Skeleton className='h-7 w-72' />}
        description={
          a && (
            <span className='flex flex-wrap items-center gap-2'>
              <span className='font-mono'>{a.externalId}</span>·<StatusBadge status={a.status} />
              {a.metadata.url && (
                <>
                  ·
                  <a href={a.metadata.url} target='_blank' rel='noreferrer' className='inline-flex items-center gap-1 hover:underline'>
                    Bài gốc <Icons.externalLink className='size-3' />
                  </a>
                </>
              )}
            </span>
          )
        }
        actions={
          <>
            <Button variant='outline' nativeButton={false} render={<Link href={back} />}>
              <Icons.chevronLeft />
              {id}
            </Button>
            {a && a.status !== 'deleted' && (
              <>
                <Button variant='outline' disabled={reindex.isPending} onClick={() => reindex.mutate()}>
                  <Icons.refresh />
                  Xử lý lại
                </Button>
                <Button
                  variant='outline'
                  className='text-destructive'
                  onClick={async () => {
                    if (
                      await confirm({
                        title: 'Xóa bài khỏi chatbot?',
                        description: 'Các đoạn embedding bị xóa, chatbot không dùng bài này nữa. Hệ thống nguồn gửi lại bài với version mới hơn sẽ khôi phục.',
                        confirmLabel: 'Xóa bài',
                        destructive: true
                      })
                    )
                      remove.mutate();
                  }}
                >
                  <Icons.trash />
                  Xóa
                </Button>
              </>
            )}
          </>
        }
      />
      {article.error && <p className='text-destructive text-sm'>{article.error.message}</p>}
      {a && (
        <>
          <Section>
            <div className='grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6'>
              <Meta label='Loại / ngôn ngữ'>{a.sourceType} · {a.language.toUpperCase()}</Meta>
              <Meta label='Danh mục'>{a.category ?? '—'}</Meta>
              <Meta label='Thẻ'>{a.metadata.tags?.length ? a.metadata.tags.join(', ') : '—'}</Meta>
              <Meta label='Version nguồn'>{a.sourceVersion}</Meta>
              <Meta label='Cập nhật'>{formatDate(a.updatedAt)}</Meta>
              <Meta label='Lần xử lý gần nhất'>
                {a.lastJob ? <StatusBadge status={a.lastJob.status} title={a.lastJob.errorMessage ?? ''} /> : '—'}
              </Meta>
            </div>
            {a.lastJob?.status === 'failed' && (
              <Alert variant='destructive' className='mt-4'>
                <Icons.alertCircle />
                <AlertDescription>{a.lastJob.errorMessage}</AlertDescription>
              </Alert>
            )}
          </Section>

          <Tabs defaultValue='chunks' className='gap-4'>
            <TabsList>
              <TabsTrigger value='chunks'>
                <Icons.listNumbers />
                Đoạn embedding ({a.chunks.length})
              </TabsTrigger>
              <TabsTrigger value='content'>
                <Icons.edit />
                Sửa nội dung bài
              </TabsTrigger>
              <TabsTrigger value='questions'>
                <Icons.sparkles />
                Câu hỏi gợi ý
              </TabsTrigger>
            </TabsList>
            <TabsContent value='chunks'>
              <Section
                title='Các đoạn đã tạo embedding'
                description='Chatbot tìm kiếm trên các đoạn này. Mỗi đoạn được ghép với tiêu đề bài rồi chuyển thành vector.'
              >
                {a.status === 'pending' && (
                  <Alert className='mb-4'>
                    <Icons.clock />
                    <AlertDescription>Bài đang chờ xử lý, các đoạn sẽ cập nhật sau vài giây.</AlertDescription>
                  </Alert>
                )}
                <Alert className='mb-4'>
                  <Icons.info />
                  <AlertDescription>
                    Sửa một đoạn có hiệu lực ngay, nhưng sẽ mất khi bài được chia đoạn lại (sửa nội dung bài, xử lý lại, nguồn gửi bản mới).
                  </AlertDescription>
                </Alert>
                {a.chunks.length ? (
                  <div className='grid gap-3'>
                    {a.chunks.map((c) => (
                      <ChunkCard key={`${c.index}-${c.createdAt}`} articleId={a.id} c={c} onSaved={refresh} />
                    ))}
                  </div>
                ) : (
                  <p className='text-muted-foreground py-6 text-center text-sm'>Chưa có đoạn nào.</p>
                )}
              </Section>
            </TabsContent>
            <TabsContent value='questions'>
              <QuestionTable articleId={a.id} />
            </TabsContent>
            <TabsContent value='content'>
              {a.status === 'deleted' ? (
                <p className='text-muted-foreground text-sm'>Bài đã bị xóa, không sửa được.</p>
              ) : (
                <ArticleForm key={a.updatedAt} a={a} onSaved={refresh} />
              )}
            </TabsContent>
          </Tabs>
        </>
      )}
    </>
  );
}
