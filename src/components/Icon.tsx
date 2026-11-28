import type { CSSProperties, ReactNode } from 'react';

interface IconProps {
  name: string;
  size?: number;
  filled?: boolean;
  className?: string;
  style?: CSSProperties;
  slot?: string;
}

export function Icon({ name, size = 24, filled = false, className = '', style, slot }: IconProps) {
  return (
    <span
      slot={slot}
      aria-hidden="true"
      className={`mi material-symbols-rounded ${filled ? 'is-filled' : ''} ${className}`.trim()}
      style={{ fontSize: `${size}px`, ...style }}
    >
      {name}
    </span>
  );
}

interface IconButtonProps {
  icon: string;
  label: string;
  onClick?: (event: React.MouseEvent<HTMLElement>) => void;
  disabled?: boolean;
  filled?: boolean;
  size?: number;
  className?: string;
  toggled?: boolean;
  type?: 'button' | 'submit';
}

export function IconButton({
  icon,
  label,
  onClick,
  disabled,
  filled,
  size = 22,
  className = '',
  toggled,
  type = 'button',
}: IconButtonProps) {
  return (
    <md-icon-button
      aria-label={label}
      title={label}
      aria-pressed={toggled === undefined ? undefined : toggled}
      disabled={disabled || undefined}
      onClick={onClick}
      className={`app-icon-button ${toggled ? 'is-toggled' : ''} ${className}`.trim()}
      type={type}
    >
      <Icon name={icon} size={size} filled={filled} />
    </md-icon-button>
  );
}

interface ButtonProps {
  children: ReactNode;
  onClick?: (event: React.MouseEvent<HTMLElement>) => void;
  icon?: string;
  disabled?: boolean;
  className?: string;
  type?: 'button' | 'submit';
  title?: string;
}

function iconSlot(icon?: string) {
  return icon ? (
    <span slot="icon" className="mi material-symbols-rounded button-icon" aria-hidden="true">
      {icon}
    </span>
  ) : null;
}

export function PrimaryButton({
  children,
  onClick,
  icon,
  disabled,
  className = '',
  type = 'button',
  title,
}: ButtonProps) {
  return (
    <md-filled-button
      onClick={onClick}
      disabled={disabled || undefined}
      className={`app-button ${className}`.trim()}
      type={type}
      title={title}
    >
      {iconSlot(icon)}
      {children}
    </md-filled-button>
  );
}

export function SecondaryButton({
  children,
  onClick,
  icon,
  disabled,
  className = '',
  type = 'button',
  title,
}: ButtonProps) {
  return (
    <md-outlined-button
      onClick={onClick}
      disabled={disabled || undefined}
      className={`app-button ${className}`.trim()}
      type={type}
      title={title}
    >
      {iconSlot(icon)}
      {children}
    </md-outlined-button>
  );
}

export function GhostButton({
  children,
  onClick,
  icon,
  disabled,
  className = '',
  type = 'button',
  title,
}: ButtonProps) {
  return (
    <md-text-button
      onClick={onClick}
      disabled={disabled || undefined}
      className={`app-button ${className}`.trim()}
      type={type}
      title={title}
    >
      {iconSlot(icon)}
      {children}
    </md-text-button>
  );
}

interface TonalFabProps {
  icon: string;
  label: string;
  onClick: () => void;
  extended?: string;
  className?: string;
}

export function TonalFab({ icon, label, onClick, extended, className = '' }: TonalFabProps) {
  return (
    <md-fab
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`app-fab ${extended ? 'is-extended' : ''} ${className}`.trim()}
      variant="primary"
      label={extended || undefined}
    >
      <Icon slot="icon" name={icon} size={24} />
      {extended ? <span slot="label">{extended}</span> : null}
    </md-fab>
  );
}
