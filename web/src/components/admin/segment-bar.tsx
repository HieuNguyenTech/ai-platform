import { cn } from '@/lib/utils';

/** Thanh tỉ lệ nhiều đoạn. Các đoạn cách nhau 2px để không phải phân biệt chỉ bằng màu. */
export function SegmentBar({
  segments,
  total,
  className
}: {
  segments: { label: string; value: number; color: string }[];
  /** Mặc định là tổng các đoạn. */
  total?: number;
  className?: string;
}) {
  const max = total ?? segments.reduce((n, s) => n + s.value, 0);
  return (
    <div
      role='img'
      aria-label={segments.map((s) => `${s.label}: ${s.value}`).join(', ')}
      className={cn('bg-muted flex h-2 gap-0.5 overflow-hidden rounded-full', className)}
    >
      {max > 0 &&
        segments
          .filter((s) => s.value > 0)
          .map((s) => (
            <div
              key={s.label}
              className={cn('min-w-1', s.color)}
              style={{ width: `${(s.value / max) * 100}%` }}
            />
          ))}
    </div>
  );
}
