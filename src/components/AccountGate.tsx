import { useEffect, useState, type FormEvent } from 'react';
import { useApp } from '../store/AppStore';
import { Field } from './Field';
import { Icon, PrimaryButton, SecondaryButton } from './Icon';
import { useTranslation } from '../hooks/useTranslation';

type GateMode = 'login' | 'register' | 'reset';

/**
 * Full-screen account gate. The learning UI is never mounted until a confirmed
 * backend session exists, so "继续离线使用" is intentionally not offered here.
 */
export function AccountGate() {
  const app = useApp();
  const { t } = useTranslation();
  const account = app.account;
  const [mode, setMode] = useState<GateMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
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
    setEmail('');
    setPassword('');
    setPasswordConfirm('');
    setDisplayName('');
    setCode('');
    setShowPassword(false);
    setError('');
    setNotice('');
    setCooldown(0);
  };

  const sendCode = async () => {
    if (codeSending || cooldown > 0 || account.busy) return;
    setError('');
    setNotice('');
    if (!email.trim()) {
      setError(t('emailRequired'));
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
          ? t('codeSentReset')
          : t('codeSent'),
      );
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : t('codeSendFailed'));
    } finally {
      setCodeSending(false);
    }
  };

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    setError('');
    setNotice('');
    if (!email.trim()) {
      setError(t('emailRequired'));
      return;
    }
    if (password.length < 8) {
      setError(t('passwordTooShort'));
      return;
    }
    if (mode !== 'login' && passwordConfirm !== password) {
      setError(t('passwordMismatch'));
      return;
    }
    if (mode === 'register' && !displayName.trim()) {
      setError(t('nicknameRequired'));
      return;
    }
    if (needsCode && !/^\d{6}$/.test(code.trim())) {
      setError(t('codeRequired'));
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
      setPasswordConfirm('');
      setCode('');
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : t('gateOperationFailed'));
    }
  };

  const modeTitle =
    mode === 'login' ? t('login') : mode === 'register' ? t('registerAndLogin') : t('resetPasswordAndLogin');
  const modeHint =
    mode === 'login'
      ? t('sessionCookieHint')
      : mode === 'register'
        ? t('registerHint')
        : t('resetHint');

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
              <small>{t('loginToStart')}</small>
            </div>
            <span className="account-gate-lock" title={t('gateLoginRequired')}>
              <Icon name="lock" size={16} />
            </span>
          </div>

          <div className="account-gate-heading">
            <span className="account-gate-eyebrow">
              <Icon name="shield_person" size={15} />
              {t('accountVerification')}
            </span>
            <h1 id="account-gate-title">{t('loginRequiredTitle')}</h1>
            <p>{t('gateDesc')}</p>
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
                      ? t('restoringCloud')
                      : t('entering')
                    : account.busy
                      ? t('verifyingAccount')
                      : t('checkingSession')}
                </strong>
                <p>
                  {account.user
                    ? t('reconcilingCache')
                    : t('backendRequiredToContinue')}
                </p>
              </div>
            </div>
          ) : backendUnavailable ? (
            <div className="account-gate-error" role="alert">
              <span className="account-gate-error-icon">
                <Icon name="cloud_off" size={24} />
              </span>
              <div>
                <strong>{t('cannotConnectBackend')}</strong>
                <p>
                  {account.cloudError ||
                    t('backendCheckRetry')}
                </p>
              </div>
              <SecondaryButton
                icon="refresh"
                onClick={() => void account.retryBackend()}
                disabled={account.checking}
              >
                {t('recheck')}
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
                  {t('backToLogin')}
                </button>
              ) : (
                <div
                  className="segmented-control account-tabs"
                  role="tablist"
                  aria-label={t('loginOrRegister')}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'login'}
                    className={mode === 'login' ? 'is-selected' : ''}
                    onClick={() => switchMode('login')}
                  >
                    {t('login')}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'register'}
                    className={mode === 'register' ? 'is-selected' : ''}
                    onClick={() => switchMode('register')}
                  >
                    {t('register')}
                  </button>
                </div>
              )}

              {mode === 'reset' ? (
                <div className="account-gate-reset-heading">
                  <strong>{t('forgotPassword')}</strong>
                  <p>{t('resetDesc')}</p>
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
                    label={t('nickname')}
                    value={displayName}
                    onChange={setDisplayName}
                    placeholder={t('nicknamePlaceholder')}
                    autoComplete="nickname"
                    supportingText={t('nicknameSupport')}
                  />
                ) : null}
                <div className="account-gate-fields">
                  <Field
                    label={t('email')}
                    value={email}
                    onChange={setEmail}
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    placeholder={t('emailPlaceholder')}
                  />
                  {needsCode ? (
                    <div className="account-code-row">
                      <Field
                        label={t('verificationCode')}
                        value={code}
                        onChange={setCode}
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        placeholder={t('codePlaceholder')}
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
                          ? t('sending')
                          : cooldown > 0
                            ? `${cooldown}s`
                            : t('sendCode')}
                      </SecondaryButton>
                    </div>
                  ) : null}
                  <Field
                    label={mode === 'reset' ? t('newPassword') : t('password')}
                    value={password}
                    onChange={setPassword}
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    placeholder={
                      mode === 'login'
                        ? t('gatePasswordPlaceholder')
                        : mode === 'register'
                          ? t('passwordMinLength')
                          : t('newPasswordPlaceholder')
                    }
                    trailingIcon={showPassword ? 'visibility_off' : 'visibility'}
                    onTrailingIconClick={() => setShowPassword((value) => !value)}
                    onEnter={() => {
                      if (!account.busy) void submit();
                    }}
                  />
                  {mode !== 'login' ? (
                    <Field
                      label={t('passwordConfirm')}
                      value={passwordConfirm}
                      onChange={setPasswordConfirm}
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder={t('passwordConfirmPlaceholder')}
                      trailingIcon={showPassword ? 'visibility_off' : 'visibility'}
                      onTrailingIconClick={() => setShowPassword((value) => !value)}
                      onEnter={() => {
                        if (!account.busy) void submit();
                      }}
                    />
                  ) : null}
                  {mode === 'login' ? (
                    <button
                      type="button"
                      className="account-gate-link"
                      onClick={() => switchMode('reset')}
                    >
                      {t('forgotPasswordQuestion')}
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
                    {account.busy ? t('pleaseWait') : mode === 'login' ? t('login') : modeTitle}
                  </PrimaryButton>
                </div>
              </form>


            </>
          )}
        </section>


      </div>
    </main>
  );
}