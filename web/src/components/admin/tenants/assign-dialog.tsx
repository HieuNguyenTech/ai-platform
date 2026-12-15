'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import type { TenantRef } from '@/components/admin/tenants/tenant-dialog';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { LoadingButton } from '@/components/ui/loading-button';
import { api, type Paginated, type Tenant, type TenantResources } from '@/lib/api';

const toggle = (set: Set<string>, v: string, on: boolean) => {
  const n = new Set(set);
  if (on) n.add(v);
  else n.delete(v);
  return n;
};

/** Chọn chatbot và nguồn thuộc doanh nghiệp. Mục đang thuộc doanh nghiệp khác được ghi chú và chuyển sang khi lưu. */
export function AssignDialog({
  tenant,
  onClose
}: {
  tenant: TenantRef | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!tenant} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className='max-h-[90vh] overflow-y-auto sm:max-w-xl'>
        {tenant && <AssignForm key={tenant.id} tenant={tenant} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function AssignForm({ tenant, onClose }: { tenant: TenantRef; onClose: () => void }) {
  const qc = useQueryClient();
  const res = useQuery({
    queryKey: ['tenants', 'resources'],
    queryFn: () => api<TenantResources>('tenants/resources')
  });
  const tenants = useQuery({
    queryKey: ['tenants', 'all'],
    queryFn: () => api<Paginated<Tenant>>('tenants?limit=100'),
    select: (r) => r.data
  });
  const [bots, setBots] = useState<Set<string> | null>(null);
  const [srcs, setSrcs] = useState<Set<string> | null>(null);
  const ownerName = (id: string | null) =>
    id && id !== tenant.id
      ? (tenants.data?.find((t) => t.id === id)?.name ?? 'doanh nghiệp khác')
      : null;
  const chosenBots =
    bots ??
    new Set(
      (res.data?.collections ?? []).filter((c) => c.tenantId === tenant.id).map((c) => c.slug)
    );
  const chosenSrcs =
    srcs ??
    new Set(
      (res.data?.sources ?? []).filter((s) => s.tenantId === tenant.id).map((s) => s.sourceId)
    );
  const save = useMutation({
    mutationFn: async () => {
      const r = res.data!;
      // Chỉ gửi phần thay đổi: mục vừa chọn thì gán cho doanh nghiệp này, mục vừa bỏ chọn thì trả về nền tảng.
      const was = (list: { tenantId: string | null }[], i: number) =>
        list[i].tenantId === tenant.id;
      const addBots = r.collections
        .filter((c, i) => chosenBots.has(c.slug) && !was(r.collections, i))
        .map((c) => c.slug);
      const dropBots = r.collections
        .filter((c, i) => !chosenBots.has(c.slug) && was(r.collections, i))
        .map((c) => c.slug);
      const addSrcs = r.sources
        .filter((s, i) => chosenSrcs.has(s.sourceId) && !was(r.sources, i))
        .map((s) => s.sourceId);
      const dropSrcs = r.sources
        .filter((s, i) => !chosenSrcs.has(s.sourceId) && was(r.sources, i))
        .map((s) => s.sourceId);
      if (addBots.length || addSrcs.length)
        await api('tenants/assign', {
          method: 'PUT',
          body: { tenantId: tenant.id, collections: addBots, sources: addSrcs }
        });
      if (dropBots.length || dropSrcs.length)
        await api('tenants/assign', {
          method: 'PUT',
          body: { tenantId: null, collections: dropBots, sources: dropSrcs }
        });
    },
    onSuccess: () => {
      toast.success('Đã cập nhật');
      qc.invalidateQueries({ queryKey: ['tenants'] });
      qc.invalidateQueries({ queryKey: ['collections'] });
      qc.invalidateQueries({ queryKey: ['sources'] });
      onClose();
    },
    onError: (e: Error) => toast.error(e.message)
  });

  return (
    <>
      <DialogHeader>
        <DialogTitle>Gán cho {tenant.name}</DialogTitle>
        <DialogDescription>
          Chatbot của doanh nghiệp chỉ đọc được dữ liệu của các nguồn thuộc doanh nghiệp đó. Gán
          chatbot mà không gán nguồn thì chatbot sẽ không tìm thấy gì. Bỏ chọn một mục sẽ trả nó về
          nền tảng.
        </DialogDescription>
      </DialogHeader>
      {res.isLoading && <p className='text-muted-foreground text-sm'>Đang tải</p>}
      {res.data && (
        <div className='grid gap-5'>
          <fieldset className='grid gap-1'>
            <legend className='mb-1 text-sm font-medium'>Chatbot</legend>
            {res.data.collections.length === 0 && (
              <p className='text-muted-foreground text-xs'>Chưa có chatbot nào.</p>
            )}
            {res.data.collections.map((c) => (
              <label key={c.slug} className='flex items-center gap-2 text-sm'>
                <Checkbox
                  checked={chosenBots.has(c.slug)}
                  onCheckedChange={(v) => setBots(toggle(chosenBots, c.slug, v === true))}
                />
                {c.name} <span className='text-muted-foreground font-mono text-xs'>{c.slug}</span>
                {ownerName(c.tenantId) && (
                  <span className='text-warning text-xs'>đang thuộc {ownerName(c.tenantId)}</span>
                )}
              </label>
            ))}
          </fieldset>
          <fieldset className='grid gap-1'>
            <legend className='mb-1 text-sm font-medium'>Nguồn dữ liệu</legend>
            {res.data.sources.length === 0 && (
              <p className='text-muted-foreground text-xs'>Chưa có nguồn nào.</p>
            )}
            {res.data.sources.map((s) => (
              <label key={s.sourceId} className='flex items-center gap-2 text-sm'>
                <Checkbox
                  checked={chosenSrcs.has(s.sourceId)}
                  onCheckedChange={(v) => setSrcs(toggle(chosenSrcs, s.sourceId, v === true))}
                />
                {s.name}{' '}
                <span className='text-muted-foreground font-mono text-xs'>{s.sourceId}</span>
                {ownerName(s.tenantId) && (
                  <span className='text-warning text-xs'>đang thuộc {ownerName(s.tenantId)}</span>
                )}
              </label>
            ))}
          </fieldset>
        </div>
      )}
      <DialogFooter>
        <LoadingButton loading={save.isPending} disabled={!res.data} onClick={() => save.mutate()}>
          Lưu
        </LoadingButton>
      </DialogFooter>
    </>
  );
}
