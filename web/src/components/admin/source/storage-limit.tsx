'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { useMe } from '@/hooks/use-me';
import { api } from '@/lib/api';
import { formatBytes } from '@/lib/format';

/** Giới hạn dung lượng của một nguồn (MB), kèm mức đã dùng. */
export function StorageLimit({
  sourceId,
  used,
  limit
}: {
  sourceId: string;
  used: number;
  limit: number | null;
}) {
  const qc = useQueryClient();
  const me = useMe().data;
  const [mb, setMb] = useState(limit ? String(Math.round(limit / 1048576)) : '');
  const save = useMutation({
    mutationFn: () =>
      api(`sources/${encodeURIComponent(sourceId)}/storage-limit`, {
        method: 'PUT',
        body: { limitBytes: Number(mb) > 0 ? Number(mb) * 1048576 : null }
      }),
    onSuccess: () => {
      toast.success('Đã lưu giới hạn dung lượng');
      qc.invalidateQueries({ queryKey: ['source', sourceId] });
    },
    onError: (e) => toast.error(e.message)
  });
  const pct = limit ? Math.min(100, (used / limit) * 100) : 0;
  return (
    <Card className='flex-row flex-wrap items-center gap-4 p-4'>
      <div className='grid min-w-48 flex-1 gap-1'>
        <span className='text-sm font-medium'>
          Dung lượng: {formatBytes(used)}
          {limit ? ` / ${formatBytes(limit)}` : ' (không giới hạn)'}
        </span>
        {limit ? <Progress value={pct} /> : null}
        <span className='text-muted-foreground text-xs'>
          Tính theo mức chiếm DB thực tế (bài + đoạn + vector). Hết hạn mức thì nguồn không nhận
          thêm bài.
        </span>
      </div>
      {me && !me.tenantId && <div className='flex items-center gap-2'>
        <Input
          className='w-28'
          type='number'
          min={0}
          placeholder='MB'
          value={mb}
          onChange={(e) => setMb(e.target.value)}
        />
        <Button variant='outline' disabled={save.isPending} onClick={() => save.mutate()}>
          Lưu giới hạn
        </Button>
      </div>}
    </Card>
  );
}
