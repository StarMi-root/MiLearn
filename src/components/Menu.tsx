import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';

export interface MenuAction {
  label: string;
  icon: string;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
  divider?: boolean;
}

interface PopoverMenuProps {
  open: boolean;
  onClose: () => void;
  actions: MenuAction[];
  className?: string;
}

export function PopoverMenu({ open, onClose, actions, className = '' }: PopoverMenuProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    const onPointerDown = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        const target = event.target as HTMLElement;
        if (!target.closest('[data-menu-trigger]')) onClose();
      }
    };
    const timer = window.setTimeout(
      () => document.addEventListener('pointerdown', onPointerDown),
      0,
    );
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className={`popover-menu ${className}`.trim()} ref={ref} role="menu">
      {actions.map((action, index) => (
        <div key={action.label}>
          {action.divider ? <div className="menu-divider" role="separator" /> : null}
          <button
            type="button"
            role="menuitem"
            className={`menu-item ${action.danger ? 'is-danger' : ''}`.trim()}
            onClick={() => {
              if (action.disabled) return;
              onClose();
              action.onClick();
            }}
            disabled={action.disabled}
            style={{ animationDelay: `${index * 24}ms` }}
          >
            <Icon name={action.icon} size={20} />
            <span>{action.label}</span>
          </button>
        </div>
      ))}
    </div>
  );
}

interface MenuAnchorProps {
  open: boolean;
  onClose: () => void;
  actions: MenuAction[];
  align?: 'start' | 'end';
}

export function MenuAnchor({ open, onClose, actions, align = 'end' }: MenuAnchorProps) {
  return (
    <div className={`menu-anchor align-${align}`}>
      <PopoverMenu open={open} onClose={onClose} actions={actions} />
    </div>
  );
}

interface ModalProps {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  className?: string;
  labelId?: string;
  closeOnScrim?: boolean;
}

export function Modal({
  open,
  onClose,
  children,
  className = '',
  labelId,
  closeOnScrim = true,
}: ModalProps) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        const layers = document.querySelectorAll('.modal-layer');
        const top = layers[layers.length - 1];
        if (top && top === rootRef.current?.closest('.modal-layer')) {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }
        return;
      }
      if (event.key !== 'Tab') return;
      const root = rootRef.current;
      if (!root) return;
      const focusable = root.querySelectorAll<HTMLElement>(
        'button, [href], input, textarea, select, md-icon-button, md-filled-button, md-outlined-button, md-text-button, md-outlined-text-field, [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div className="modal-layer">
      <div
        className="modal-scrim"
        role="presentation"
        onClick={closeOnScrim ? onClose : undefined}
      />
      <div
        ref={rootRef}
        className={`app-modal ${className}`.trim()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelId}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}

interface SheetHeaderProps {
  title: string;
  subtitle?: string;
  icon?: string;
  onClose: () => void;
  labelId?: string;
  actions?: React.ReactNode;
}

export function SheetHeader({ title, subtitle, icon, onClose, labelId, actions }: SheetHeaderProps) {
  return (
    <header className="sheet-header">
      {icon ? (
        <div className="sheet-header-icon">
          <Icon name={icon} size={22} />
        </div>
      ) : null}
      <div className="sheet-header-text">
        <h2 id={labelId}>{title}</h2>
        {subtitle ? <p>{subtitle}</p> : null}
      </div>
      <div className="sheet-header-actions">
        {actions}
        <button type="button" className="icon-ghost" onClick={onClose} aria-label="关闭">
          <Icon name="close" size={22} />
        </button>
      </div>
    </header>
  );
}
