import * as React from 'react';
import { Input as InputPrimitive } from '@base-ui/react/input';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

const inputVariants = cva(
  'w-full min-w-0 rounded-lg border border-input bg-transparent transition-colors outline-none file:inline-flex file:border-0 file:bg-transparent file:font-medium placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:bg-input/30 dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40',
  {
    variants: {
      size: {
        xs: 'h-8 px-2 text-xs file:h-5 file:text-xs',
        sm: 'h-9 px-2.5 text-sm file:h-6 file:text-xs',
        default: 'min-h-11 h-11 px-3 text-sm file:h-7 file:text-sm',
        lg: 'h-12 px-4 text-base file:h-8 file:text-sm'
      }
    },
    defaultVariants: { size: 'default' }
  }
);

function Input({ className, type, size, ...props }: Omit<React.ComponentProps<'input'>, 'size'> & VariantProps<typeof inputVariants>) {
  return (
    <InputPrimitive
      type={type}
      data-slot='input'
      className={cn(inputVariants({ size }), className)}
      {...props}
    />
  );
}

export { Input };
