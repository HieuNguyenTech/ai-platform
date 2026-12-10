'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/**
 * Chép vào clipboard. Trang chạy http (không phải https/localhost) thì trình duyệt không cho dùng
 * navigator.clipboard, nên dùng cách dự phòng bằng ô nhập ẩn.
 */
export async function writeClipboard(value: string) {
  try {
    if (window.isSecureContext && navigator.clipboard) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    /* thử cách dự phòng */
  }
  const el = document.createElement('textarea');
  el.value = value;
  el.setAttribute('readonly', '');
  el.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none';
  document.body.appendChild(el);
  el.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  el.remove();
  return ok;
}

export async function copyText(value: string) {
  const ok = await writeClipboard(value);
  if (ok) toast.success('Đã sao chép vào clipboard');
  else toast.error('Trình duyệt không cho sao chép. Hãy bôi đen và nhấn Ctrl+C.');
  return ok;
}

/** Trạng thái "vừa sao chép" trong một khoảng ngắn, để chạy hiệu ứng. */
export function useCopy(duration = 1800) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = useCallback(
    async (value: string) => {
      const ok = await copyText(value);
      if (!ok) return;
      setCopied(false);
      clearTimeout(timer.current);
      // Khung hình kế tiếp: chạy lại hiệu ứng kể cả khi bấm liên tục.
      requestAnimationFrame(() => setCopied(true));
      timer.current = setTimeout(() => setCopied(false), duration);
    },
    [duration]
  );
  return { copied, copy };
}

/** Biểu tượng sao chép đổi sang dấu tích: xoay, phóng to và mờ dần chồng lên nhau. */
function CopyIcon({ copied }: { copied: boolean }) {
  return (
    <span className='relative inline-flex size-4 shrink-0'>
      <Icons.copy
        className={cn(
          'absolute inset-0 size-4 transition-all duration-300 ease-out',
          copied ? 'scale-50 -rotate-90 opacity-0' : 'scale-100 rotate-0 opacity-100'
        )}
      />
      <Icons.check
        className={cn(
          'absolute inset-0 size-4 transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)]',
          copied ? 'scale-100 rotate-0 opacity-100' : 'scale-50 rotate-90 opacity-0'
        )}
      />
    </span>
  );
}

export function CopyButton({
  value,
  label = 'Sao chép',
  size = 'sm',
  onCopied
}: {
  value: string;
  label?: string;
  size?: 'sm' | 'icon-sm';
  onCopied?: () => void;
}) {
  const { copied, copy } = useCopy();
  return (
    <Button
      type='button'
      variant='outline'
      size={size}
      aria-label={copied ? 'Đã sao chép' : label}
      data-copied={copied || undefined}
      className={cn(
        'relative overflow-visible transition-colors duration-300',
        copied && 'border-primary/50 bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary'
      )}
      onClick={async (e) => {
        e.stopPropagation();
        await copy(value);
        onCopied?.();
      }}
    >
      {copied && <span aria-hidden className='border-primary/60 pointer-events-none absolute inset-0 animate-ping rounded-[inherit] border [animation-iteration-count:1]' />}
      <CopyIcon copied={copied} />
      {size === 'sm' && (
        <span key={copied ? 'done' : 'idle'} className='animate-in fade-in slide-in-from-bottom-1 duration-200'>
          {copied ? 'Đã sao chép' : label}
        </span>
      )}
      <span className='sr-only' aria-live='polite'>
        {copied ? 'Đã sao chép' : ''}
      </span>
    </Button>
  );
}

/** Bật cờ trong một khoảng ngắn (cho hiệu ứng nháy). */
function useFlash(duration = 900) {
  const [on, setOn] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const trigger = useCallback(() => {
    clearTimeout(timer.current);
    setOn(true);
    timer.current = setTimeout(() => setOn(false), duration);
  }, [duration]);
  return [on, trigger] as const;
}

/** Viền sáng chạy quanh ô khi vừa sao chép. */
const flash = (on: boolean) =>
  cn('transition-[box-shadow,background-color,border-color] duration-500', on && 'border-primary/60 bg-primary/5 ring-primary/25 ring-4');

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
  const [flashing, triggerFlash] = useFlash();
  return (
    <div className='grid gap-1.5'>
      {label && <span className='text-sm font-medium'>{label}</span>}
      <div className='flex items-start gap-2'>
        <code
          className={cn(
            'bg-muted/60 min-w-0 flex-1 rounded-md border px-3 py-2 font-mono text-xs leading-relaxed',
            multiline ? 'break-all whitespace-pre-wrap' : 'truncate',
            hidden && 'text-muted-foreground tracking-widest',
            flash(flashing)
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
          value && <CopyButton value={value} onCopied={triggerFlash} />
        )}
        {actions}
      </div>
      {hint && <p className='text-muted-foreground text-xs'>{hint}</p>}
    </div>
  );
}

export function CodeBlock({ code, label }: { code: string; label?: string }) {
  const [flashing, triggerFlash] = useFlash();
  return (
    <div className={cn('overflow-hidden rounded-lg border', flash(flashing))}>
      <div className='bg-muted/60 flex items-center justify-between border-b px-3 py-1.5'>
        <span className='text-muted-foreground font-mono text-xs'>{label}</span>
        <CopyButton value={code} onCopied={triggerFlash} />
      </div>
      <pre className='bg-muted/20 max-h-[28rem] overflow-auto p-4 text-xs leading-relaxed'>
        <code>{code}</code>
      </pre>
    </div>
  );
}
