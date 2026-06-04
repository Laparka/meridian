import { forwardRef } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils.ts';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 font-semibold transition-all cursor-pointer disabled:opacity-50 disabled:pointer-events-none',
  {
    variants: {
      variant: {
        primary:
          'signature-gradient text-on-primary rounded-xl font-headline font-bold ambient-shadow hover:-translate-y-0.5 active:scale-95',
        secondary:
          'bg-surface-container-highest text-on-surface rounded-xl hover:bg-surface-dim active:scale-[0.98]',
        destructive:
          'bg-error-container text-on-error-container rounded-xl hover:bg-error/20 active:scale-[0.98]',
        ghost:
          'bg-transparent text-primary font-bold hover:text-primary-container',
      },
      size: {
        sm: 'px-3 py-1.5 text-xs',
        md: 'px-4 py-2 text-sm',
        lg: 'px-6 py-3 text-sm',
        pill: 'px-6 py-3 text-sm rounded-2xl',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
    },
  },
);

type ButtonVariantProps = VariantProps<typeof buttonVariants>;

interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    ButtonVariantProps {
  icon?: string;
  isLoading?: boolean;
  fullWidth?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, icon, isLoading, fullWidth, children, disabled, ...props }, ref) => {
    return (
      <button
        ref={ref}
        type="button"
        disabled={disabled || isLoading}
        className={cn(
          buttonVariants({ variant, size }),
          'relative',
          fullWidth && 'w-full',
          className,
        )}
        {...props}
        data-component="Button"
      >
        <span className={cn('inline-flex items-center gap-2', isLoading && 'invisible')}>
          {icon && (
            <span className="material-symbols-outlined text-[1.2em]">
              {icon}
            </span>
          )}
          {children}
        </span>
        {isLoading && (
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="material-symbols-outlined animate-spin text-[1.2em]">
              progress_activity
            </span>
          </span>
        )}
      </button>
    );
  },
);

Button.displayName = 'Button';
