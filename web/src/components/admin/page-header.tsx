import type { ComponentType } from 'react';
import { cn } from '@/lib/utils';

/** Đầu trang thống nhất: tiêu đề, mô tả ngắn, nút hành động bên phải. `icon` giữ để tương thích, không hiển thị. */
export function PageHeader({
  title,
  description,
  actions,
  className
}: {
  icon?: ComponentType<{ className?: string }>;
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-wrap items-start justify-between gap-4', className)}>
      <div className='min-w-0'>
        <h1 className='text-xl font-medium sm:text-2xl'>{title}</h1>
        {description && <p className='text-muted-foreground mt-1 max-w-2xl text-sm'>{description}</p>}
      </div>
      {actions && <div className='flex flex-wrap items-center gap-2'>{actions}</div>}
    </div>
  );
}
