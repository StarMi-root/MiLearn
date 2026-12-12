import { useState, type FormEvent } from 'react';
import { useApp } from '../store/AppStore';
import { Field } from './Field';
import { Icon, PrimaryButton, SecondaryButton } from './Icon';

/**
 * Full-screen account gate. The learning UI is never mounted until a confirmed
 * backend session exists, so "继续离线使用" is intentionally not offered here.
 */
export function AccountGate() {
  const app = useApp();
  const account = app.account;
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');

  const waiting = account.checking || account.busy || account.cloudState === 'checking';
  const backendUnavailable = !waiting && account.backendAvailable === false;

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
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : '操作失败，请稍后再试');
    }
  };

  return (
    <main className="account-gate">
      <div className="account-gate-art" aria-hidden="true">
        <span className="account-gate-orb account-gate-orb-a" />
        <span className="account-gate-orb account-gate-orb-b" />
      </div>

      <div className="account-gate-shell">
        <section className="account-gate-card" aria-labelledby="account-gate-title">
          <div className="account-gate-brand">
            <span className="account-gate-logo">
              <Icon name="auto_stories" size={26} filled />
            </span>
            <div>
              <strong>MiLearn</strong>
              <small>登录后开始学习</small>
            </div>
            <span className="account-gate-lock" title="需要登录">
              <Icon name="lock" size={16} />
            </span>
          </div>

          <div className="account-gate-heading">
            <span className="account-gate-eyebrow">
              <Icon name="shield_person" size={15} />
              账户验证
            </span>
            <h1 id="account-gate-title">必须登录后才能使用</h1>
            <p>
              考试、知识点、错题、资料与设置会保存到你的 MiLearn 后端，默认 AI 也会通过后端转发。
              登录前不会打开学习界面。
            </p>
          </div>

          {waiting ? (
            <div className="account-gate-loading" role="status" aria-live="polite">
              <span className="account-gate-spinner">
                <Icon name="progress_activity" size={24} />
              </span>
              <div>
                <strong>
                  {account.user
                    ? account.cloudState === 'checking'
                      ? '正在恢复云端数据…'
                      : '正在进入 MiLearn…'
                    : account.busy
                      ? '正在验证账号…'
                      : '正在检查登录状态…'}
                </strong>
                <p>
                  {account.user
                    ? '正在核对本机缓存和云端备份，完成后会自动进入。'
                    : '需要连接到 MiLearn 后端才能继续。'}
                </p>
              </div>
            </div>
          ) : backendUnavailable ? (
            <div className="account-gate-error" role="alert">
              <span className="account-gate-error-icon">
                <Icon name="cloud_off" size={24} />
              </span>
              <div>
                <strong>无法连接 MiLearn 后端</strong>
                <p>
                  {account.cloudError ||
                    '登录是使用 MiLearn 的前提，因此当前不能进入主界面。请检查后端服务后重试。'}
                </p>
              </div>
              <SecondaryButton
                icon="refresh"
                onClick={() => void account.retryBackend()}
                disabled={account.checking}
              >
                重新检测
              </SecondaryButton>
            </div>
          ) : (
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

              {!error && account.cloudError ? (
                <div className="account-error" role="alert">
                  <Icon name="error" size={17} filled />
                  {account.cloudError}
                </div>
              ) : null}

              <form className="account-form account-gate-form" onSubmit={(event) => void submit(event)}>
                {mode === 'register' ? (
                  <Field
                    label="昵称"
                    value={displayName}
                    onChange={setDisplayName}
                    placeholder="如：小林"
                    autoComplete="nickname"
                    supportingText="会显示在账户信息中"
                  />
                ) : null}
                <div className="account-gate-fields">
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
                      ? '注册后会自动登录；密码使用 scrypt 哈希保存在后端。'
                      : '登录状态通过 HttpOnly Cookie 维持。'}
                  </span>
                  <PrimaryButton
                    icon={mode === 'login' ? 'login' : 'person_add'}
                    type="submit"
                    disabled={account.busy}
                  >
                    {account.busy ? '请稍候…' : mode === 'login' ? '登录' : '注册并登录'}
                  </PrimaryButton>
                </div>
              </form>

              <p className="account-gate-note">
                换用其他账号登录时，会清除上一个账号在这台设备上的本机缓存；云端数据不会被删除。
                如果服务器关闭了注册，请使用已有账号，或让管理员设置{' '}
                <code>ALLOW_REGISTRATION=1</code>。
              </p>
            </>
          )}
        </section>

        <p className="account-gate-footer">
          <Icon name="lock" size={13} />
          需要运行 MiLearn Node 后端；GitHub Pages 纯静态部署无法登录。
        </p>
      </div>
    </main>
  );
}
