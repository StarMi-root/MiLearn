import type { ReactNode } from 'react';
import { Icon, PrimaryButton, SecondaryButton } from './Icon';

interface EmptyStateProps {
  icon: string;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
  compact?: boolean;
  children?: ReactNode;
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
  secondaryLabel,
  onSecondary,
  compact,
  children,
}: EmptyStateProps) {
  return (
    <div className={`empty-state ${compact ? 'is-compact' : ''}`.trim()}>
      <div className="empty-orb" aria-hidden="true">
        <Icon name={icon} size={compact ? 26 : 36} />
      </div>
      <h3>{title}</h3>
      <p>{description}</p>
      {children}
      {actionLabel || secondaryLabel ? (
        <div className="empty-actions">
          {actionLabel && onAction ? (
            <PrimaryButton icon="add" onClick={onAction}>
              {actionLabel}
            </PrimaryButton>
          ) : null}
          {secondaryLabel && onSecondary ? (
            <SecondaryButton icon="auto_awesome" onClick={onSecondary}>
              {secondaryLabel}
            </SecondaryButton>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

interface SectionHeadProps {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}

export function SectionHead({ eyebrow, title, description, action }: SectionHeadProps) {
  return (
    <div className="section-head">
      <div>
        {eyebrow ? <span className="section-eyebrow">{eyebrow}</span> : null}
        <h2>{title}</h2>
        {description ? <p>{description}</p> : null}
      </div>
      {action ? <div className="section-head-action">{action}</div> : null}
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  backLabel,
  onBack,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  backLabel?: string;
  onBack?: () => void;
}) {
  return (
    <header className="page-header">
      {onBack ? (
        <button type="button" className="page-back" onClick={onBack}>
          <Icon name="arrow_back" size={18} />
          {backLabel ?? '返回'}
        </button>
      ) : null}
      <div className="page-header-row">
        <div>
          {eyebrow ? <span className="section-eyebrow">{eyebrow}</span> : null}
          <h2 className="page-title">{title}</h2>
          {description ? <p className="page-description">{description}</p> : null}
        </div>
        {actions ? <div className="page-actions">{actions}</div> : null}
      </div>
    </header>
  );
}
