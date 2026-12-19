import { useEffect, useState, type FormEvent } from 'react';
import { useApp } from '../store/AppStore';
import { Field } from './Field';
import { Icon, PrimaryButton, SecondaryButton } from './Icon';

type GateMode = 'login' | 'register' | 'reset';

/**
 * Full-screen account gate. The learning UI is never mounted until a confirmed
 * backend session exists, so "继续离线使用" is intentionally not offered here.
 */
export function AccountGate() {
  const app = useApp();
  const account = app.account;
  const [mode, setMode] = useState<GateMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [code, setCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [codeSending, setCodeSending] = useState(false);

  const waiting = account.checking || account.busy || account.cloudState === 'checking';
  const backendUnavailable = !waiting && account.backendAvailable === false;
  const needsCode = mode === 'register' || mode === 'reset';

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const switchMode = (next: GateMode) => {
    setMode(next);
    setError('');
    setNotice('');
    setCode('');
    setCooldown(0);
  };

  const sendCode = async () => {
    if (codeSending || cooldown > 0 || account.busy) return;
    setError('');
    setNotice('');
    if (!email.trim()) {
      setError('请先输入邮箱地址');
      return;
    }
    setCodeSending(true);
    try {
      const result = await account.requestEmailCode(
        email,
        mode === 'reset' ? 'reset' : 'register',
      );
      setCooldown(Math.max(10, Math.min(600, result.cooldown || 60)));
      setNotice(
        mode === 'reset'
          ? '如果该邮箱已注册，验证码已发送，请查看邮箱（包括垃圾邮件）。'
          : '验证码已发送，请查看邮箱（包括垃圾邮件）。',
      );
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : '验证码发送失败，请稍后再试');
    } finally {
      setCodeSending(false);
    }
  };

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    setError('');
    setNotice('');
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
    if (needsCode && !/^\d{6}$/.test(code.trim())) {
      setError('请输入 6 位邮箱验证码');
      return;
    }
    try {
      if (mode === 'login') {
        await account.login(email, password);
      } else if (mode === 'register') {
        await account.register(email, password, displayName, code);
      } else {
        await account.resetPassword(email, code, password);
      }
      setPassword('');
      setCode('');
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : '操作失败，请稍后再试');
    }
  };

  const modeTitle =
    mode === 'login' ? '登录' : mode === 'register' ? '注册并登录' : '重置密码并登录';
  const modeHint =
    mode === 'login'
      ? '登录状态通过 HttpOnly Cookie 维持。'
      : mode === 'register'
        ? '验证码会发送到邮箱；注册后自动登录，密码使用 scrypt 哈希保存在后端。'
        : '验证成功后会设置新密码，并让其他设备上的旧登录状态失效。';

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
              {mode === 'reset' ? (
                <button
                  type="button"
                  className="account-gate-back"
                  onClick={() => switchMode('login')}
                >
                  <Icon name="arrow_back" size={16} />
                  返回登录
                </button>
              ) : (
                <div
                  className="segmented-control account-tabs"
                  role="tablist"
                  aria-label="登录或注册"
                >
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
              )}

              {mode === 'reset' ? (
                <div className="account-gate-reset-heading">
                  <strong>找回密码</strong>
                  <p>验证码会发送到注册邮箱，验证成功后可直接设置新密码并登录。</p>
                </div>
              ) : null}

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
                    supportingText="昵称不能重复，会显示在账户信息中"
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
                  {needsCode ? (
                    <div className="account-code-row">
                      <Field
                        label="邮箱验证码"
                        value={code}
                        onChange={setCode}
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        placeholder="6 位数字"
                        className="account-code-field"
                        onEnter={() => {
                          if (!account.busy) void submit();
                        }}
                      />
                      <SecondaryButton
                        className="account-code-button"
                        icon={codeSending ? 'progress_activity' : 'mark_email_read'}
                        onClick={() => void sendCode()}
                        disabled={codeSending || cooldown > 0 || account.busy}
                      >
                        {codeSending
                          ? '发送中…'
                          : cooldown > 0
                            ? `${cooldown}s`
                            : '获取验证码'}
                      </SecondaryButton>
                    </div>
                  ) : null}
                  <Field
                    label={mode === 'reset' ? '新密码' : '密码'}
                    value={password}
                    onChange={setPassword}
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    placeholder={
                      mode === 'login' ? '输入密码' : mode === 'register' ? '至少 8 位' : '输入新密码'
                    }
                    trailingIcon={showPassword ? 'visibility_off' : 'visibility'}
                    onTrailingIconClick={() => setShowPassword((value) => !value)}
                    onEnter={() => {
                      if (!account.busy) void submit();
                    }}
                  />
                  {mode === 'login' ? (
                    <button
                      type="button"
                      className="account-gate-link"
                      onClick={() => switchMode('reset')}
                    >
                      忘记密码？
                    </button>
                  ) : null}
                </div>

                {notice ? (
                  <div className="account-gate-notice" role="status">
                    <Icon name="mark_email_read" size={17} />
                    {notice}
                  </div>
                ) : null}

                {error ? (
                  <div className="account-error" role="alert">
                    <Icon name="error" size={17} filled />
                    {error}
                  </div>
                ) : null}

                <div className="account-form-actions">
                  <span className="account-form-hint">{modeHint}</span>
                  <PrimaryButton
                    icon={mode === 'login' ? 'login' : mode === 'register' ? 'person_add' : 'key'}
                    type="submit"
                    disabled={account.busy}
                  >
                    {account.busy ? '请稍候…' : mode === 'login' ? '登录' : modeTitle}
                  </PrimaryButton>
                </div>
              </form>

              <p className="account-gate-note">
                注册需要邮箱验证码；昵称不能与其他账号重复。忘记密码时可通过注册邮箱重置。
                换用其他账号登录时，会清除上一个账号在这台设备上的本机缓存；云端数据不会被删除。
                如果服务器关闭了注册，请使用已有账号，或让管理员设置{' '}
                <code>ALLOW_REGISTRATION=1</code>。
              </p>
            </>
          )}
        </section>

        <p className="account-gate-footer">
          <Icon name="lock" size={13} />
          需要运行 MiLearn 后端（PHP + Python）；GitHub Pages 纯静态部署无法登录。
        </p>
      </div>
    </main>
  );
}
