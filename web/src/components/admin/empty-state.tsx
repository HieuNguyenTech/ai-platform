import type { ComponentType } from 'react';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';

export type EmptyProps = {
  icon?: ComponentType<{ className?: string }>;
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
};

export function EmptyState({ icon: Icon, title, description, action }: EmptyProps) {
  return (
    <Empty className='py-10'>
      <EmptyHeader>
        {Icon && (
          <EmptyMedia variant='icon'>
            <Icon />
          </EmptyMedia>
        )}
        <EmptyTitle>{title}</EmptyTitle>
        {description && <EmptyDescription>{description}</EmptyDescription>}
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  );
}
