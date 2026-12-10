import { statusInfo, type Tone } from '@/lib/format';
import { cn } from '@/lib/utils';

const TONE: Record<Tone, string> = {
  success: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  warning: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
  danger: 'bg-destructive/10 text-destructive',
  info: 'bg-sky-500/10 text-sky-700 dark:text-sky-400',
  neutral: 'bg-muted text-muted-foreground'
};
const DOT: Record<Tone, string> = {
  success: 'bg-emerald-500',
  warning: 'bg-amber-500',
  danger: 'bg-destructive',
  info: 'bg-sky-500',
  neutral: 'bg-muted-foreground/60'
};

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
      className={cn('inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap', TONE[t], className)}
    >
      <span className={cn('size-1.5 rounded-full', DOT[t])} />
      {label ?? info.label}
    </span>
  );
}
