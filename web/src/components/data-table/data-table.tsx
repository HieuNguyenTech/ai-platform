'use client';

import { IconChevronDown, IconChevronUp, IconEyeClosed, IconSelector } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { EmptyState, type EmptyProps } from '@/components/admin/empty-state';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { useListParams } from '@/hooks/use-list-params';
import { cn } from '@/lib/utils';
import { TablePagination } from './table-pagination';

export type Column<T> = {
  id: string;
  header: string;
  cell: (row: T) => React.ReactNode;
  /** Tên cột gửi lên API trong `sort=<sortKey>.asc|desc`. Không đặt = không sắp xếp được. */
  sortKey?: string;
  align?: 'left' | 'right';
  className?: string;
  /** Mặc định ẩn được (trừ cột thao tác). */
  hideable?: boolean;
};

export type PageMeta = { total: number; page: number; limit: number; totalPages: number };
type ListApi = ReturnType<typeof useListParams>;

/**
 * Bảng dùng chung của toàn trang quản trị (theo mẫu dashboard của template):
 * thanh công cụ (tìm kiếm, bộ lọc, xóa lọc, ẩn/hiện cột), tiêu đề cột có sắp xếp,
 * khung có viền với tiêu đề dính trên cùng, phân trang. Trạng thái nằm trên URL qua `list`.
 */
export function DataTable<T>({
  columns,
  data,
  meta,
  list,
  rowKey,
  loading,
  error,
  empty,
  onRowClick,
  searchPlaceholder,
  filters,
  actions
}: {
  columns: Column<T>[];
  data: T[] | undefined;
  meta?: PageMeta;
  list?: ListApi;
  rowKey: (row: T) => string;
  loading?: boolean;
  error?: Error | null;
  empty: EmptyProps;
  onRowClick?: (row: T) => void;
  searchPlaceholder?: string;
  filters?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  const [hidden, setHidden] = useState<Record<string, boolean>>({});
  const visible = columns.filter((c) => !hidden[c.id]);
  const showToolbar = !!(list || filters || actions);

  return (
    <div data-slot='data-table' className='flex flex-col gap-4'>
      {showToolbar && (
        <div className='flex w-full flex-wrap items-start justify-between gap-3'>
          <div className='flex flex-1 flex-wrap items-center gap-2'>
            {list && searchPlaceholder !== undefined && <SearchInput list={list} placeholder={searchPlaceholder} />}
            {filters}
            {list?.isFiltered && (
              <Button variant='outline' className='h-9 border-dashed' onClick={list.reset}>
                <Icons.close />
                Xóa lọc
              </Button>
            )}
          </div>
          <div className='flex items-center gap-2'>
            {actions}
            <ViewOptions columns={columns} hidden={hidden} setHidden={setHidden} />
          </div>
        </div>
      )}

      <div className='overflow-hidden rounded-[var(--console-radius-card)] border border-border/80'>
        <div className='max-h-[70vh] overflow-auto'>
          <Table className='min-w-[40rem]'>
            <TableHeader className='bg-muted/60 sticky top-0 z-10'>
              <TableRow className='hover:bg-muted/60'>
                {visible.map((c) => (
                  <TableHead key={c.id} className={cn('h-10 first:ps-4 last:pe-4', c.align === 'right' && 'text-right', c.className)}>
                    <ColumnHeader column={c} list={list} onHide={() => setHidden((h) => ({ ...h, [c.id]: true }))} />
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {error ? (
                <TableRow>
                  <TableCell colSpan={visible.length} className='text-destructive h-24 text-center'>
                    {error.message}
                  </TableCell>
                </TableRow>
              ) : loading || !data ? (
                Array.from({ length: meta?.limit && meta.limit < 10 ? meta.limit : 6 }, (_, r) => (
                  <TableRow key={r} className='hover:bg-transparent'>
                    {visible.map((c) => (
                      <TableCell key={c.id} className='first:ps-4 last:pe-4'>
                        <Skeleton className='h-5 w-full max-w-36' />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : data.length === 0 ? (
                <TableRow className='hover:bg-transparent'>
                  <TableCell colSpan={visible.length}>
                    <EmptyState {...(list?.isFiltered ? { icon: Icons.search, title: 'Không có kết quả', description: 'Thử từ khóa khác hoặc bỏ bớt bộ lọc.' } : empty)} />
                  </TableCell>
                </TableRow>
              ) : (
                data.map((row) => (
                  <TableRow key={rowKey(row)} className={cn(onRowClick && 'cursor-pointer')} onClick={onRowClick ? () => onRowClick(row) : undefined}>
                    {visible.map((c) => (
                      <TableCell
                        key={c.id}
                        className={cn('h-12 py-2.5 first:ps-4 last:pe-4', c.align === 'right' && 'text-right tabular-nums', c.className)}
                      >
                        {c.cell(row)}
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {list && meta && (
        <TablePagination
          page={meta.page}
          totalPages={meta.totalPages}
          pageSize={meta.limit}
          totalItems={meta.total}
          onPageChange={(page) => list.set({ page }, false)}
          onPageSizeChange={(limit) => list.set({ limit })}
        />
      )}
    </div>
  );
}

function SearchInput({ list, placeholder }: { list: ListApi; placeholder: string }) {
  const [value, setValue] = useState(list.search);
  useEffect(() => setValue(list.search), [list.search]);
  useEffect(() => {
    if (value === list.search) return;
    const t = setTimeout(() => list.set({ search: value }), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <div className='relative'>
      <Icons.search className='text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2' />
      <Input value={value} onChange={(e) => setValue(e.target.value)} placeholder={placeholder} className='h-9 w-full min-w-56 ps-8 sm:w-56 lg:w-64' />
    </div>
  );
}

function ColumnHeader<T>({ column, list, onHide }: { column: Column<T>; list?: ListApi; onHide: () => void }) {
  const canSort = !!(column.sortKey && list);
  const canHide = column.hideable !== false && column.header !== '';
  if (!canSort && !canHide) return <span>{column.header}</span>;

  const [field, dir] = (list?.sort ?? '').split('.');
  const direction = canSort && field === column.sortKey ? dir : null;
  const setSort = (d: 'asc' | 'desc') => list!.set({ sort: direction === d ? null : `${column.sortKey}.${d}` });

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          'hover:bg-accent data-popup-open:bg-accent -ms-2 inline-flex h-8 items-center gap-1.5 rounded-md px-2 py-1.5 focus:outline-none [&_svg]:size-4 [&_svg]:shrink-0',
          column.align === 'right' && '-me-2 ms-0'
        )}
      >
        {column.header}
        {canSort &&
          (direction === 'desc' ? (
            <IconChevronDown className='text-primary' />
          ) : direction === 'asc' ? (
            <IconChevronUp className='text-primary' />
          ) : (
            <IconSelector className='text-muted-foreground' />
          ))}
      </DropdownMenuTrigger>
      <DropdownMenuContent align='start' className='w-36'>
        {canSort && (
          <>
            <DropdownMenuCheckboxItem checked={direction === 'asc'} onClick={() => setSort('asc')}>
              <IconChevronUp className='text-muted-foreground' />
              Tăng dần
            </DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem checked={direction === 'desc'} onClick={() => setSort('desc')}>
              <IconChevronDown className='text-muted-foreground' />
              Giảm dần
            </DropdownMenuCheckboxItem>
          </>
        )}
        {canHide && (
          <DropdownMenuCheckboxItem checked={false} onClick={onHide}>
            <IconEyeClosed className='text-muted-foreground' />
            Ẩn cột
          </DropdownMenuCheckboxItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ViewOptions<T>({
  columns,
  hidden,
  setHidden
}: {
  columns: Column<T>[];
  hidden: Record<string, boolean>;
  setHidden: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
}) {
  const hideable = columns.filter((c) => c.hideable !== false && c.header !== '');
  if (!hideable.length) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant='outline' className='h-9' />}>
        <Icons.adjustments />
        Hiển thị
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end' className='w-48'>
        <DropdownMenuGroup>
          <DropdownMenuLabel>Cột hiển thị</DropdownMenuLabel>
          <DropdownMenuSeparator />
          {hideable.map((c) => (
            <DropdownMenuCheckboxItem key={c.id} checked={!hidden[c.id]} onCheckedChange={(v) => setHidden((h) => ({ ...h, [c.id]: !v }))}>
              {c.header}
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
