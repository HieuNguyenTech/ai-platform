'use client';

import type { ComponentType } from 'react';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';

export type RowAction =
  | { label: string; icon?: ComponentType<{ className?: string }>; onClick: () => void; destructive?: boolean }
  | 'separator';

/** Menu "..." cuối dòng bảng: gom các thao tác phụ để bảng gọn. */
export function RowActions({ actions }: { actions: RowAction[] }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant='ghost' size='icon-sm' aria-label='Thao tác' onClick={(e) => e.stopPropagation()} />}
      >
        <Icons.dots />
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end' className='min-w-44'>
        {actions.map((a, i) =>
          a === 'separator' ? (
            <DropdownMenuSeparator key={i} />
          ) : (
            <DropdownMenuItem key={a.label} variant={a.destructive ? 'destructive' : 'default'} onClick={a.onClick}>
              {a.icon && <a.icon />}
              {a.label}
            </DropdownMenuItem>
          )
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
