import { statusInfo, type Tone } from '@/lib/format';
import { TONE_DOT, TONE_SOFT } from '@/lib/tone';
import { cn } from '@/lib/utils';

/** Nhãn trạng thái thống nhất. Truyền `status` (mã kỹ thuật) hoặc `label` + `tone`. */
export function StatusBadge({
  status,
  label,
  tone,
  title,
  className
}: {
  status?: string;
  label?: string;
  tone?: Tone;
  title?: string;
  className?: string;
}) {
  const info = status ? statusInfo(status) : { label: label ?? '', tone: tone ?? 'neutral' };
  const t = tone ?? info.tone;
  return (
    <span
      title={title}
      className={cn('inline-flex h-6 items-center gap-1.5 rounded-md px-2 text-xs font-medium whitespace-nowrap', TONE_SOFT[t], className)}
    >
      <span className={cn('size-1.5 rounded-full', TONE_DOT[t])} />
      {label ?? info.label}
    </span>
  );
}
