'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useConfirm } from '@/components/admin/confirm';
import { FormField } from '@/components/admin/form-field';
import { RowActions } from '@/components/admin/row-actions';
import { DataTable, type Column } from '@/components/data-table/data-table';
import { FilterSelect } from '@/components/data-table/filter-select';
import { Icons } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useListParams } from '@/hooks/use-list-params';
import { api, type Collection, type Paginated, type Source, type SuggestedQuestion } from '@/lib/api';

type Editing = { question?: SuggestedQuestion };
type ArticleOption = { id: number; title: string };

/** Ô tìm bài với danh sách kết quả ngay bên dưới; chọn xong thu lại thành một dòng. */
function ArticlePicker({ sourceId, value, onChange }: { sourceId: string; value: ArticleOption | null; onChange: (a: ArticleOption | null) => void }) {
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);
  const articles = useQuery({
    queryKey: ['question-articles', sourceId, term],
    queryFn: () => api<ArticleOption[]>(`questions/articles?sourceId=${encodeURIComponent(sourceId)}&search=${encodeURIComponent(term)}`),
    enabled: !value
  });

  if (value) {
    return (
      <div className='border-primary bg-primary/5 flex items-center gap-3 rounded-lg border p-3'>
        <Icons.post className='text-primary size-4 shrink-0' />
        <div className='min-w-0 flex-1'>
          <p className='text-sm font-medium break-words'>{value.title}</p>
        </div>
        <Button type='button' size='sm' variant='ghost' onClick={() => onChange(null)}>
          Đổi bài
        </Button>
      </div>
    );
  }

  return (
    <div className='overflow-hidden rounded-lg border'>
      <div className='relative border-b'>
        <Icons.search className='text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2' />
        <Input
          id='article'
          autoFocus
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          // Enter trong ô tìm không được gửi cả biểu mẫu.
          onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
          placeholder='Tìm theo tiêu đề bài…'
          className='border-0 ps-9 shadow-none focus-visible:ring-0'
        />
      </div>
      <ul className='max-h-56 overflow-y-auto p-1'>
        {articles.data?.map((a) => (
          <li key={a.id}>
            <button type='button' onClick={() => onChange(a)} className='hover:bg-muted focus-visible:bg-muted w-full rounded-md px-2.5 py-2 text-left outline-none'>
              <span className='block text-sm break-words'>{a.title}</span>
            </button>
          </li>
        ))}
        {!articles.data?.length && (
          <li className='text-muted-foreground px-2.5 py-6 text-center text-sm'>
            {articles.error ? articles.error.message : articles.isLoading ? 'Đang tìm…' : 'Không tìm thấy bài nào'}
          </li>
        )}
      </ul>
    </div>
  );
}

/** Thêm hoặc sửa một câu hỏi. Không có `articleId` thì phải chọn bài. */
function QuestionDialog({ editing, articleId, onClose, onSaved }: { editing: Editing; articleId?: number; onClose: () => void; onSaved: () => void }) {
  const current = editing.question;
  const needArticle = !current && !articleId;
  const [text, setText] = useState(current?.question ?? '');
  const [article, setArticle] = useState<ArticleOption | null>(null);
  const [sourceId, setSourceId] = useState('');
  // API chỉ trả nguồn mà tài khoản được thấy (tài khoản doanh nghiệp: nguồn của doanh nghiệp mình).
  const sources = useQuery({
    queryKey: ['sources', 'all'],
    queryFn: () => api<Paginated<Source>>('sources?limit=100'),
    select: (r) => r.data,
    enabled: needArticle
  });
  const sourceItems = (sources.data ?? []).map((s) => ({ value: s.sourceId, label: s.name }));
  const save = useMutation({
    mutationFn: () =>
      current
        ? api(`questions/${current.id}`, { method: 'PUT', body: { question: text } })
        : api('questions', { method: 'POST', body: { question: text, articleId: articleId ?? article?.id } }),
    onSuccess: () => {
      toast.success('Đã lưu câu hỏi');
      onSaved();
      onClose();
    },
    onError: (e) => toast.error(e.message)
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className='sm:max-w-lg'>
        <DialogHeader>
          <DialogTitle>{current ? 'Sửa câu hỏi' : 'Thêm câu hỏi'}</DialogTitle>
        </DialogHeader>
        <form
          className='grid gap-4'
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          {needArticle && (
            <>
              <FormField label='Nguồn dữ liệu' htmlFor='source' hint={sources.data && !sources.data.length ? 'Chưa có nguồn nào bạn được dùng.' : undefined}>
                <Select
                  items={sourceItems}
                  value={sourceId || null}
                  onValueChange={(v) => {
                    setSourceId(v ? String(v) : '');
                    setArticle(null);
                  }}
                >
                  <SelectTrigger id='source' className='w-full'>
                    <SelectValue placeholder={sources.isLoading ? 'Đang tải…' : 'Chọn nguồn dữ liệu'} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {sourceItems.map((s) => (
                        <SelectItem key={s.value} value={s.value}>
                          {s.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </FormField>
              {sourceId && (
                <FormField label='Bài chứa câu trả lời' htmlFor='article'>
                  <ArticlePicker key={sourceId} sourceId={sourceId} value={article} onChange={setArticle} />
                </FormField>
              )}
            </>
          )}
          <FormField label='Câu hỏi' htmlFor='question' hint='Viết như người dùng sẽ hỏi. Bài phải trả lời được câu này.'>
            <Input id='question' value={text} onChange={(e) => setText(e.target.value)} maxLength={160} required />
          </FormField>
          <DialogFooter>
            <Button type='button' variant='outline' onClick={onClose}>
              Hủy
            </Button>
            <Button type='submit' disabled={save.isPending || !text.trim() || (needArticle && !article)}>
              Lưu
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Danh sách câu hỏi gợi ý; dùng cho trang quản lý chung và trang một bài (`articleId`). */
export function QuestionTable({ articleId }: { articleId?: number }) {
  const list = useListParams({ filterKeys: ['slug', 'origin', 'status'], prefix: articleId ? 'q_' : '' });
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [editing, setEditing] = useState<Editing | null>(null);
  const collections = useQuery({
    queryKey: ['collections', 'all'],
    queryFn: () => api<Paginated<Collection>>('collections?limit=100'),
    select: (r) => r.data,
    enabled: !articleId
  });
  const query = articleId ? `${list.query}&articleId=${articleId}` : list.query;
  const rows = useQuery({
    queryKey: ['questions', query],
    queryFn: () => api<Paginated<SuggestedQuestion>>(`questions?${query}`),
    placeholderData: keepPreviousData
  });
  const refresh = () => void qc.invalidateQueries({ queryKey: ['questions'] });
  const change = useMutation({
    mutationFn: (v: { id: number; status?: 'active' | 'hidden'; remove?: boolean }) =>
      v.remove ? api(`questions/${v.id}`, { method: 'DELETE' }) : api(`questions/${v.id}`, { method: 'PUT', body: { status: v.status } }),
    onSuccess: refresh,
    onError: (e) => toast.error(e.message)
  });

  const columns: Column<SuggestedQuestion>[] = [
    { id: 'question', header: 'Câu hỏi', sortKey: 'question', hideable: false, className: 'max-w-md', cell: (r) => <span className='block font-medium whitespace-normal'>{r.question}</span> },
    ...(articleId
      ? []
      : [
          {
            id: 'article',
            header: 'Bài nguồn',
            sortKey: 'article',
            className: 'max-w-xs',
            cell: (r: SuggestedQuestion) => (
              <Link href={`/dashboard/sources/${encodeURIComponent(r.sourceId)}/articles/${r.articleId}`} className='block truncate hover:underline' title={r.articleTitle}>
                {r.articleTitle}
              </Link>
            )
          }
        ]),
    { id: 'origin', header: 'Loại', cell: (r) => <Badge variant='outline'>{r.origin === 'manual' ? 'Thêm tay' : 'Tự sinh'}</Badge> },
    { id: 'status', header: 'Trạng thái', cell: (r) => <Badge variant={r.status === 'active' ? 'default' : 'secondary'}>{r.status === 'active' ? 'Đang hiện' : 'Đã ẩn'}</Badge> },
    {
      id: 'actions',
      header: '',
      hideable: false,
      align: 'right',
      cell: (r) => (
        <RowActions
          actions={[
            { label: 'Sửa', icon: Icons.edit, onClick: () => setEditing({ question: r }) },
            { label: r.status === 'active' ? 'Ẩn' : 'Hiện lại', icon: Icons.eye, onClick: () => change.mutate({ id: r.id, status: r.status === 'active' ? 'hidden' : 'active' }) },
            ...(r.origin === 'manual'
              ? [
                  {
                    label: 'Xóa',
                    icon: Icons.trash,
                    destructive: true,
                    onClick: async () => {
                      if (await confirm({ title: 'Xóa câu hỏi?', description: r.question, confirmLabel: 'Xóa', destructive: true }))
                        change.mutate({ id: r.id, remove: true });
                    }
                  }
                ]
              : [])
          ]}
        />
      )
    }
  ];

  return (
    <>
      <DataTable
        list={list}
        data={rows.data?.data}
        meta={rows.data?.meta}
        loading={rows.isLoading}
        error={rows.error}
        rowKey={(r) => String(r.id)}
        searchPlaceholder='Tìm câu hỏi…'
        filters={
          <>
            {!articleId && (
              <FilterSelect
                label='Mọi chatbot'
                items={(collections.data ?? []).map((c) => ({ value: c.slug, label: c.name }))}
                value={list.filters.slug}
                onChange={(slug) => list.set({ slug })}
              />
            )}
            <FilterSelect
              label='Mọi loại'
              items={[
                { value: 'auto', label: 'Tự sinh' },
                { value: 'manual', label: 'Thêm tay' }
              ]}
              value={list.filters.origin}
              onChange={(origin) => list.set({ origin })}
            />
            <FilterSelect
              label='Mọi trạng thái'
              items={[
                { value: 'active', label: 'Đang hiện' },
                { value: 'hidden', label: 'Đã ẩn' }
              ]}
              value={list.filters.status}
              onChange={(status) => list.set({ status })}
            />
          </>
        }
        actions={
          <Button className='h-9' onClick={() => setEditing({})}>
            <Icons.add />
            Thêm câu hỏi
          </Button>
        }
        empty={{
          icon: Icons.help,
          title: 'Chưa có câu hỏi',
          description: 'Câu hỏi được sinh khi bài thuộc một chatbot đã bật gợi ý được nạp, sửa hoặc được tra đến. Bạn cũng có thể thêm tay.'
        }}
        columns={columns}
      />
      {editing && <QuestionDialog editing={editing} articleId={articleId} onClose={() => setEditing(null)} onSaved={refresh} />}
    </>
  );
}
