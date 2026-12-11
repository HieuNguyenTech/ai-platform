import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

/** Nhãn + ô nhập + gợi ý, dùng cho mọi form. */
export function FormField({
  label,
  htmlFor,
  hint,
  optional,
  className,
  children
}: {
  label: string;
  htmlFor?: string;
  hint?: React.ReactNode;
  optional?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn('grid content-start gap-1.5', className)}>
      <Label htmlFor={htmlFor}>
        {label}
        {optional && <span className='text-muted-foreground font-normal'>(không bắt buộc)</span>}
      </Label>
      {children}
      {hint && <p className='text-muted-foreground text-xs'>{hint}</p>}
    </div>
  );
}

export const splitList = (s: string) =>
  s
    .split(/[\n,]/)
    .map((x) => x.trim())
    .filter(Boolean);
