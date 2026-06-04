import { forwardRef, useId, useState } from 'react';
import { cn } from '../../lib/utils.ts';

interface InputFieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  leadingIcon?: string;
}

export const InputField = forwardRef<HTMLInputElement, InputFieldProps>(
  ({ label, error, leadingIcon, className, id: externalId, onFocus, onBlur, ...props }, ref) => {
    const autoId = useId();
    const inputId = externalId ?? autoId;
    const [focused, setFocused] = useState(false);

    return (
      <div data-component="InputField" className={cn('flex flex-col', className)}>
        {label && (
          <label
            htmlFor={inputId}
            className="mb-1 text-xs font-semibold text-on-surface-variant"
          >
            {label}
          </label>
        )}
        <div
          className={cn(
            'flex items-center gap-2 rounded-lg px-4 py-2.5 transition-all',
            error
              ? 'ring-2 ring-error bg-surface-container-high'
              : focused
                ? 'bg-surface-container-lowest ring-2 ring-primary-container'
                : 'bg-surface-container-high',
          )}
        >
          {leadingIcon && (
            <span className="material-symbols-outlined text-xl text-on-surface-variant">
              {leadingIcon}
            </span>
          )}
          <input
            ref={ref}
            id={inputId}
            onFocus={(e) => {
              setFocused(true);
              onFocus?.(e);
            }}
            onBlur={(e) => {
              setFocused(false);
              onBlur?.(e);
            }}
            className="flex-1 bg-transparent text-sm text-on-surface placeholder:text-on-surface-variant/50 outline-none"
            {...props}
          />
        </div>
        {error && (
          <p className="mt-1 text-xs text-error">{error}</p>
        )}
      </div>
    );
  },
);

InputField.displayName = 'InputField';
