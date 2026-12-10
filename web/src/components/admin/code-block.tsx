'use client';

import { toast } from 'sonner';
import { Button } from '@/components/ui/button';

export function CodeBlock({ code, label }: { code: string; label?: string }) {
  return (
    <div className='bg-muted relative rounded-md'>
      <div className='flex items-center justify-between border-b px-3 py-1.5'>
        <span className='text-muted-foreground text-xs'>{label}</span>
        <Button
          type='button'
          size='sm'
          variant='ghost'
          onClick={() => {
            void navigator.clipboard.writeText(code);
            toast.success('Đã sao chép');
          }}
        >
          Sao chép
        </Button>
      </div>
      <pre className='overflow-x-auto p-3 text-xs leading-relaxed'>
        <code>{code}</code>
      </pre>
    </div>
  );
}
