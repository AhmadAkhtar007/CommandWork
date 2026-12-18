import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import type * as React from 'react';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-md text-[13px] font-medium transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-accent/60 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas disabled:pointer-events-none disabled:opacity-40 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-accent text-[#0A0A0A] hover:bg-[#a68df2]',
        light: 'bg-[#EBEBEB] text-[#0A0A0A] hover:bg-white',
        secondary: 'border border-border bg-raised text-text hover:border-border-strong hover:bg-[#17171a]',
        ghost: 'text-mutedtext hover:bg-white/5 hover:text-text',
        danger: 'bg-danger/10 text-danger hover:bg-danger/20',
        reject: 'border border-danger/35 text-danger hover:bg-danger/10',
      },
      size: {
        sm: 'h-7 rounded-sm px-2.5 text-[12px]',
        md: 'h-8 px-3',
        lg: 'h-9 px-4',
        icon: 'size-7 rounded-sm',
      },
    },
    defaultVariants: { variant: 'secondary', size: 'md' },
  },
);

interface ButtonProps
  extends React.ComponentProps<'button'>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : 'button';
  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

