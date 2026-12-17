import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';

/** Khối nội dung chuẩn của mọi trang: tiêu đề, mô tả, hành động, thân. `flush` = thân sát mép (cho bảng). */
export function Section({
  title,
  description,
  action,
  children,
  flush,
  className
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  flush?: boolean;
  className?: string;
}) {
  return (
    <Card className={cn('shadow-none', flush && 'gap-0 pb-0', className)}>
      {(title || description || action) && (
          <CardHeader className={cn('gap-1.5', flush && 'border-b pb-4')}>
          {title && <CardTitle>{title}</CardTitle>}
          {description && <CardDescription>{description}</CardDescription>}
          {action && <CardAction>{action}</CardAction>}
        </CardHeader>
      )}
      <CardContent className={cn(flush && 'px-0')}>{children}</CardContent>
    </Card>
  );
}
