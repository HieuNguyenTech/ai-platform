'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export function copyText(value: string) {
  void navigator.clipboard.writeText(value);
  toast.success('Đã sao chép');
}

export function CopyButton({ value, label = 'Sao chép', size = 'sm' }: { value: string; label?: string; size?: 'sm' | 'icon-sm' }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      type='button'
      variant='outline'
      size={size}
      aria-label={label}
      onClick={() => {
        copyText(value);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? <Icons.check /> : <Icons.copy />}
      {size === 'sm' && label}
    </Button>
  );
}

/** Ô hiển thị một giá trị để sao chép (khóa, mã nhúng...). `masked` = ẩn đến khi bấm hiện. */
export function CopyField({
  label,
  value,
  hint,
  masked,
  onReveal,
  multiline,
  actions
}: {
  label?: string;
  value: string | null;
  hint?: React.ReactNode;
  masked?: boolean;
  onReveal?: () => void;
  multiline?: boolean;
  actions?: React.ReactNode;
}) {
  const hidden = masked && !value;
  return (
    <div className='grid gap-1.5'>
      {label && <span className='text-sm font-medium'>{label}</span>}
      <div className='flex items-start gap-2'>
        <code
          className={cn(
            'bg-muted/60 min-w-0 flex-1 rounded-md border px-3 py-2 font-mono text-xs leading-relaxed',
            multiline ? 'break-all whitespace-pre-wrap' : 'truncate',
            hidden && 'text-muted-foreground tracking-widest'
          )}
        >
          {hidden ? '••••••••••••••••••••••••' : value}
        </code>
        {hidden && onReveal ? (
          <Button type='button' variant='outline' size='sm' onClick={onReveal}>
            <Icons.key />
            Hiện
          </Button>
        ) : (
          value && <CopyButton value={value} />
        )}
        {actions}
      </div>
      {hint && <p className='text-muted-foreground text-xs'>{hint}</p>}
    </div>
  );
}

export function CodeBlock({ code, label }: { code: string; label?: string }) {
  return (
    <div className='overflow-hidden rounded-lg border'>
      <div className='bg-muted/60 flex items-center justify-between border-b px-3 py-1.5'>
        <span className='text-muted-foreground font-mono text-xs'>{label}</span>
        <CopyButton value={code} />
      </div>
      <pre className='bg-muted/20 max-h-[28rem] overflow-auto p-4 text-xs leading-relaxed'>
        <code>{code}</code>
      </pre>
    </div>
  );
}
