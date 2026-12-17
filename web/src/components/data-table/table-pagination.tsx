'use client';

import { useId } from 'react';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';

export const DEFAULT_PAGE_SIZES = [10, 20, 30, 50, 100];

/** Trang 1, trang cuối, các trang quanh trang hiện tại; null là dấu "…". */
export function pageWindow(page: number, totalPages: number) {
  return Array.from({ length: totalPages }, (_, i) => i + 1)
    .filter((i) => i === 1 || i === totalPages || Math.abs(i - page) <= 1 || (page <= 2 && i <= 3))
    .flatMap((i, idx, all) => (idx && i - all[idx - 1] > 1 ? [null, i] : [i]));
}

/** Bộ phân trang chung: số dòng mỗi trang và khoảng đang xem bên trái, các trang bên phải. */
export function TablePagination({
  page,
  totalPages,
  pageSize,
  totalItems,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = DEFAULT_PAGE_SIZES,
  className
}: {
  page: number;
  totalPages: number;
  pageSize: number;
  totalItems: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  pageSizeOptions?: number[];
  className?: string;
}) {
  const labelId = useId();
  const pageCount = Math.max(totalPages, 1);
  const options = pageSizeOptions.includes(pageSize) ? pageSizeOptions : [...pageSizeOptions, pageSize].sort((a, b) => a - b);
  const from = totalItems ? (page - 1) * pageSize + 1 : 0;
  const to = Math.min(page * pageSize, totalItems);

  return (
    <nav data-slot='table-pagination' className={cn('flex w-full flex-wrap items-center justify-between gap-3 pt-1', className)}>
      <div className='flex flex-wrap items-center gap-3 text-sm'>
        <span id={labelId} className='text-muted-foreground whitespace-nowrap'>
          Số dòng mỗi trang
        </span>
        <Select value={`${pageSize}`} onValueChange={(v) => v != null && onPageSizeChange(Number(v))}>
          <SelectTrigger aria-labelledby={labelId} className='h-9 w-20 data-[size=default]:h-9'>
            <SelectValue />
          </SelectTrigger>
          <SelectContent side='top'>
            <SelectGroup>
              {options.map((o) => (
                <SelectItem key={o} value={`${o}`}>
                  {o}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <span role='status' className='text-muted-foreground whitespace-nowrap'>
          {from} đến {to} trong tổng số {totalItems.toLocaleString('vi-VN')}
        </span>
      </div>
      <ul className='flex items-center gap-1 text-sm'>
        <li>
          <Button variant='ghost' size='sm' className='text-muted-foreground gap-1 px-2' disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
            <Icons.chevronLeft className='text-primary size-4' />
            Trước
          </Button>
        </li>
        {pageWindow(page, pageCount).map((item, i) => (
          <li key={item ?? `gap-${i}`}>
            {item === null ? (
              <span aria-hidden className='text-muted-foreground inline-flex size-9 items-center justify-center'>
                …
              </span>
            ) : (
              <Button
                variant={item === page ? 'outline' : 'ghost'}
                size='icon'
                className={cn('size-9 font-medium', item === page && 'shadow-xs')}
                aria-label={`Trang ${item}`}
                aria-current={item === page ? 'page' : undefined}
                onClick={() => item !== page && onPageChange(item)}
              >
                {item}
              </Button>
            )}
          </li>
        ))}
        <li>
          <Button variant='ghost' size='sm' className='gap-1 px-2 font-medium' disabled={page >= pageCount} onClick={() => onPageChange(page + 1)}>
            Sau
            <Icons.chevronRight className='text-primary size-4' />
          </Button>
        </li>
      </ul>
    </nav>
  );
}
