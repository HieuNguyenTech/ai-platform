'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/admin/page-header';
import { ChatSettingsDialog } from '@/components/admin/chat-settings-dialog';
import { SecretDialog } from '@/components/admin/secret-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/components/ui/table';
import { api, formatDate, type Collection, type CollectionRules } from '@/lib/api';

const RULE_FIELDS: { key: keyof CollectionRules; label: string; placeholder: string }[] = [
  { key: 'sourceIds', label: 'Nguồn', placeholder: 'blog, shop' },
  { key: 'sourceTypes', label: 'Loại nội dung', placeholder: 'article' },
  { key: 'languages', label: 'Ngôn ngữ', placeholder: 'vi, en' },
  { key: 'categories', label: 'Danh mục', placeholder: 'tin-tuc' },
  { key: 'tags', label: 'Thẻ', placeholder: 'khuyen-mai' }
];

const splitList = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);

function RulesSummary({ rules }: { rules: CollectionRules }) {
  const parts = RULE_FIELDS.filter((f) => rules[f.key]?.length);
  if (!parts.length) return <Badge variant='outline'>Toàn bộ dữ liệu</Badge>;
  return (
    <div className='flex flex-wrap gap-1'>
      {parts.map((f) => (
        <Badge key={f.key} variant='secondary'>
          {f.label}: {rules[f.key]!.join(', ')}
        </Badge>
      ))}
    </div>
  );
}

type Editing = { mode: 'create' } | { mode: 'edit'; item: Collection };
type Saved = Collection & { created: boolean; apiKey?: string; difyEndpointPath: string };

export default function CollectionsPage() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [deleting, setDeleting] = useState<Collection | null>(null);
  const [secret, setSecret] = useState<{ key: string; slug: string } | null>(null);
  const [chatSlug, setChatSlug] = useState<string | null>(null);
  const list = useQuery({ queryKey: ['collections'], queryFn: () => api<Collection[]>('collections') });
  const refresh = () => qc.invalidateQueries({ queryKey: ['collections'] });

  const save = useMutation({
    mutationFn: ({ slug, ...body }: { slug: string; name: string; rules: CollectionRules; allowAll: boolean }) =>
      api<Saved>(`collections/${encodeURIComponent(slug)}`, { method: 'PUT', body }),
    onSuccess: (r) => {
      setEditing(null);
      if (r.apiKey) setSecret({ key: r.apiKey, slug: r.slug });
      else toast.success(`Đã lưu, khớp ${r.matchingArticles} bài`);
    },
    onError: (e) => toast.error(e.message),
    onSettled: refresh
  });
  const rotate = useMutation({
    mutationFn: (slug: string) =>
      api<{ slug: string; apiKey: string }>(`collections/${encodeURIComponent(slug)}/rotate-key`, { method: 'POST' }),
    onSuccess: (r) => setSecret({ key: r.apiKey, slug: r.slug }),
    onError: (e) => toast.error(e.message)
  });
  const remove = useMutation({
    mutationFn: (slug: string) => api(`collections/${encodeURIComponent(slug)}`, { method: 'DELETE' }),
    onSuccess: () => {
      setDeleting(null);
      toast.success('Đã xóa');
    },
    onError: (e) => toast.error(e.message),
    onSettled: refresh
  });

  const current = editing?.mode === 'edit' ? editing.item : null;

  return (
    <>
      <PageHeader
        title='Chatbot (collection)'
        description='Mỗi chatbot là một bộ lọc trên kho chung, có link và khóa riêng. Trong một trường là OR, giữa các trường là AND.'
        action={<Button onClick={() => setEditing({ mode: 'create' })}>Thêm chatbot</Button>}
      />
      <Card>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Slug</TableHead>
                <TableHead>Tên</TableHead>
                <TableHead>Luật lọc</TableHead>
                <TableHead>Chat</TableHead>
                <TableHead className='text-right'>Số bài khớp</TableHead>
                <TableHead>Cập nhật</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.isLoading && (
                <TableRow>
                  <TableCell colSpan={7} className='text-muted-foreground text-center'>Đang tải…</TableCell>
                </TableRow>
              )}
              {list.data?.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className='text-muted-foreground text-center'>Chưa có chatbot nào</TableCell>
                </TableRow>
              )}
              {list.data?.map((c) => (
                <TableRow key={c.slug}>
                  <TableCell className='font-mono text-sm'>{c.slug}</TableCell>
                  <TableCell>{c.name}</TableCell>
                  <TableCell><RulesSummary rules={c.rules} /></TableCell>
                  <TableCell>
                    <Badge variant={c.chatEnabled ? 'default' : 'outline'}>{c.chatEnabled ? 'Đang bật' : 'Tắt'}</Badge>
                  </TableCell>
                  <TableCell className='text-right tabular-nums'>{c.matchingArticles}</TableCell>
                  <TableCell>{formatDate(c.updatedAt)}</TableCell>
                  <TableCell>
                    <div className='flex justify-end gap-2'>
                      <Button size='sm' onClick={() => setChatSlug(c.slug)}>Chat & nhúng</Button>
                      <Button size='sm' variant='outline' onClick={() => setEditing({ mode: 'edit', item: c })}>Sửa</Button>
                      <Button
                        size='sm'
                        variant='outline'
                        disabled={rotate.isPending}
                        onClick={() => {
                          if (confirm(`Cấp khóa mới cho "${c.slug}"? Khóa cũ mất hiệu lực ngay.`)) rotate.mutate(c.slug);
                        }}
                      >
                        Cấp khóa mới
                      </Button>
                      <Button size='sm' variant='destructive' onClick={() => setDeleting(c)}>Xóa</Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {list.error && <p className='text-destructive mt-2 text-sm'>{list.error.message}</p>}
        </CardContent>
      </Card>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className='sm:max-w-lg'>
          <form
            key={current?.slug ?? 'new'}
            className='grid gap-4'
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const rules: CollectionRules = {};
              for (const { key } of RULE_FIELDS) {
                const v = splitList(String(f.get(key) ?? ''));
                if (v.length) rules[key] = v;
              }
              save.mutate({
                slug: current?.slug ?? String(f.get('slug')).trim(),
                name: String(f.get('name')).trim(),
                rules,
                allowAll: f.get('allowAll') === 'on'
              });
            }}
          >
            <DialogHeader>
              <DialogTitle>{current ? `Sửa ${current.slug}` : 'Thêm chatbot'}</DialogTitle>
              <DialogDescription>
                {current ? 'Khóa hiện tại giữ nguyên.' : 'Khóa API sẽ hiện một lần sau khi tạo.'}
              </DialogDescription>
            </DialogHeader>
            {!current && (
              <div className='grid gap-2'>
                <Label htmlFor='slug'>Slug</Label>
                <Input id='slug' name='slug' placeholder='tu-van-ban-hang' required pattern='[a-z0-9][a-z0-9_\-]{1,99}' />
              </div>
            )}
            <div className='grid gap-2'>
              <Label htmlFor='name'>Tên</Label>
              <Input id='name' name='name' defaultValue={current?.name} required />
            </div>
            <div className='grid gap-3 sm:grid-cols-2'>
              {RULE_FIELDS.map((f) => (
                <div key={f.key} className='grid gap-2'>
                  <Label htmlFor={f.key}>{f.label}</Label>
                  <Input id={f.key} name={f.key} placeholder={f.placeholder} defaultValue={current?.rules[f.key]?.join(', ')} />
                </div>
              ))}
            </div>
            <p className='text-muted-foreground text-xs'>Cách nhau bằng dấu phẩy. Để trống trường nào là không lọc theo trường đó.</p>
            <Label className='flex items-center gap-2 font-normal'>
              <Checkbox name='allowAll' />
              Cho phép đọc toàn bộ dữ liệu khi không có luật nào
            </Label>
            <DialogFooter>
              <Button type='button' variant='outline' onClick={() => setEditing(null)}>Hủy</Button>
              <Button type='submit' disabled={save.isPending}>Lưu</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Xóa chatbot {deleting?.slug}?</DialogTitle>
            <DialogDescription>
              Dify và các client đang dùng khóa của chatbot này sẽ không truy vấn được nữa. Dữ liệu bài viết không bị xóa.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant='outline' onClick={() => setDeleting(null)}>Hủy</Button>
            <Button variant='destructive' disabled={remove.isPending} onClick={() => deleting && remove.mutate(deleting.slug)}>
              Xóa
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <SecretDialog
        title='Khóa API của chatbot'
        value={secret?.key ?? null}
        onClose={() => setSecret(null)}
        extra={
          secret && (
            <p className='text-muted-foreground text-sm'>
              Trong Dify: API Endpoint = <code>{'<địa chỉ platform>'}/api/v1/kb/{secret.slug}</code>, API Key = khóa ở trên.
            </p>
          )
        }
      />
      <ChatSettingsDialog slug={chatSlug} onClose={() => setChatSlug(null)} />
    </>
  );
}
