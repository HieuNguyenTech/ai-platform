'use client';

import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { Icons } from '@/components/icons';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { api, type Media } from '@/lib/api';
import { cn } from '@/lib/utils';

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const MAX_MB = 2;

function toBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

/** Tải một file lên thư viện media của platform, trả về bản ghi kèm URL công khai. */
export async function uploadMedia(file: File, folder?: string) {
  return api<Media>('media', {
    method: 'POST',
    body: { filename: file.name, mimeType: file.type, data: await toBase64(file), folder }
  });
}

/**
 * Chọn ảnh đại diện: xem trước, tải lên, đổi, gỡ. Không có ảnh thì hiện `fallback`.
 * Giá trị là URL ảnh ('' = dùng ảnh mặc định).
 */
export function AvatarUpload({
  value,
  onChange,
  folder = 'avatars',
  fallback,
  className
}: {
  value: string;
  onChange: (url: string) => void;
  folder?: string;
  fallback?: React.ReactNode;
  className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);

  async function pick(file: File | undefined) {
    if (!file) return;
    if (!IMAGE_TYPES.includes(file.type)) return toast.error('Chỉ nhận ảnh PNG, JPEG, WebP hoặc GIF');
    if (file.size > MAX_MB * 1024 * 1024) return toast.error(`Ảnh tối đa ${MAX_MB}MB`);
    setBusy(true);
    try {
      onChange((await uploadMedia(file, folder)).url);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  return (
    <div
      className={cn(
        'flex items-center gap-4 rounded-xl border border-dashed p-3 transition-colors',
        dragging && 'border-primary bg-primary/5',
        className
      )}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        pick(e.dataTransfer.files[0]);
      }}
    >
      <Avatar className='size-16 rounded-2xl after:rounded-2xl'>
        {value && <AvatarImage src={value} alt='Ảnh đại diện' className='rounded-2xl' />}
        <AvatarFallback className='bg-primary text-primary-foreground rounded-2xl [&>svg]:size-7'>
          {busy ? <Icons.spinner className='animate-spin' /> : (fallback ?? <Icons.robot />)}
        </AvatarFallback>
      </Avatar>
      <div className='grid min-w-0 flex-1 gap-2'>
        <p className='text-muted-foreground text-xs'>
          PNG, JPEG, WebP hoặc GIF, tối đa {MAX_MB}MB. Kéo thả ảnh vào đây hoặc bấm tải lên. Để trống thì dùng ảnh mặc định.
        </p>
        <div className='flex flex-wrap gap-2'>
          <Button type='button' size='sm' variant='outline' disabled={busy} onClick={() => input.current?.click()}>
            <Icons.upload />
            {value ? 'Đổi ảnh' : 'Tải ảnh lên'}
          </Button>
          {value && (
            <Button type='button' size='sm' variant='ghost' disabled={busy} onClick={() => onChange('')}>
              <Icons.trash />
              Dùng ảnh mặc định
            </Button>
          )}
        </div>
      </div>
      <input
        ref={input}
        type='file'
        accept={IMAGE_TYPES.join(',')}
        className='hidden'
        onChange={(e) => pick(e.target.files?.[0])}
      />
    </div>
  );
}
