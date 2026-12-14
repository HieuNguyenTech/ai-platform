'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { DataTable } from '@/components/data-table/data-table';
import { FilterSelect } from '@/components/data-table/filter-select';
import { useConfirm } from '@/components/admin/confirm';
import { FormField } from '@/components/admin/form-field';
import { PageHeader } from '@/components/admin/page-header';
import { StatusBadge } from '@/components/admin/status-badge';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { LoadingButton } from '@/components/ui/loading-button';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useListParams } from '@/hooks/use-list-params';
import { api, type Collection, type Paginated, type Tool, type ToolCall, type ToolParam, type ToolResult } from '@/lib/api';
import { formatDuration, formatRelative } from '@/lib/format';

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
const TYPES: ToolParam['type'][] = ['string', 'number', 'integer', 'boolean'];
const WHERE: { value: ToolParam['in']; label: string }[] = [
  { value: 'query', label: 'Query (?a=b)' },
  { value: 'path', label: 'Path ({a})' },
  { value: 'body', label: 'Body (JSON)' }
];

/** "Name: value" mỗi dòng -> object. */
function parseHeaders(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split('\n')) {
    const i = line.indexOf(':');
    if (i > 0) out[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return out;
}

function useCollections() {
  return useQuery({ queryKey: ['collections', 'all'], queryFn: () => api<Paginated<Collection>>('collections?limit=100'), select: (r) => r.data });
}

/** Tool Registry: khai báo API một lần, gắn cho chatbot, xem nhật ký mọi lượt gọi. */
export default function ToolsPage() {
  const [tab, setTab] = useState<'tools' | 'calls'>('tools');
  const [editing, setEditing] = useState<Tool | 'new' | null>(null);
  const [schemaOpen, setSchemaOpen] = useState(false);

  return (
    <>
      <PageHeader
        icon={Icons.plug}
        title='Công cụ bot'
        description='Khai báo API bên ngoài (tra đơn hàng, đặt lịch…) một lần, gắn cho từng chatbot. Dify gọi công cụ qua nền tảng nên khóa bí mật không lộ ra ngoài và mọi lượt gọi đều được ghi lại.'
        actions={
          <>
            <Button variant='outline' onClick={() => setSchemaOpen(true)}>
              <Icons.copy /> Lấy schema cho Dify
            </Button>
            <Button onClick={() => setEditing('new')}>
              <Icons.add /> Thêm công cụ
            </Button>
          </>
        }
      />
      <Tabs value={tab} onValueChange={(v) => setTab(v as 'tools' | 'calls')} className='gap-4'>
        <TabsList>
          <TabsTrigger value='tools'>Công cụ</TabsTrigger>
          <TabsTrigger value='calls'>Nhật ký gọi</TabsTrigger>
        </TabsList>
        <TabsContent value='tools'>
          <ToolsTable onEdit={setEditing} />
        </TabsContent>
        <TabsContent value='calls'>
          <CallsTable />
        </TabsContent>
      </Tabs>
      <ToolDialog target={editing} onClose={() => setEditing(null)} />
      <SchemaDialog open={schemaOpen} onClose={() => setSchemaOpen(false)} />
    </>
  );
}

function ToolsTable({ onEdit }: { onEdit: (t: Tool) => void }) {
  const list = useListParams({ filterKeys: ['slug'], prefix: 't_' });
  const collections = useCollections();
  const rows = useQuery({
    queryKey: ['tools', 'list', list.query],
    queryFn: () => api<Paginated<Tool>>(`tools?${list.query}`),
    placeholderData: (prev) => prev
  });
  const nameOf = (s: string) => collections.data?.find((c) => c.slug === s)?.name ?? s;

  return (
    <DataTable
      list={list}
      data={rows.data?.data}
      meta={rows.data?.meta}
      loading={rows.isLoading}
      error={rows.error}
      rowKey={(r) => r.id}
      onRowClick={onEdit}
      searchPlaceholder='Tìm công cụ…'
      filters={
        <FilterSelect
          label='Mọi chatbot'
          items={(collections.data ?? []).map((c) => ({ value: c.slug, label: c.name }))}
          value={list.filters.slug}
          onChange={(v) => list.set({ slug: v })}
        />
      }
      empty={{ icon: Icons.plug, title: 'Chưa có công cụ nào', description: 'Thêm một API để chatbot có thể tra cứu hoặc thực hiện việc thay người dùng.' }}
      columns={[
        {
          id: 'name',
          header: 'Công cụ',
          hideable: false,
          sortKey: 'name',
          className: 'max-w-md',
          cell: (r) => (
            <div className='grid'>
              <span className='font-mono text-sm font-medium'>{r.name}</span>
              <span className='text-muted-foreground truncate text-xs' title={r.description}>
                {r.description}
              </span>
            </div>
          )
        },
        {
          id: 'api',
          header: 'API',
          className: 'max-w-xs',
          cell: (r) => (
            <span className='block truncate font-mono text-xs' title={r.url}>
              <b>{r.method}</b> {r.url}
            </span>
          )
        },
        {
          id: 'bots',
          header: 'Chatbot',
          cell: (r) => (r.slugs.length ? <span className='text-xs'>{r.slugs.map(nameOf).join(', ')}</span> : <span className='text-muted-foreground text-xs'>Chưa gắn</span>)
        },
        {
          id: 'calls',
          header: 'Gọi 7 ngày',
          align: 'right',
          cell: (r) => (
            <span className='tabular-nums'>
              {r.calls7d}
              {r.errors7d > 0 && <span className='text-destructive'> · {r.errors7d} lỗi</span>}
            </span>
          )
        },
        { id: 'on', header: 'Trạng thái', cell: (r) => <StatusBadge label={r.enabled ? 'Đang bật' : 'Tạm tắt'} tone={r.enabled ? 'success' : 'neutral'} /> }
      ]}
    />
  );
}

function CallsTable() {
  const list = useListParams({ filterKeys: ['slug', 'ok'], prefix: 'k_' });
  const collections = useCollections();
  const [open, setOpen] = useState<ToolCall | null>(null);
  const rows = useQuery({
    queryKey: ['tools', 'calls', list.query],
    queryFn: () => api<Paginated<ToolCall>>(`tools/calls?${list.query}`),
    placeholderData: (prev) => prev,
    refetchInterval: 15_000
  });

  return (
    <>
      <DataTable
        list={list}
        data={rows.data?.data}
        meta={rows.data?.meta}
        loading={rows.isLoading}
        error={rows.error}
        rowKey={(r) => r.id}
        onRowClick={setOpen}
        searchPlaceholder='Tìm theo tên công cụ…'
        filters={
          <>
            <FilterSelect
              label='Mọi chatbot'
              items={(collections.data ?? []).map((c) => ({ value: c.slug, label: c.name }))}
              value={list.filters.slug}
              onChange={(v) => list.set({ slug: v })}
            />
            <FilterSelect
              label='Mọi kết quả'
              items={[
                { value: 'true', label: 'Thành công' },
                { value: 'false', label: 'Lỗi' }
              ]}
              value={list.filters.ok}
              onChange={(v) => list.set({ ok: v })}
            />
          </>
        }
        empty={{ icon: Icons.plug, title: 'Chưa có lượt gọi nào', description: 'Khi chatbot (hoặc bạn bấm “Gọi thử”) dùng công cụ, lượt gọi sẽ hiện ở đây.' }}
        columns={[
          { id: 'tool', header: 'Công cụ', hideable: false, cell: (r) => <span className='font-mono text-sm'>{r.toolName}</span> },
          { id: 'src', header: 'Nguồn', cell: (r) => <StatusBadge label={r.source === 'bot' ? 'Bot' : 'Gọi thử'} tone={r.source === 'bot' ? 'info' : 'neutral'} /> },
          { id: 'bot', header: 'Chatbot', cell: (r) => r.slug ?? '—' },
          {
            id: 'res',
            header: 'Kết quả',
            cell: (r) => <StatusBadge label={r.ok ? `OK${r.httpStatus ? ` ${r.httpStatus}` : ''}` : (r.httpStatus ? `Lỗi ${r.httpStatus}` : 'Lỗi')} tone={r.ok ? 'success' : 'danger'} />
          },
          { id: 'lat', header: 'Thời gian', align: 'right', cell: (r) => formatDuration(r.latencyMs) },
          { id: 'at', header: 'Lúc', align: 'right', sortKey: 'created', cell: (r) => <span className='text-muted-foreground'>{formatRelative(r.createdAt)}</span> }
        ]}
      />
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className='max-h-[90vh] overflow-y-auto sm:max-w-xl'>
          {open && (
            <>
              <DialogHeader>
                <DialogTitle className='font-mono'>{open.toolName}</DialogTitle>
                <DialogDescription>{formatRelative(open.createdAt)} · {formatDuration(open.latencyMs)}</DialogDescription>
              </DialogHeader>
              {open.errorMessage && <p className='text-destructive text-sm'>{open.errorMessage}</p>}
              <div className='grid gap-3'>
                <Block title='Tham số' text={JSON.stringify(open.input ?? {}, null, 2)} />
                <Block title='Phản hồi (cắt ngắn)' text={open.outputPreview ?? '—'} />
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function Block({ title, text }: { title: string; text: string }) {
  return (
    <div className='grid gap-1'>
      <span className='text-muted-foreground text-xs font-medium'>{title}</span>
      <pre className='bg-muted max-h-64 overflow-auto rounded-md p-3 text-xs break-words whitespace-pre-wrap'>{text}</pre>
    </div>
  );
}

function ToolDialog({ target, onClose }: { target: Tool | 'new' | null; onClose: () => void }) {
  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className='max-h-[92vh] overflow-y-auto sm:max-w-2xl'>
        {target && <ToolForm key={target === 'new' ? 'new' : target.id} target={target} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function ToolForm({ target, onClose }: { target: Tool | 'new'; onClose: () => void }) {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const existing = target === 'new' ? null : target;
  const collections = useCollections();
  const [name, setName] = useState(existing?.name ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [method, setMethod] = useState(existing?.method ?? 'GET');
  const [url, setUrl] = useState(existing?.url ?? '');
  const [headers, setHeaders] = useState('');
  const [clearHeaders, setClearHeaders] = useState(false);
  const [params, setParams] = useState<ToolParam[]>(existing?.params ?? []);
  const [timeoutMs, setTimeoutMs] = useState(String(existing?.timeoutMs ?? 10000));
  const [enabled, setEnabled] = useState(existing?.enabled ?? true);
  const [slugs, setSlugs] = useState<string[]>(existing?.slugs ?? []);

  const patch = (i: number, p: Partial<ToolParam>) => setParams((cur) => cur.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const defaultWhere = method === 'GET' || method === 'DELETE' ? 'query' : 'body';

  const done = (msg: string) => {
    toast.success(msg);
    qc.invalidateQueries({ queryKey: ['tools'] });
    onClose();
  };
  const body = () => ({
    name: name.trim(),
    description: description.trim(),
    method,
    url: url.trim(),
    params,
    timeoutMs: Number(timeoutMs),
    enabled,
    slugs,
    // Không gửi headers khi để trống lúc sửa: giữ nguyên giá trị đã lưu (không bao giờ đọc lại được).
    ...(clearHeaders ? { headers: {} } : headers.trim() ? { headers: parseHeaders(headers) } : {})
  });
  const save = useMutation({
    mutationFn: () => (existing ? api(`tools/${existing.id}`, { method: 'PUT', body: body() }) : api('tools', { method: 'POST', body: body() })),
    onSuccess: () => done(existing ? 'Đã lưu công cụ.' : 'Đã thêm công cụ.'),
    onError: (e: Error) => toast.error(e.message)
  });
  const remove = useMutation({
    mutationFn: () => api(`tools/${existing!.id}`, { method: 'DELETE' }),
    onSuccess: () => done('Đã xóa công cụ.'),
    onError: (e: Error) => toast.error(e.message)
  });
  const valid = /^[a-z][a-z0-9_]{1,63}$/.test(name.trim()) && description.trim().length >= 10 && /^https?:\/\//.test(url.trim());

  return (
    <>
      <DialogHeader>
        <DialogTitle>{existing ? 'Sửa công cụ' : 'Thêm công cụ'}</DialogTitle>
        <DialogDescription>Mô tả viết cho model đọc: nó dựa vào đó để quyết định khi nào gọi công cụ.</DialogDescription>
      </DialogHeader>
      <div className='grid gap-4'>
        <div className='grid gap-4 sm:grid-cols-2'>
          <FormField label='Tên công cụ' htmlFor='tl-name' hint='Chữ thường, số, gạch dưới. Vd: tra_cuu_don_hang'>
            <Input id='tl-name' value={name} onChange={(e) => setName(e.target.value)} maxLength={64} className='font-mono' />
          </FormField>
          <FormField label='Thời gian chờ tối đa (ms)' htmlFor='tl-to'>
            <Input id='tl-to' type='number' min={1000} max={30000} step={1000} value={timeoutMs} onChange={(e) => setTimeoutMs(e.target.value)} />
          </FormField>
        </div>
        <FormField label='Mô tả' htmlFor='tl-desc'>
          <Textarea id='tl-desc' rows={2} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} placeholder='Tra cứu trạng thái đơn hàng theo mã đơn. Dùng khi khách hỏi đơn của họ đang ở đâu.' />
        </FormField>
        <div className='grid gap-4 sm:grid-cols-[8rem_1fr]'>
          <FormField label='Phương thức' htmlFor='tl-method'>
            <NativeSelect id='tl-method' value={method} onChange={(e) => setMethod(e.target.value)}>
              {METHODS.map((m) => (
                <NativeSelectOption key={m} value={m}>
                  {m}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </FormField>
          <FormField label='URL' htmlFor='tl-url' hint='Tham số path dùng {ten}, vd https://api.shop.vn/orders/{id}'>
            <Input id='tl-url' value={url} onChange={(e) => setUrl(e.target.value)} placeholder='https://api.example.com/orders/{id}' className='font-mono' />
          </FormField>
        </div>
        <FormField
          label='Header'
          htmlFor='tl-headers'
          optional
          hint={
            existing?.hasHeaders
              ? 'Đang có header đã lưu (được mã hóa, không hiển thị lại). Nhập vào đây để thay toàn bộ.'
              : 'Mỗi dòng một header, dạng Tên: giá trị. Vd Authorization: Bearer xxx. Được mã hóa khi lưu.'
          }
        >
          <Textarea id='tl-headers' rows={2} value={headers} onChange={(e) => setHeaders(e.target.value)} className='font-mono' autoComplete='off' spellCheck={false} />
        </FormField>
        {existing?.hasHeaders && (
          <label className='flex items-center gap-2 text-sm'>
            <input type='checkbox' checked={clearHeaders} onChange={(e) => setClearHeaders(e.target.checked)} className='size-4' />
            Xóa toàn bộ header đã lưu
          </label>
        )}

        <div className='grid gap-2'>
          <div className='flex items-center justify-between'>
            <span className='text-sm font-medium'>Tham số</span>
            <Button type='button' variant='outline' size='sm' onClick={() => setParams((p) => [...p, { name: '', type: 'string', description: '', required: false, in: defaultWhere }])}>
              <Icons.add /> Thêm tham số
            </Button>
          </div>
          {params.length === 0 && <p className='text-muted-foreground text-xs'>Chưa có tham số: công cụ được gọi mà không cần thông tin gì từ cuộc trò chuyện.</p>}
          {params.map((p, i) => (
            <div key={i} className='grid gap-2 rounded-md border p-2 sm:grid-cols-[1fr_6.5rem_8.5rem_auto]'>
              <Input value={p.name} onChange={(e) => patch(i, { name: e.target.value })} placeholder='tên (vd id)' className='font-mono' aria-label='Tên tham số' />
              <NativeSelect value={p.type} onChange={(e) => patch(i, { type: e.target.value as ToolParam['type'] })} aria-label='Kiểu'>
                {TYPES.map((t) => (
                  <NativeSelectOption key={t} value={t}>
                    {t}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <NativeSelect value={p.in} onChange={(e) => patch(i, { in: e.target.value as ToolParam['in'] })} aria-label='Vị trí'>
                {WHERE.filter((w) => !(w.value === 'body' && defaultWhere === 'query')).map((w) => (
                  <NativeSelectOption key={w.value} value={w.value}>
                    {w.label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <div className='flex items-center gap-3'>
                <label className='flex items-center gap-1 text-xs'>
                  <input type='checkbox' checked={p.required || p.in === 'path'} disabled={p.in === 'path'} onChange={(e) => patch(i, { required: e.target.checked })} className='size-4' />
                  Bắt buộc
                </label>
                <Button type='button' variant='ghost' size='icon-sm' aria-label='Xóa tham số' onClick={() => setParams((cur) => cur.filter((_, j) => j !== i))}>
                  <Icons.trash />
                </Button>
              </div>
              <Input className='sm:col-span-4' value={p.description} onChange={(e) => patch(i, { description: e.target.value })} placeholder='Mô tả cho model: tham số này là gì, định dạng ra sao' aria-label='Mô tả tham số' />
            </div>
          ))}
        </div>

        <div className='grid gap-2'>
          <span className='text-sm font-medium'>Chatbot được dùng công cụ này</span>
          <div className='flex flex-wrap gap-x-4 gap-y-1'>
            {(collections.data ?? []).map((c) => (
              <label key={c.slug} className='flex items-center gap-2 text-sm'>
                <input
                  type='checkbox'
                  className='size-4'
                  checked={slugs.includes(c.slug)}
                  onChange={(e) => setSlugs((cur) => (e.target.checked ? [...cur, c.slug] : cur.filter((s) => s !== c.slug)))}
                />
                {c.name}
              </label>
            ))}
          </div>
        </div>
        <label className='flex items-center gap-2 text-sm'>
          <input type='checkbox' checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className='size-4' />
          Đang bật
        </label>

        {existing && <TestPanel tool={existing} />}
      </div>
      <DialogFooter className='gap-2 sm:justify-between'>
        {existing ? (
          <Button
            variant='ghost'
            className='text-destructive'
            disabled={remove.isPending}
            onClick={async () => {
              if (await confirm({ title: `Xóa công cụ ${existing.name}?`, description: 'Chatbot sẽ không gọi được công cụ này nữa. Nhật ký cũ vẫn được giữ.', confirmLabel: 'Xóa', destructive: true })) remove.mutate();
            }}
          >
            <Icons.trash /> Xóa
          </Button>
        ) : (
          <span />
        )}
        <LoadingButton loading={save.isPending} disabled={!valid} onClick={() => save.mutate()}>
          {existing ? 'Lưu' : 'Thêm công cụ'}
        </LoadingButton>
      </DialogFooter>
    </>
  );
}

/** Gọi thử công cụ đã lưu với tham số tự nhập. Có gọi API thật. */
function TestPanel({ tool }: { tool: Tool }) {
  const qc = useQueryClient();
  const [args, setArgs] = useState<Record<string, string>>({});
  const [result, setResult] = useState<ToolResult | null>(null);
  const run = useMutation({
    mutationFn: () => api<ToolResult>(`tools/${tool.id}/test`, { method: 'POST', body: { args } }),
    onSuccess: (r) => {
      setResult(r);
      qc.invalidateQueries({ queryKey: ['tools'] });
    },
    onError: (e: Error) => toast.error(e.message)
  });

  return (
    <div className='grid gap-2 rounded-md border border-dashed p-3'>
      <span className='text-sm font-medium'>Gọi thử</span>
      <p className='text-muted-foreground text-xs'>Gọi API thật bằng cấu hình đã lưu (lưu trước nếu bạn vừa sửa).</p>
      {tool.params.map((p) => (
        <div key={p.name} className='grid items-center gap-2 sm:grid-cols-[10rem_1fr]'>
          <span className='font-mono text-xs'>
            {p.name}
            {p.required && <span className='text-destructive'> *</span>}
          </span>
          <Input value={args[p.name] ?? ''} onChange={(e) => setArgs((a) => ({ ...a, [p.name]: e.target.value }))} placeholder={p.type} />
        </div>
      ))}
      <div>
        <LoadingButton type='button' variant='outline' size='sm' loading={run.isPending} onClick={() => run.mutate()}>
          <Icons.rocket /> Gọi thử
        </LoadingButton>
      </div>
      {result && (
        <div className='grid gap-2'>
          <StatusBadge label={`${result.ok ? 'Thành công' : 'Lỗi'}${result.status ? ` · HTTP ${result.status}` : ''} · ${formatDuration(result.latencyMs)}`} tone={result.ok ? 'success' : 'danger'} />
          {result.error && <p className='text-destructive text-xs'>{result.error}</p>}
          <Block title='Phản hồi' text={typeof result.data === 'string' ? result.data : JSON.stringify(result.data, null, 2)} />
        </div>
      )}
    </div>
  );
}

/** Lược đồ OpenAPI của các công cụ gắn cho một chatbot, để dán vào Dify. */
function SchemaDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const collections = useCollections();
  const [slug, setSlug] = useState('');
  const schema = useQuery({
    queryKey: ['tools', 'openapi', slug],
    queryFn: () => api<unknown>(`tools/openapi/${slug}`),
    enabled: open && !!slug
  });
  const text = schema.data ? JSON.stringify(schema.data, null, 2) : '';

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className='max-h-[90vh] overflow-y-auto sm:max-w-2xl'>
        <DialogHeader>
          <DialogTitle>Schema công cụ cho Dify</DialogTitle>
          <DialogDescription>
            Trong Dify: Tools → Custom → Create Custom Tool → dán schema này. Ở mục Authentication chọn API Key kiểu Bearer và nhập khóa riêng của chatbot (cùng khóa với liên kết kho kiến thức).
          </DialogDescription>
        </DialogHeader>
        <FormField label='Chatbot' htmlFor='sc-slug'>
          <NativeSelect id='sc-slug' value={slug} onChange={(e) => setSlug(e.target.value)}>
            <NativeSelectOption value=''>Chọn chatbot…</NativeSelectOption>
            {(collections.data ?? []).map((c) => (
              <NativeSelectOption key={c.slug} value={c.slug}>
                {c.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </FormField>
        {schema.isError && <p className='text-destructive text-sm'>{(schema.error as Error).message}</p>}
        {text && <Block title='OpenAPI 3.0' text={text} />}
        <DialogFooter>
          <Button
            disabled={!text}
            onClick={() => {
              navigator.clipboard.writeText(text).then(() => toast.success('Đã sao chép schema.'), () => toast.error('Không sao chép được.'));
            }}
          >
            <Icons.copy /> Sao chép
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
