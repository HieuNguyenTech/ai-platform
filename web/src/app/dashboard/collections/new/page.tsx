'use client';

import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { CollectionForm } from '@/components/admin/collection-form';
import { PageHeader } from '@/components/admin/page-header';
import { SecretDialog } from '@/components/admin/secret-dialog';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';

export default function NewCollectionPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const [created, setCreated] = useState<{ slug: string; key: string } | null>(null);

  return (
    <>
      <PageHeader
        icon={Icons.robot}
        title='Thêm chatbot'
        description='Đặt tên và chọn nguồn dữ liệu. Sau khi tạo, bạn nhận khóa Knowledge để khai báo trong Dify rồi cấu hình chat ngay trên trang chatbot.'
        actions={
          <Button variant='outline' nativeButton={false} render={<Link href='/dashboard/collections' />}>
            <Icons.chevronLeft />
            Danh sách chatbot
          </Button>
        }
      />
      <div className='max-w-2xl'>
        <CollectionForm
          current={null}
          onCancel={() => router.push('/dashboard/collections')}
          onSaved={(r) => {
            qc.invalidateQueries({ queryKey: ['collections'] });
            if (r.apiKey) setCreated({ slug: r.slug, key: r.apiKey });
            else router.push(`/dashboard/collections/${encodeURIComponent(r.slug)}`);
          }}
        />
      </div>
      <SecretDialog
        title='Khóa Knowledge của chatbot'
        description='Chỉ hiện một lần. Dùng cho Dify (External Knowledge API) và cho máy chủ gọi API chat.'
        value={created?.key ?? null}
        onClose={() => created && router.push(`/dashboard/collections/${encodeURIComponent(created.slug)}`)}
        extra={
          created && (
            <div className='bg-muted/50 grid gap-1 rounded-lg p-3 text-sm'>
              <span className='font-medium'>Khai báo trong Dify → Knowledge → External Knowledge API</span>
              <span className='text-muted-foreground'>
                Endpoint: <code className='font-mono text-xs'>http://gst-ai-app:3100/api/v1/kb/{created.slug}</code>
              </span>
              <span className='text-muted-foreground'>API Key: khóa ở trên</span>
            </div>
          )
        }
      />
    </>
  );
}
