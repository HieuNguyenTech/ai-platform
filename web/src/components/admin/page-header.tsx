import type { ComponentType } from 'react';
import { cn } from '@/lib/utils';

/** Đầu trang thống nhất: icon, tiêu đề, mô tả ngắn, nút hành động bên phải. */
export function PageHeader({
  icon: Icon,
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
      <div className='flex min-w-0 items-start gap-3'>
        {Icon && (
          <div className='bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-lg'>
            <Icon className='size-5' />
          </div>
        )}
        <div className='min-w-0'>
          <h1 className='text-xl font-semibold tracking-tight sm:text-2xl'>{title}</h1>
          {description && <p className='text-muted-foreground mt-1 max-w-2xl text-sm'>{description}</p>}
        </div>
      </div>
      {actions && <div className='flex flex-wrap items-center gap-2'>{actions}</div>}
    </div>
  );
}
