import type { ComponentType } from 'react';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import type { Tone } from '@/lib/format';
import { cn } from '@/lib/utils';

const TONE: Record<Tone, string> = {
  success: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  warning: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
  danger: 'bg-destructive/10 text-destructive',
  info: 'bg-sky-500/10 text-sky-600 dark:text-sky-400',
  neutral: 'bg-primary/10 text-primary'
};

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'neutral',
  loading
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: ComponentType<{ className?: string }>;
  tone?: Tone;
  loading?: boolean;
}) {
  return (
    <Card className='from-primary/5 to-card flex-row items-center gap-4 bg-gradient-to-t px-5 py-4 shadow-xs'>
      {Icon && (
        <div className={cn('flex size-11 shrink-0 items-center justify-center rounded-xl', TONE[tone])}>
          <Icon className='size-5' />
        </div>
      )}
      <div className='min-w-0'>
        <p className='text-muted-foreground text-sm'>{label}</p>
        {loading ? (
          <Skeleton className='mt-1 h-7 w-16' />
        ) : (
          <p className='text-2xl font-semibold tabular-nums'>{value}</p>
        )}
        {hint && <p className='text-muted-foreground truncate text-xs'>{hint}</p>}
      </div>
    </Card>
  );
}
