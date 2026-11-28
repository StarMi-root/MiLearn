import { useApp } from '../store/AppStore';
import { Icon } from './Icon';

export function Toast() {
  const app = useApp();
  if (!app.toast) return null;
  return (
    <div className={`toast is-${app.toast.tone}`.trim()} role="status" aria-live="polite">
      <Icon
        name={
          app.toast.tone === 'error'
            ? 'error'
            : app.toast.tone === 'success'
              ? 'check_circle'
              : 'info'
        }
        size={19}
        filled
      />
      <span>{app.toast.message}</span>
      <button type="button" aria-label="关闭提示" onClick={app.dismissToast}>
        <Icon name="close" size={16} />
      </button>
    </div>
  );
}
