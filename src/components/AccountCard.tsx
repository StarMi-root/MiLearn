import { useApp } from '../store/AppStore';
import { GhostButton, Icon, PrimaryButton, SecondaryButton } from './Icon';
import { useTranslation } from '../hooks/useTranslation';

function formatCloudTime(value: string | null, lang: 'zh' | 'en' = 'zh'): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(lang === 'en' ? 'en-US' : 'zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AccountCard() {
  const app = useApp();
  const { t, lang } = useTranslation();
  const account = app.account;

  if (!account.user) return null;

  const confirmRestore = () => {
    app.requestConfirm({
      title: t('confirmRestoreTitle'),
      message:
        t('confirmRestoreDesc'),
      confirmLabel: t('restoreCloudConfirm'),
      danger: true,
      onConfirm: () => account.restoreFromCloud(),
    });
  };

  const confirmUpload = () => {
    app.requestConfirm({
      title: t('confirmUploadTitle'),
      message:
        t('confirmUploadDesc'),
      confirmLabel: t('uploadCloudConfirm'),
      danger: true,
      onConfirm: () => account.uploadLocalToCloud(),
    });
  };

  return (
    <section className="settings-card card account-card">
      <div className="settings-card-head">
        <span className="settings-icon tone-primary">
          <Icon name="account_circle" size={22} filled />
        </span>
        <div>
          <h3>{t('accountSyncTitle')}</h3>
          <p>{t('accountSyncDesc')}</p>
        </div>
        <span className="account-session-badge">
          <span className="status-led is-online" />
          {t('loggedIn')}
        </span>
      </div>

      <div className="account-profile">
        <span className="account-avatar">
          {account.user.displayName.slice(0, 1).toUpperCase() || 'M'}
        </span>
        <div>
          <strong>{account.user.displayName}</strong>
          <small>{account.user.email}</small>
        </div>
        <span className={`account-cloud-state is-${account.cloudState}`}>
          {account.syncing ? (
            <>
              <Icon name="sync" size={15} />
              {t('accountSyncing')}
            </>
          ) : account.cloudState === 'ready' ? (
            <>
              <Icon name="cloud_done" size={15} />
              {t('cloudConnected')}
            </>
          ) : account.cloudState === 'conflict' ? (
            <>
              <Icon name="sync_problem" size={15} />
              {t('cloudChoose')}
            </>
          ) : account.cloudState === 'error' ? (
            <>
              <Icon name="cloud_off" size={15} />
              {t('cloudError')}
            </>
          ) : (
            <>
              <Icon name="cloud" size={15} />
              {t('cloudChecking')}
            </>
          )}
        </span>
      </div>

      {account.cloudState === 'conflict' ? (
        <div className="account-conflict" role="alert">
          <div>
            <strong>{t('cloudConflictTitle')}</strong>
            <p>
              {t('cloudConflictDesc')}
              {account.cloudUpdatedAt
                ? ` ${t('cloudUpdatedAt')} ${formatCloudTime(account.cloudUpdatedAt, lang)}。`
                : ''}
            </p>
          </div>
          <div className="account-conflict-actions">
            <SecondaryButton icon="cloud_download" onClick={confirmRestore}>
              {t('useCloudData')}
            </SecondaryButton>
            <PrimaryButton icon="cloud_upload" onClick={confirmUpload}>
              {t('useLocalData')}
            </PrimaryButton>
          </div>
        </div>
      ) : account.cloudState === 'error' ? (
        <div className="account-error" role="alert">
          <Icon name="error" size={17} filled />
          {account.cloudError || t('cloudSyncFailed')}
          <button type="button" className="text-link" onClick={() => void account.retrySync()}>
            {t('accountRetry')}
          </button>
        </div>
      ) : account.cloudState === 'checking' ? (
        <div className="account-checking" role="status">
          <Icon name="progress_activity" size={19} />
          {t('readingCloud')}
        </div>
      ) : (
        <div className="account-cloud-summary">
          <Icon name={account.syncing ? 'cloud_sync' : 'cloud_done'} size={21} />
          <div>
            <strong>{account.syncing ? t('syncingToCloud') : t('localBackedUp')}</strong>
            <p>
              {account.cloudUpdatedAt
                ? `${t('recentCloudUpdate')}：${formatCloudTime(account.cloudUpdatedAt, lang)} · ${t('revision')} ${account.cloudRevision}`
                : t('firstSyncHint')}
            </p>
          </div>
        </div>
      )}

      <div className="settings-card-actions account-actions">
        <GhostButton
          icon="logout"
          onClick={() => void account.logout()}
          disabled={account.busy || account.syncing}
        >
          {t('accountLogout')}
        </GhostButton>
        <span className="account-action-spacer" />
        <SecondaryButton icon="cloud_download" onClick={confirmRestore} disabled={account.syncing}>
          {t('restoreFromCloud')}
        </SecondaryButton>
        <PrimaryButton icon="cloud_upload" onClick={() => void account.backupNow()} disabled={account.syncing}>
          {account.syncing ? `${t('accountSyncing')}…` : t('backupNow')}
        </PrimaryButton>
      </div>
      <p className="settings-note">
        {t('accountNote')}
      </p>
    </section>
  );
}
