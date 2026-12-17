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
    <div className={cn('flex flex-wrap items-end justify-between gap-4 border-b border-border/70 pb-5', className)}>
      <div className='min-w-0'>
        <h1 className='text-2xl font-medium tracking-tight sm:text-[1.75rem]'>{title}</h1>
        {description && <p className='text-muted-foreground mt-1 max-w-2xl text-sm'>{description}</p>}
      </div>
      {actions && <div className='flex w-full flex-wrap items-center gap-2 sm:w-auto'>{actions}</div>}
    </div>
  );
}
