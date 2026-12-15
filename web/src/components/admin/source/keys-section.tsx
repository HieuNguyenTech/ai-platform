'use client';

import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { useConfirm } from '@/components/admin/confirm';
import { CopyField } from '@/components/admin/copy';
import { Section } from '@/components/admin/section';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';

/** Source ID và secret HMAC của nguồn: xem, ẩn, cấp mới. */
export function KeysSection({ sourceId }: { sourceId: string }) {
  const confirm = useConfirm();
  const [secret, setSecret] = useState<string | null>(null);
  const reveal = useMutation({
    mutationFn: () => api<{ secret: string }>(`sources/${encodeURIComponent(sourceId)}/secret`),
    onSuccess: (r) => setSecret(r.secret),
    onError: (e) => toast.error(e.message)
  });
  const rotate = useMutation({
    mutationFn: () =>
      api<{ secret: string }>(`sources/${encodeURIComponent(sourceId)}/rotate-secret`, {
        method: 'POST'
      }),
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
                description:
                  'Secret cũ hết hiệu lực ngay. Hệ thống nguồn sẽ bị từ chối cho đến khi cập nhật secret mới.',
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
