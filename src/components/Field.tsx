import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { Icon } from './Icon';

interface FieldProps {
  label: string;
  value: string;
  onChange?: (value: string) => void;
  type?: string;
  placeholder?: string;
  supportingText?: string;
  errorText?: string;
  error?: boolean;
  disabled?: boolean;
  readonly?: boolean;
  required?: boolean;
  rows?: number;
  min?: number | string;
  max?: number | string;
  step?: number | string;
  prefixText?: string;
  suffixText?: string;
  leadingIcon?: string;
  trailingIcon?: string;
  onTrailingIconClick?: () => void;
  onEnter?: () => void;
  className?: string;
  autoFocus?: boolean;
  autoComplete?: string;
  name?: string;
  inputMode?: 'none' | 'text' | 'decimal' | 'numeric' | 'tel' | 'search' | 'email' | 'url';
}

export function Field({
  label,
  value,
  onChange,
  type = 'text',
  placeholder,
  supportingText,
  errorText,
  error,
  disabled,
  readonly,
  required,
  rows,
  min,
  max,
  step,
  prefixText,
  suffixText,
  leadingIcon,
  trailingIcon,
  onTrailingIconClick,
  onEnter,
  className = '',
  autoFocus,
  autoComplete,
  name,
  inputMode,
}: FieldProps) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!autoFocus) return;
    const timer = window.setTimeout(() => {
      const field = ref.current as (HTMLElement & { focus?: () => void }) | null;
      field?.focus?.();
    }, 120);
    return () => window.clearTimeout(timer);
  }, [autoFocus]);

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const key = event.key;
    if (key === 'Enter' && !event.shiftKey && type !== 'textarea' && onEnter) {
      event.preventDefault();
      onEnter();
    }
  };

  return (
    <md-outlined-text-field
      ref={ref}
      class={`app-field ${className}`.trim()}
      label={label}
      value={value}
      type={type}
      placeholder={placeholder}
      supporting-text={supportingText}
      error-text={error && errorText ? errorText : undefined}
      error={error || undefined}
      disabled={disabled || undefined}
      readonly={readonly || undefined}
      required={required || undefined}
      rows={rows}
      min={min}
      max={max}
      step={step}
      prefix-text={prefixText}
      suffix-text={suffixText}
      name={name}
      autocomplete={autoComplete}
      inputmode={inputMode}
      data-field-error={error ? 'true' : undefined}
      onInput={(event) => {
        const target = event.target as unknown as { value: string };
        onChange?.(target.value);
      }}
      onKeyDown={handleKeyDown}
    >
      {leadingIcon ? (
        <Icon slot="leading-icon" name={leadingIcon} size={20} />
      ) : null}
      {trailingIcon ? (
        <span
          slot="trailing-icon"
          className="field-trailing-icon"
          role={onTrailingIconClick ? 'button' : undefined}
          tabIndex={onTrailingIconClick ? 0 : undefined}
          onClick={onTrailingIconClick}
          onKeyDown={(event) => {
            if (onTrailingIconClick && (event.key === 'Enter' || event.key === ' ')) {
              event.preventDefault();
              onTrailingIconClick();
            }
          }}
        >
          <Icon name={trailingIcon} size={20} />
        </span>
      ) : null}
    </md-outlined-text-field>
  );
}

interface PlainFieldProps {
  label: string;
  children: ReactNode;
  hint?: string;
  className?: string;
}

export function FieldGroup({ label, children, hint }: PlainFieldProps) {
  return (
    <label className="plain-field">
      <span className="plain-field-label">{label}</span>
      {children}
      {hint ? <span className="plain-field-hint">{hint}</span> : null}
    </label>
  );
}
