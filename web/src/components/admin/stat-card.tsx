import type { ComponentType } from 'react';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import type { Tone } from '@/lib/format';
import { TONE_DOT, TONE_TEXT } from '@/lib/tone';
import { cn } from '@/lib/utils';

/** Số liệu: nhãn, giá trị lớn, ghi chú. Màu chỉ xuất hiện khi mang nghĩa (chấm trạng thái), không trang trí. */
export function StatCard({
  label,
  value,
  hint,
  tone = 'neutral',
  loading,
  className,
  compact = false,
  children
}: {
  /** Phần trực quan thêm dưới số liệu (thanh tỉ lệ...). */
  children?: React.ReactNode;
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  /** Giữ để tương thích, không còn hiển thị. */
  icon?: ComponentType<{ className?: string }>;
  tone?: Tone;
  loading?: boolean;
  className?: string;
  compact?: boolean;
}) {
  return (
    <Card className={cn(compact ? 'gap-1 border-border px-3 py-3' : 'gap-1.5 border-border px-5 py-4 shadow-none', className)}>
      <p className='text-muted-foreground flex items-center gap-2 text-sm'>
        {tone !== 'neutral' && <span className={cn('size-1.5 shrink-0 rounded-full', TONE_DOT[tone])} />}
        <span className='truncate'>{label}</span>
      </p>
      {loading ? <Skeleton className={compact ? 'mt-1 h-7 w-16' : 'mt-1 h-8 w-20'} /> : <p className={cn(compact ? 'text-xl leading-7' : 'text-[1.75rem] leading-9', 'font-medium tracking-tight tabular-nums')}>{value}</p>}
      {children}
      {hint && <p className={cn('line-clamp-2 text-xs', tone === 'danger' ? TONE_TEXT.danger : 'text-muted-foreground')}>{hint}</p>}
    </Card>
  );
}
