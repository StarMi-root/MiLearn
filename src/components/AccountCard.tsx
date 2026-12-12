import { useState, type FormEvent } from 'react';
import { Field } from './Field';
import { GhostButton, Icon, PrimaryButton, SecondaryButton } from './Icon';
import { useApp } from '../store/AppStore';

function formatCloudTime(value: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AccountCard() {
  const app = useApp();
  const account = app.account;
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');

  const switchMode = (next: 'login' | 'register') => {
    setMode(next);
    setError('');
  };

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    setError('');
    if (!email.trim()) {
      setError('请输入邮箱地址');
      return;
    }
    if (password.length < 8) {
      setError('密码至少需要 8 位');
      return;
    }
    if (mode === 'register' && !displayName.trim()) {
      setError('请输入昵称');
      return;
    }
    try {
      if (mode === 'login') {
        await account.login(email, password);
      } else {
        await account.register(email, password, displayName);
      }
      setPassword('');
      setError('');
      app.notify(mode === 'login' ? '登录成功' : '注册成功', 'success');
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : '操作失败，请稍后再试');
    }
  };

  const confirmRestore = () => {
    app.requestConfirm({
      title: '用云端数据覆盖本机？',
      message:
        '本机现有的考试、知识点、错题、对话、设置和资料文件会被云端备份替换。这个操作不能撤销，建议先导出本机备份。',
      confirmLabel: '恢复云端',
      danger: true,
      onConfirm: () => account.restoreFromCloud(),
    });
  };

  const confirmUpload = () => {
    app.requestConfirm({
      title: '用本机数据覆盖云端？',
      message:
        '云端现有的备份会被这台设备的考试、知识点、错题、对话、设置和资料文件覆盖。这个操作不能撤销。',
      confirmLabel: '覆盖云端',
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
          <h3>账户与云同步</h3>
          <p>登录后，数据会保存到 MiLearn 后端；默认 AI 也通过后端转发，浏览器无需保存服务端密钥。</p>
        </div>
        {account.user ? (
          <span className="account-session-badge">
            <span className="status-led is-online" />
            已登录
          </span>
        ) : null}
      </div>

      {account.checking ? (
        <div className="account-checking" role="status">
          <Icon name="progress_activity" size={19} />
          正在检查后端和登录状态…
        </div>
      ) : account.backendAvailable === false ? (
        <div className="account-offline" role="note">
          <Icon name="cloud_off" size={22} />
          <div>
            <strong>当前部署没有连接后端</strong>
            <p>
              现在很可能是纯静态部署（例如 GitHub Pages）。登录、云同步和默认 AI 需要使用
              <code>npm start</code> 启动的 MiLearn Node 后端，或把前端构建到同一后端域名下。
            </p>
          </div>
        </div>
      ) : !account.user ? (
        <>
          <div className="segmented-control account-tabs" role="tablist" aria-label="登录或注册">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className={mode === 'login' ? 'is-selected' : ''}
              onClick={() => switchMode('login')}
            >
              登录
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              className={mode === 'register' ? 'is-selected' : ''}
              onClick={() => switchMode('register')}
            >
              注册
            </button>
          </div>
          <form className="account-form" onSubmit={(event) => void submit(event)}>
            {mode === 'register' ? (
              <Field
                label="昵称"
                value={displayName}
                onChange={setDisplayName}
                placeholder="如：小林"
                supportingText="会显示在账户信息中"
              />
            ) : null}
            <div className="settings-inline-fields">
              <Field
                label="邮箱"
                value={email}
                onChange={setEmail}
                type="email"
                inputMode="email"
                autoComplete="email"
                placeholder="you@example.com"
              />
              <Field
                label="密码"
                value={password}
                onChange={setPassword}
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                placeholder={mode === 'register' ? '至少 8 位' : '输入密码'}
                trailingIcon={showPassword ? 'visibility_off' : 'visibility'}
                onTrailingIconClick={() => setShowPassword((value) => !value)}
                onEnter={() => {
                  if (mode === 'login' && !account.busy) void submit();
                }}
              />
            </div>
            {error ? (
              <div className="account-error" role="alert">
                <Icon name="error" size={17} filled />
                {error}
              </div>
            ) : null}
            <div className="account-form-actions">
              <span className="account-form-hint">
                {mode === 'register'
                  ? '注册后默认登录；密码使用 scrypt 哈希保存在后端。'
                  : '登录状态通过 HttpOnly Cookie 维持。'}
              </span>
              <PrimaryButton icon={mode === 'login' ? 'login' : 'person_add'} type="submit" disabled={account.busy}>
                {account.busy ? '请稍候…' : mode === 'login' ? '登录' : '注册并登录'}
              </PrimaryButton>
            </div>
          </form>
          <p className="settings-note">
            账号是可选的：不登录仍可离线使用本机数据，但默认在线 AI 不可用。登录后若本机和云端都有数据，会让你选择保留哪一边。
          </p>
        </>
      ) : (
        <>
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
                  同步中
                </>
              ) : account.cloudState === 'ready' ? (
                <>
                  <Icon name="cloud_done" size={15} />
                  云端已连接
                </>
              ) : account.cloudState === 'conflict' ? (
                <>
                  <Icon name="sync_problem" size={15} />
                  需要选择
                </>
              ) : account.cloudState === 'error' ? (
                <>
                  <Icon name="cloud_off" size={15} />
                  同步异常
                </>
              ) : (
                <>
                  <Icon name="cloud" size={15} />
                  检查中
                </>
              )}
            </span>
          </div>

          {account.cloudState === 'conflict' ? (
            <div className="account-conflict" role="alert">
              <div>
                <strong>云端和本机都有数据</strong>
                <p>
                  为防止误覆盖，自动同步已暂停。请选择一边作为最新版本：
                  {account.cloudUpdatedAt
                    ? ` 云端最后更新于 ${formatCloudTime(account.cloudUpdatedAt)}。`
                    : ''}
                </p>
              </div>
              <div className="account-conflict-actions">
                <SecondaryButton icon="cloud_download" onClick={confirmRestore}>
                  使用云端数据
                </SecondaryButton>
                <PrimaryButton icon="cloud_upload" onClick={confirmUpload}>
                  使用本机数据
                </PrimaryButton>
              </div>
            </div>
          ) : account.cloudState === 'error' ? (
            <div className="account-error" role="alert">
              <Icon name="error" size={17} filled />
              {account.cloudError || '云端同步失败'}
              <button type="button" className="text-link" onClick={() => void account.retrySync()}>
                重试
              </button>
            </div>
          ) : account.cloudState === 'checking' ? (
            <div className="account-checking" role="status">
              <Icon name="progress_activity" size={19} />
              正在读取云端备份…
            </div>
          ) : (
            <div className="account-cloud-summary">
              <Icon name={account.syncing ? 'cloud_sync' : 'cloud_done'} size={21} />
              <div>
                <strong>{account.syncing ? '正在把本机数据同步到云端…' : '本机数据已自动备份'}</strong>
                <p>
                  {account.cloudUpdatedAt
                    ? `最近云端更新：${formatCloudTime(account.cloudUpdatedAt)} · 版本 ${account.cloudRevision}`
                    : '第一次同步会在数据发生变化或点击“立即备份”后进行。'}
                </p>
              </div>
            </div>
          )}

          <div className="settings-card-actions account-actions">
            <GhostButton icon="logout" onClick={() => void account.logout()} disabled={account.busy || account.syncing}>
              退出登录
            </GhostButton>
            <span className="account-action-spacer" />
            <SecondaryButton icon="cloud_download" onClick={confirmRestore} disabled={account.syncing}>
              从云端恢复
            </SecondaryButton>
            <PrimaryButton icon="cloud_upload" onClick={() => void account.backupNow()} disabled={account.syncing}>
              {account.syncing ? '同步中…' : '立即备份'}
            </PrimaryButton>
          </div>
          <p className="settings-note">
            登录状态下，考试、知识点、错题、对话、设置和资料文件会自动保存在后端。资料文件单独上传，不写入 JSON 快照；所有后端文件都保存在服务器的 data 目录，请定期备份。
          </p>
        </>
      )}
    </section>
  );
}
