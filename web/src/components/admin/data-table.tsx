'use client';

import { Icons } from '@/components/icons';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { EmptyState, type EmptyProps } from './empty-state';

export type Column<T> = {
  key: string;
  header: React.ReactNode;
  cell: (row: T) => React.ReactNode;
  align?: 'left' | 'right';
  className?: string;
};

/** Bảng dùng chung: tự hiện khung đang tải, trạng thái trống có hướng dẫn, và lỗi. */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading,
  error,
  empty,
  onRowClick
}: {
  columns: Column<T>[];
  rows: T[] | undefined;
  rowKey: (row: T) => string;
  loading?: boolean;
  error?: Error | null;
  empty: EmptyProps;
  onRowClick?: (row: T) => void;
}) {
  if (error) {
    return (
      <div className='text-destructive flex items-center gap-2 px-6 py-8 text-sm'>
        <Icons.alertCircle className='size-4' />
        {error.message}
      </div>
    );
  }
  if (!loading && rows && rows.length === 0) return <EmptyState {...empty} />;

  return (
    <Table>
      <TableHeader>
        <TableRow className='hover:bg-transparent'>
          {columns.map((c, i) => (
            <TableHead
              key={c.key}
              className={cn(
                'text-muted-foreground h-10 text-xs font-medium tracking-wide uppercase',
                i === 0 && 'ps-6',
                i === columns.length - 1 && 'pe-6',
                c.align === 'right' && 'text-right',
                c.className
              )}
            >
              {c.header}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {loading || !rows
          ? Array.from({ length: 4 }, (_, r) => (
              <TableRow key={r}>
                {columns.map((c, i) => (
                  <TableCell key={c.key} className={cn(i === 0 && 'ps-6', i === columns.length - 1 && 'pe-6')}>
                    <Skeleton className='h-4 w-full max-w-32' />
                  </TableCell>
                ))}
              </TableRow>
            ))
          : rows.map((row) => (
              <TableRow
                key={rowKey(row)}
                className={cn(onRowClick && 'cursor-pointer')}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
              >
                {columns.map((c, i) => (
                  <TableCell
                    key={c.key}
                    className={cn(
                      'py-3',
                      i === 0 && 'ps-6',
                      i === columns.length - 1 && 'pe-6',
                      c.align === 'right' && 'text-right tabular-nums',
                      c.className
                    )}
                  >
                    {c.cell(row)}
                  </TableCell>
                ))}
              </TableRow>
            ))}
      </TableBody>
    </Table>
  );
}
