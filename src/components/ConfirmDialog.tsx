import { useEffect, useState } from 'react';
import { useApp } from '../store/AppStore';
import { Icon } from './Icon';
import { Modal } from './Menu';
import { PrimaryButton, SecondaryButton } from './Icon';

export function ConfirmDialog() {
  const app = useApp();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setBusy(false);
  }, [app.confirm]);

  const close = () => {
    if (busy) return;
    app.closeConfirm();
  };

  return (
    <Modal
      open={Boolean(app.confirm?.open)}
      onClose={close}
      className="confirm-modal"
      labelId="confirm-title"
      closeOnScrim={!busy}
    >
      {app.confirm ? (
        <>
          <div className={`confirm-icon ${app.confirm.danger ? 'is-danger' : ''}`.trim()}>
            <Icon
              name={app.confirm.danger ? 'warning' : 'help'}
              size={26}
              filled
            />
          </div>
          <h2 id="confirm-title">{app.confirm.title}</h2>
          <p className="confirm-message">{app.confirm.message}</p>
          <div className="confirm-actions">
            <SecondaryButton onClick={close} disabled={busy}>
              取消
            </SecondaryButton>
            <PrimaryButton
              className={app.confirm.danger ? 'is-danger' : ''}
              disabled={busy}
              onClick={async () => {
                try {
                  setBusy(true);
                  await app.confirm?.onConfirm();
                  app.closeConfirm();
                } catch (error) {
                  console.error(error);
                  app.notify(
                    error instanceof Error ? error.message : '操作失败，请稍后重试',
                    'error',
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? '处理中…' : app.confirm.confirmLabel ?? '确认'}
            </PrimaryButton>
          </div>
        </>
      ) : null}
    </Modal>
  );
}
