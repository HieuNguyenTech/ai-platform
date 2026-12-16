'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { FormField, splitList } from './form-field';

type Doc = {
  title: string;
  content?: string;
  format?: 'text' | 'markdown' | 'html';
  file?: { name: string; data: string };
  dealerList?: boolean;
  language?: string;
  category?: string;
  tags?: string[];
};
type Result = { title: string; status: 'accepted' | 'ignored' | 'failed'; reason?: string; key?: string };

/** File đọc ngay trên trình duyệt; .docx/.pdf/.xlsx gửi lên server để đọc chữ. */
const TEXT_EXT: Record<string, Doc['format']> = { txt: 'text', md: 'markdown', markdown: 'markdown', html: 'html', htm: 'html' };
const BINARY_EXT = ['docx', 'pdf', 'xlsx'];
const ACCEPT = [...Object.keys(TEXT_EXT), ...BINARY_EXT].map((e) => `.${e}`).join(',');
const MAX_FILE_MB = 3;
const MAX_FILES = 20; // trùng MAX_IMPORT_DOCS phía server

type Picked = { key: string; file: File; title: string; dealerList?: boolean };

const ext = (name: string) => name.toLowerCase().split('.').pop() ?? '';
const baseName = (name: string) => name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
const fmtSize = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

function readBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

async function fileToDoc(p: Picked): Promise<Doc> {
  const e = ext(p.file.name);
  if (TEXT_EXT[e]) return { title: p.title, content: await p.file.text(), format: TEXT_EXT[e] };
  return { title: p.title, dealerList: p.dealerList, file: { name: p.file.name, data: await readBase64(p.file) } };
}

function FileIcon({ name }: { name: string }) {
  const e = ext(name);
  const Icon = e === 'pdf' ? Icons.fileTypePdf : e === 'docx' ? Icons.fileTypeDoc : Icons.post;
  return (
    <span className='bg-muted text-muted-foreground grid size-9 shrink-0 place-items-center rounded-lg [&>svg]:size-4'>
      <Icon />
    </span>
  );
}

/** Nhập tài liệu thủ công vào một nguồn: soạn trực tiếp hoặc tải file lên. */
export function ImportDialog({ sourceId, open, onClose }: { sourceId: string; open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'file' | 'write'>('file');
  const [files, setFiles] = useState<Picked[]>([]);
  const [dragging, setDragging] = useState(false);
  const [results, setResults] = useState<Result[] | null>(null);
  const input = useRef<HTMLInputElement>(null);
  // Thông tin chung cho mọi tài liệu của lần nhập này.
  const [language, setLanguage] = useState('vi');
  const [category, setCategory] = useState('');
  const [tags, setTags] = useState('');
  // Soạn trực tiếp
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [format, setFormat] = useState<'text' | 'markdown'>('text');

  const reset = () => {
    setFiles([]);
    setResults(null);
    setTitle('');
    setContent('');
  };
  const close = () => {
    reset();
    onClose();
  };

  const run = useMutation({
    mutationFn: async () => {
      const common = { language, category: category.trim() || undefined, tags: splitList(tags) };
      const send = (doc: Doc): Promise<Result> =>
        api<{ results: Result[] }>(`sources/${encodeURIComponent(sourceId)}/import`, {
          method: 'POST',
          body: { documents: [{ ...common, ...doc }] }
        }).then(
          (r) => r.results[0],
          (e: Error) => ({ title: doc.title, status: 'failed' as const, reason: e.message })
        );
      if (tab === 'write') return [await send({ title: title.trim(), content, format })];
      // Mỗi file một request để không vượt giới hạn dung lượng body.
      const out: Result[] = [];
      for (const f of files) out.push({ ...(await send(await fileToDoc(f))), key: f.key });
      return out;
    },
    onSuccess: (results) => {
      qc.invalidateQueries({ queryKey: ['articles', sourceId] });
      qc.invalidateQueries({ queryKey: ['article-counts', sourceId] });
      qc.invalidateQueries({ queryKey: ['source', sourceId] });
      const ok = results.filter((r) => r.status === 'accepted').length;
      if (ok === results.length) {
        toast.success(`Đã nhập ${ok} tài liệu. Bài đang được chia đoạn và tạo embedding.`);
        close();
      } else {
        // Bỏ file đã nhập xong khỏi danh sách để lần thử lại không tạo bài trùng.
        setFiles((cur) => cur.filter((f) => !results.some((r) => r.key === f.key && r.status !== 'failed')));
        setResults(results);
      }
    },
    onError: (e) => toast.error(e.message)
  });

  function addFiles(list: FileList | null) {
    if (!list) return;
    const next: Picked[] = [];
    for (const f of Array.from(list)) {
      const e = ext(f.name);
      if (!TEXT_EXT[e] && !BINARY_EXT.includes(e)) {
        toast.error(`“${f.name}”: chỉ nhận ${ACCEPT.replaceAll(',', ', ')}`);
        continue;
      }
      if (f.size > MAX_FILE_MB * 1024 * 1024) {
        toast.error(`“${f.name}” lớn hơn ${MAX_FILE_MB}MB`);
        continue;
      }
      next.push({ key: `${f.name}-${f.size}-${f.lastModified}`, file: f, title: baseName(f.name) });
    }
    setFiles((cur) => {
      const merged = [...cur, ...next.filter((n) => !cur.some((c) => c.key === n.key))];
      if (merged.length > MAX_FILES) toast.error(`Tối đa ${MAX_FILES} file mỗi lần`);
      return merged.slice(0, MAX_FILES);
    });
    setResults(null);
    if (input.current) input.current.value = '';
  }

  const canSubmit =
    tab === 'write' ? title.trim() && content.trim() : files.length > 0 && files.every((f) => f.title.trim());

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className='flex max-h-[90dvh] flex-col gap-0 p-0 sm:max-w-2xl'>
        <DialogHeader className='flex-row items-center gap-3 border-b p-6 pb-4'>
          <span className='bg-muted text-muted-foreground grid size-10 shrink-0 place-items-center rounded-xl [&>svg]:size-5'>
            <Icons.upload />
          </span>
          <div className='grid gap-0.5 text-left'>
            <DialogTitle>Nhập tài liệu</DialogTitle>
            <DialogDescription>
              Thêm kiến thức vào nguồn <span className='font-mono'>{sourceId}</span> mà không cần đồng bộ từ hệ thống khác.
            </DialogDescription>
          </div>
        </DialogHeader>

        <form
          className='flex min-h-0 flex-1 flex-col'
          onSubmit={(e) => {
            e.preventDefault();
            if (canSubmit) run.mutate();
          }}
        >
          <div className='grid min-h-0 flex-1 gap-6 overflow-y-auto px-6 py-5'>
            <Tabs value={tab} onValueChange={(v) => setTab(v as 'file' | 'write')} className='gap-4'>
              <TabsList className='w-full'>
                <TabsTrigger value='file'>
                  <Icons.paperclip />
                  Tải file lên
                </TabsTrigger>
                <TabsTrigger value='write'>
                  <Icons.edit />
                  Soạn trực tiếp
                </TabsTrigger>
              </TabsList>

              <TabsContent value='file' className='grid gap-3'>
                <button
                  type='button'
                  onClick={() => input.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragging(false);
                    addFiles(e.dataTransfer.files);
                  }}
                  className={cn(
                    'flex flex-col items-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors',
                    dragging ? 'border-primary bg-primary/5' : 'hover:border-primary/50 hover:bg-muted/40'
                  )}
                >
                  <span className='bg-muted text-muted-foreground grid size-11 place-items-center rounded-full [&>svg]:size-5'>
                    <Icons.upload />
                  </span>
                  <span className='text-sm font-medium'>Kéo thả file vào đây hoặc bấm để chọn</span>
                  <span className='text-muted-foreground text-xs'>
                    Word (.docx), Excel (.xlsx), PDF, Markdown, HTML, văn bản (.txt). Tối đa {MAX_FILES} file, mỗi file {MAX_FILE_MB}MB.
                  </span>
                </button>
                <input ref={input} type='file' multiple accept={ACCEPT} className='hidden' onChange={(e) => addFiles(e.target.files)} />

                {files.length > 0 && (
                  <div className='grid gap-1.5'>
                    <p className='text-muted-foreground text-xs'>Tiêu đề lấy theo tên file, bạn có thể sửa.</p>
                    {files.map((p) => {
                      const r = results?.find((x) => x.key === p.key);
                      return (
                        <div key={p.key} className={cn('flex items-center gap-3 rounded-lg border p-2', r?.status === 'failed' && 'border-destructive/50 bg-destructive/5')}>
                          <FileIcon name={p.file.name} />
                          <div className='grid min-w-0 flex-1 gap-1'>
                            <Input
                              value={p.title}
                              aria-label={`Tiêu đề cho ${p.file.name}`}
                              className='h-8'
                              onChange={(e) => setFiles((cur) => cur.map((x) => (x.key === p.key ? { ...x, title: e.target.value } : x)))}
                            />
                            <span className='text-muted-foreground truncate text-xs'>
                              {p.file.name} · {fmtSize(p.file.size)}
                              {r?.status === 'failed' && <span className='text-destructive'> · {r.reason}</span>}
                            </span>
                            {ext(p.file.name) === 'xlsx' && (
                              <label className='flex items-center gap-2 text-xs'>
                                <input
                                  type='checkbox'
                                  checked={!!p.dealerList}
                                  onChange={(e) => setFiles((cur) => cur.map((x) => (x.key === p.key ? { ...x, dealerList: e.target.checked } : x)))}
                                />
                                Đây là danh sách đại lý. Ghi sản phẩm ở cột “Sản phẩm”, hoặc ở tiêu đề (ví dụ “Đại lý bán GST999”)
                              </label>
                            )}
                          </div>
                          {
                            <Button
                              type='button'
                              size='icon-sm'
                              variant='ghost'
                              aria-label={`Bỏ ${p.file.name}`}
                              onClick={() => setFiles((cur) => cur.filter((x) => x.key !== p.key))}
                            >
                              <Icons.close />
                            </Button>
                          }
                        </div>
                      );
                    })}
                  </div>
                )}
              </TabsContent>

              <TabsContent value='write' className='grid gap-4'>
                <FormField label='Tiêu đề' htmlFor='doc-title'>
                  <Input id='doc-title' value={title} onChange={(e) => setTitle(e.target.value)} placeholder='Kỹ thuật canh tác giống lúa GS55' maxLength={500} />
                </FormField>
                <FormField
                  label='Nội dung'
                  htmlFor='doc-content'
                  hint={
                    format === 'markdown'
                      ? 'Dùng # Tiêu đề, ## Mục để chia đoạn. Chatbot tìm theo từng đoạn nên chia mục rõ ràng sẽ trả lời chính xác hơn.'
                      : 'Mỗi đoạn cách nhau một dòng trống.'
                  }
                >
                  <div className='grid gap-2'>
                    <div className='flex justify-end'>
                      <NativeSelect size='sm' value={format} onChange={(e) => setFormat(e.target.value as 'text' | 'markdown')} aria-label='Định dạng'>
                        <NativeSelectOption value='text'>Văn bản</NativeSelectOption>
                        <NativeSelectOption value='markdown'>Markdown</NativeSelectOption>
                      </NativeSelect>
                    </div>
                    <Textarea
                      id='doc-content'
                      rows={10}
                      value={content}
                      onChange={(e) => setContent(e.target.value)}
                      className='font-mono text-sm'
                      placeholder={format === 'markdown' ? '# Gieo mạ\nGieo mạ sớm vào đầu vụ xuân…\n\n## Bón phân\n…' : 'Gieo mạ sớm vào đầu vụ xuân…'}
                    />
                    <span className='text-muted-foreground text-right text-xs tabular-nums'>{content.length.toLocaleString('vi-VN')} ký tự</span>
                  </div>
                </FormField>
              </TabsContent>
            </Tabs>

            <section className='grid gap-3'>
              <div>
                <h3 className='text-sm font-medium'>Thông tin chung</h3>
                <p className='text-muted-foreground text-xs'>Áp dụng cho mọi tài liệu của lần nhập này.</p>
              </div>
              <div className='grid gap-4 sm:grid-cols-3'>
                <FormField label='Ngôn ngữ' htmlFor='doc-lang'>
                  <NativeSelect id='doc-lang' value={language} onChange={(e) => setLanguage(e.target.value)}>
                    <NativeSelectOption value='vi'>Tiếng Việt</NativeSelectOption>
                    <NativeSelectOption value='en'>English</NativeSelectOption>
                  </NativeSelect>
                </FormField>
                <FormField label='Danh mục' htmlFor='doc-cat' optional>
                  <Input id='doc-cat' value={category} onChange={(e) => setCategory(e.target.value)} placeholder='Quy trình canh tác' />
                </FormField>
                <FormField label='Thẻ' htmlFor='doc-tags' optional>
                  <Input id='doc-tags' value={tags} onChange={(e) => setTags(e.target.value)} placeholder='lúa, ngô' />
                </FormField>
              </div>
            </section>

            {results && tab === 'write' && results[0]?.status === 'failed' && (
              <p className='text-destructive text-sm'>{results[0].reason}</p>
            )}
          </div>

          <DialogFooter className='m-0 px-6 py-4'>
            {results && (
              <span className='text-muted-foreground mr-auto self-center text-xs'>
                {results.filter((r) => r.status === 'accepted').length}/{results.length} tài liệu đã nhập. Sửa hoặc bỏ file lỗi rồi thử lại.
              </span>
            )}
            <Button type='button' variant='outline' onClick={close}>
              {results ? 'Đóng' : 'Hủy'}
            </Button>
            <Button type='submit' disabled={!canSubmit || run.isPending}>
              {run.isPending ? <Icons.spinner className='animate-spin' /> : <Icons.upload />}
              {tab === 'file' && files.length > 1 ? `Nhập ${files.length} tài liệu` : 'Nhập tài liệu'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
