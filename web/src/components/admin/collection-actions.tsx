'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { useConfirm } from '@/components/admin/confirm';
import type { RowAction } from '@/components/admin/row-actions';
import { SecretDialog } from '@/components/admin/secret-dialog';
import { Icons } from '@/components/icons';
import { api } from '@/lib/api';

/**
 * Thao tác dùng chung cho chatbot (cấp khóa Knowledge mới, xóa), dùng ở trang danh sách và trang chi tiết.
 * `actions(c)` trả về danh sách cho <RowActions>, `dialog` là hộp thoại hiện khóa mới, đặt một lần trong trang.
 */
export function useCollectionActions({ onRemoved }: { onRemoved?: () => void } = {}) {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [secret, setSecret] = useState<{ key: string; slug: string } | null>(null);

  const rotate = useMutation({
    mutationFn: (slug: string) =>
      api<{ slug: string; apiKey: string }>(`collections/${encodeURIComponent(slug)}/rotate-key`, {
        method: 'POST'
      }),
    onSuccess: (r) => setSecret({ key: r.apiKey, slug: r.slug }),
    onError: (e) => toast.error(e.message)
  });
  const remove = useMutation({
    mutationFn: (slug: string) =>
      api(`collections/${encodeURIComponent(slug)}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Đã xóa chatbot');
      onRemoved?.();
    },
    onError: (e) => toast.error(e.message),
    onSettled: () => qc.invalidateQueries({ queryKey: ['collections'] })
  });

  const actions = (c: { slug: string; name: string }): RowAction[] => [
    {
      label: 'Cấp khóa Knowledge mới',
      icon: Icons.key,
      onClick: async () => {
        if (
          await confirm({
            title: `Cấp khóa mới cho “${c.name}”?`,
            description:
              'Khóa cũ (Dify External Knowledge, API chat phía server) mất hiệu lực ngay.',
            confirmLabel: 'Cấp khóa mới',
            destructive: true
          })
        )
          rotate.mutate(c.slug);
      }
    },
    'separator',
    {
      label: 'Xóa chatbot',
      icon: Icons.trash,
      destructive: true,
      onClick: async () => {
        if (
          await confirm({
            title: `Xóa chatbot “${c.name}”?`,
            description:
              'Dify, widget và các hệ thống đang dùng khóa của chatbot này sẽ ngừng hoạt động. Dữ liệu bài viết không bị xóa.',
            confirmLabel: 'Xóa',
            destructive: true
          })
        )
          remove.mutate(c.slug);
      }
    }
  ];

  const dialog = (
    <SecretDialog
      title='Khóa Knowledge của chatbot'
      description='Dùng cho Dify (External Knowledge API) và cho máy chủ gọi API chat.'
      value={secret?.key ?? null}
      onClose={() => setSecret(null)}
      extra={
        secret && (
          <div className='bg-muted/50 grid gap-1 rounded-lg p-3 text-sm'>
            <span className='font-medium'>
              Khai báo trong Dify → Knowledge → External Knowledge API
            </span>
            <span className='text-muted-foreground'>
              Endpoint:{' '}
              <code className='font-mono text-xs'>
                http://gst-ai-app:3100/api/v1/kb/{secret.slug}
              </code>
            </span>
            <span className='text-muted-foreground'>API Key: khóa ở trên</span>
          </div>
        )
      }
    />
  );

  return { actions, dialog };
}
