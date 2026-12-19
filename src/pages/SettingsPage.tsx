import { useEffect, useRef, useState } from 'react';
import { AI_PRESETS, isBackendAiEndpoint } from '../constants';
import { testAiConnection } from '../lib/ai';
import { estimateStorage } from '../lib/db';
import { formatBytes } from '../lib/format';
import { useApp } from '../store/AppStore';
import type { ThemeMode } from '../types';
import { AccountCard } from '../components/AccountCard';
import { Field } from '../components/Field';
import { Icon, PrimaryButton, SecondaryButton, GhostButton } from '../components/Icon';
import { PageHeader } from '../components/EmptyState';
import { useTranslation } from '../hooks/useTranslation';

const THEMES: { id: ThemeMode; label: string; description: string; icon: string }[] = [
  { id: 'system', label: 'themeSystem', description: 'themeSystemDesc', icon: 'brightness_auto' },
  { id: 'light', label: 'themeLight', description: 'themeLightDesc', icon: 'light_mode' },
  { id: 'dark', label: 'themeDark', description: 'themeDarkDesc', icon: 'dark_mode' },
];

const LANGUAGES: { id: 'zh' | 'en'; label: string; icon: string }[] = [
  { id: 'zh', label: 'chinese', icon: 'language' },
  { id: 'en', label: 'english', icon: 'translate' },
];

export function SettingsPage() {
  const app = useApp();
  const { lang, changeLanguage, t } = useTranslation();
  const settings = app.settings;
  const [studentName, setStudentName] = useState(settings.studentName);
  const [gradeName, setGradeName] = useState(settings.gradeName);
  const [className, setClassName] = useState(settings.className);
  const [schoolName, setSchoolName] = useState(settings.schoolName);
  const [aiEnabled, setAiEnabled] = useState(settings.aiEnabled);
  const [aiExpanded, setAiExpanded] = useState(false);
  const [endpoint, setEndpoint] = useState(settings.aiEndpoint);
  const [apiKey, setApiKey] = useState(settings.aiApiKey);
  const [model, setModel] = useState(settings.aiModel);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [storage, setStorage] = useState<{ usage: number; quota: number; persisted: boolean } | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingAi, setSavingAi] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setStudentName(settings.studentName);
    setGradeName(settings.gradeName);
    setClassName(settings.className);
    setSchoolName(settings.schoolName);
  }, [settings.studentName, settings.gradeName, settings.className, settings.schoolName]);

  useEffect(() => {
    setAiEnabled(settings.aiEnabled);
    setEndpoint(settings.aiEndpoint);
    setApiKey(settings.aiApiKey);
    setModel(settings.aiModel);
  }, [settings.aiEnabled, settings.aiEndpoint, settings.aiApiKey, settings.aiModel]);

  useEffect(() => {
    void refreshStorage();
  }, []);

  const refreshStorage = async () => {
    try {
      setStorage(await estimateStorage());
    } catch {
      setStorage({ usage: 0, quota: 0, persisted: false });
    }
  };

  const saveProfile = async () => {
    try {
      setSavingProfile(true);
      await app.updateSettings({
        studentName: studentName.trim(),
        gradeName: gradeName.trim(),
        className: className.trim(),
        schoolName: schoolName.trim(),
      });
      app.notify(t('profileSaved'), 'success');
    } finally {
      setSavingProfile(false);
    }
  };

  const saveAi = async () => {
    if (aiEnabled) {
      const backend = isBackendAiEndpoint(endpoint);
      if (!endpoint.trim()) {
        app.notify(t('aiEndpointRequired'), 'error');
        return;
      }
      if (!backend && !apiKey.trim()) {
        app.notify(t('aiKeyRequired'), 'error');
        return;
      }
      if (!model.trim()) {
        app.notify(t('aiModelRequired'), 'error');
        return;
      }
    }
    try {
      setSavingAi(true);
      await app.updateSettings({
        aiEnabled,
        aiEndpoint: endpoint.trim(),
        aiApiKey: apiKey.trim(),
        aiModel: model.trim(),
      });
      app.notify(t('aiSettingsSaved'), 'success');
    } finally {
      setSavingAi(false);
    }
  };

  const runTest = async () => {
    setTestResult(null);
    const backend = isBackendAiEndpoint(endpoint);
    if (!endpoint.trim() || !model.trim() || (!backend && !apiKey.trim())) {
      setTestResult({
        ok: false,
        message: backend
          ? t('aiTestNeedEndpoint')
          : t('aiTestNeedFull'),
      });
      return;
    }
    if (backend && app.account.backendAvailable === false) {
      setTestResult({
        ok: false,
        message: t('aiTestNoBackend'),
      });
      return;
    }
    if (backend && !app.account.user) {
      setTestResult({
        ok: false,
        message: t('aiTestNeedLogin'),
      });
      return;
    }
    setTesting(true);
    try {
      const reply = await testAiConnection({
        ...settings,
        aiEnabled: true,
        aiEndpoint: endpoint.trim(),
        aiApiKey: apiKey.trim(),
        aiModel: model.trim(),
      });
      setTestResult({ ok: true, message: `${t('aiTestSuccess')}: ${reply}` });
    } catch (error) {
      setTestResult({
        ok: false,
        message: error instanceof Error ? error.message : t('aiTestFailed'),
      });
    } finally {
      setTesting(false);
    }
  };

  const applyPreset = (presetId: string) => {
    const preset = AI_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    if (preset.id === 'custom') {
      setAiExpanded(true);
      return;
    }
    setEndpoint(preset.endpoint);
    setModel(preset.model);
    if (preset.id === 'default') {
      setApiKey('');
    } else if (isBackendAiEndpoint(endpoint)) {
      setApiKey('');
    }
    setTestResult(null);
  };

  const toggleAiEnabled = () => {
    const next = !aiEnabled;
    const backend = isBackendAiEndpoint(endpoint);
    if (next && (!endpoint.trim() || !model.trim() || (!backend && !apiKey.trim()))) {
      setAiExpanded(true);
      app.notify(t('aiConfigNeeded'), 'error');
      return;
    }
    setAiEnabled(next);
    void app.updateSettings({ aiEnabled: next });
  };

  const usagePercent =
    storage && storage.quota > 0 ? Math.min(100, (storage.usage / storage.quota) * 100) : 0;

  return (
    <div className="page settings-page">
      <PageHeader
        eyebrow={t('settings')}
        title={t('settingsTitle')}
        description={t('settingsDesc')}
      />

      <section className="settings-card card">
        <div className="settings-card-head">
          <span className="settings-icon tone-primary">
            <Icon name="language" size={21} />
          </span>
          <div>
            <h3>{t('interfaceLanguage')}</h3>
            <p>{t('languageDesc')}</p>
          </div>
        </div>
        <div className="theme-grid" role="radiogroup" aria-label={t('chooseLanguage')}>
          {LANGUAGES.map((option) => (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={lang === option.id}
              className={`theme-option ${lang === option.id ? 'is-selected' : ''}`.trim()}
              onClick={() => changeLanguage(option.id)}
            >
              <span className="theme-swatch">
                <Icon name={option.icon} size={22} />
              </span>
              <span>
                <strong>{t(option.label)}</strong>
                <small>{option.id === 'zh' ? t('chineseSimplified') : 'English'}</small>
              </span>
              {lang === option.id ? (
                <Icon name="check_circle" size={20} filled className="theme-check" />
              ) : null}
            </button>
          ))}
        </div>
        <p className="settings-note">{t('languageNote')}</p>
      </section>

      <div className="settings-grid">
        <section className="settings-card card mode-settings-card">
          <div className="settings-card-head">
            <span className="settings-icon tone-tertiary">
              <Icon name="swap_horiz" size={21} />
            </span>
            <div>
              <h3>{t('learningMode')}</h3>
              <p>{t('learningModeDesc')}</p>
            </div>
          </div>
          <div className="settings-mode-grid" role="radiogroup" aria-label={t('learningMode')}>
            <button
              type="button"
              role="radio"
              aria-checked={settings.learningMode === 'exam'}
              className={`settings-mode-option ${
                settings.learningMode === 'exam' ? 'is-selected' : ''
              }`.trim()}
              onClick={() => void app.switchMode('exam')}
            >
              <span className="settings-mode-icon tone-primary">
                <Icon name="monitoring" size={25} />
              </span>
              <span className="settings-mode-copy">
                <strong>{t('examAnalysis')}</strong>
                <small>{t('examModeDesc')}</small>
              </span>
              {settings.learningMode === 'exam' ? (
                <Icon name="check_circle" size={21} filled className="theme-check" />
              ) : null}
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={settings.learningMode === 'study'}
              className={`settings-mode-option ${
                settings.learningMode === 'study' ? 'is-selected' : ''
              }`.trim()}
              onClick={() => void app.switchMode('study')}
            >
              <span className="settings-mode-icon tone-tertiary">
                <Icon name="school" size={25} />
              </span>
              <span className="settings-mode-copy">
                <strong>{t('assistedStudy')}</strong>
                <small>{t('studyModeDesc')}</small>
              </span>
              {settings.learningMode === 'study' ? (
                <Icon name="check_circle" size={21} filled className="theme-check" />
              ) : null}
            </button>
          </div>
          <p className="settings-note">{t('modeSwitchNote')}</p>
        </section>

        <AccountCard />

        <section className="settings-card card">
          <div className="settings-card-head">
            <span className="settings-icon tone-primary">
              <Icon name="person" size={21} />
            </span>
            <div>
              <h3>{t('studentInfo')}</h3>
              <p>{t('studentInfoDesc')}</p>
            </div>
          </div>
          <div className="settings-fields">
            <Field
              label={t('studentName')}
              value={studentName}
              onChange={setStudentName}
              placeholder={t('placeholderName')}
            />
            <div className="settings-inline-fields">
              <Field
                label={t('gradeName')}
                value={gradeName}
                onChange={setGradeName}
                placeholder={t('placeholderGrade')}
                supportingText={t('gradeSupporting')}
              />
              <Field label={t('className')} value={className} onChange={setClassName} placeholder={t('placeholderClass')} />
            </div>
            <Field label={t('schoolName')} value={schoolName} onChange={setSchoolName} placeholder={t('optional')} />
          </div>
          <div className="settings-card-actions">
            <PrimaryButton icon="save" onClick={() => void saveProfile()} disabled={savingProfile}>
              {savingProfile ? t('saving') : t('saveProfile')}
            </PrimaryButton>
          </div>
        </section>

        <section className="settings-card card">
          <div className="settings-card-head">
            <span className="settings-icon tone-tertiary">
              <Icon name="palette" size={21} />
            </span>
            <div>
              <h3>{t('appearance')}</h3>
              <p>{t('appearanceDesc')}</p>
            </div>
          </div>
          <div className="theme-grid" role="radiogroup" aria-label={t('appearanceLabel')}>
            {THEMES.map((theme) => (
              <button
                key={theme.id}
                type="button"
                role="radio"
                aria-checked={settings.themeMode === theme.id}
                className={`theme-option ${settings.themeMode === theme.id ? 'is-selected' : ''}`.trim()}
                onClick={() => void app.updateSettings({ themeMode: theme.id })}
              >
                <span className="theme-swatch">
                  <Icon name={theme.icon} size={22} />
                </span>
                <span>
                  <strong>{t(theme.label)}</strong>
                  <small>{t(theme.description)}</small>
                </span>
                {settings.themeMode === theme.id ? (
                  <Icon name="check_circle" size={20} filled className="theme-check" />
                ) : null}
              </button>
            ))}
          </div>
          <div className="theme-preview-note">
            <Icon name="contrast" size={17} />
            {t('themeSystemNote')}
          </div>
          <button
            type="button"
            className="text-link settings-theme-link"
          >
            <Icon name="palette" size={16} />
            {t('openThemes')}
            <Icon name="arrow_forward" size={15} />
          </button>
        </section>

        <section className="settings-card card ai-settings">
          <div className="settings-card-head">
            <span className="settings-icon tone-secondary">
              <Icon name="auto_awesome" size={21} filled />
            </span>
            <div>
              <h3>{t('aiTitle')}</h3>
              <p>{t('aiDesc')}</p>
            </div>
            <div className="switch-row">
              <span>{aiEnabled ? t('aiEnabledLabel') : t('localMode')}</span>
              <md-switch
                aria-label={t('aiEnableToggle')}
                selected={aiEnabled || undefined}
                onClick={toggleAiEnabled}
              />
            </div>
          </div>

          <div className="ai-settings-toggle-row">
            <span className="ai-danger-note" role="note">
              <Icon name="warning" size={16} filled />
              {t('aiDangerNote')}
            </span>
            <button
              type="button"
              className="ai-config-trigger"
              aria-expanded={aiExpanded}
              aria-controls="ai-settings-panel"
              onClick={() => setAiExpanded((value) => !value)}
            >
              <Icon name="tune" size={16} />
              {aiExpanded ? t('collapseAi') : t('configureAi')}
              <Icon name={aiExpanded ? 'expand_less' : 'expand_more'} size={18} />
            </button>
          </div>

          {aiExpanded ? (
            <div
              className="ai-settings-panel"
              id="ai-settings-panel"
              role="region"
              aria-label={t('aiTitle')}
            >
              <div className="ai-presets">
                <span>{t('quickConfig')}</span>
                <div className="chip-row">
                  {AI_PRESETS.map((preset) => {
                    const isActive =
                      preset.id !== 'custom' &&
                      endpoint === preset.endpoint &&
                      model === preset.model;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        className={`chip ${isActive ? 'is-selected' : ''}`.trim()}
                        aria-pressed={isActive}
                        onClick={() => applyPreset(preset.id)}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="settings-fields ai-fields">
                <Field
                  label={t('apiEndpoint')}
                  value={endpoint}
                  onChange={setEndpoint}
                  placeholder={t('apiEndpointPlaceholder')}
                  supportingText={t('apiEndpointSupport')}
                />
                <div className="settings-inline-fields">
                  <Field
                    label={t('apiKey')}
                    value={apiKey}
                    onChange={setApiKey}
                    type={showKey ? 'text' : 'password'}
                    placeholder={t('apiKeyPlaceholder')}
                    trailingIcon={showKey ? 'visibility_off' : 'visibility'}
                    onTrailingIconClick={() => setShowKey((v) => !v)}
                    supportingText={
                      isBackendAiEndpoint(endpoint)
                        ? t('apiKeySupportBackend')
                        : t('apiKeySupport')
                    }
                  />
                  <Field
                    label={t('modelName')}
                    value={model}
                    onChange={setModel}
                    placeholder={t('modelPlaceholder')}
                    supportingText={t('modelSupport')}
                  />
                </div>
              </div>

              <div className="ai-security-note">
                <Icon name="security" size={18} />
                <p>{t('aiSecurityNote')}</p>
              </div>

              {testResult ? (
                <div className={`test-result ${testResult.ok ? 'is-ok' : 'is-error'}`.trim()} role="status">
                  <Icon name={testResult.ok ? 'check_circle' : 'error'} size={18} filled />
                  <span>{testResult.message}</span>
                </div>
              ) : null}

              <div className="settings-card-actions">
                <SecondaryButton icon="network_check" onClick={() => void runTest()} disabled={testing}>
                  {testing ? t('testing') : t('aiTest')}
                </SecondaryButton>
                <PrimaryButton icon="save" onClick={() => void saveAi()} disabled={savingAi}>
                  {savingAi ? t('saving') : t('saveAiSettings')}
                </PrimaryButton>
              </div>
            </div>
          ) : null}
        </section>

        <section className="settings-card card">
          <div className="settings-card-head">
            <span className="settings-icon tone-surface">
              <Icon name="database" size={21} />
            </span>
            <div>
              <h3>{t('dataStorage')}</h3>
              <p>{t('dataStorageDesc')}</p>
            </div>
          </div>

          <div className="storage-block">
            <div className="storage-top">
              <span>
                {t('storageUsed')}: {storage ? formatBytes(storage.usage) : '—'}
                {storage?.quota ? ` / ${t('storageQuota')}: ${formatBytes(storage.quota)}` : ''}
              </span>
              <button type="button" className="text-link" onClick={() => void refreshStorage()}>
                {t('refresh')}
              </button>
            </div>
            <div className="storage-track">
              <div className="storage-fill" style={{ width: `${Math.max(1, usagePercent)}%` }} />
            </div>
            <div className="storage-meta">
              <span>
                {app.exams.length} {t('exams')}
              </span>
              <span>
                {app.knowledge.length} {t('knowledgePoints')}
              </span>
              <span>
                {app.mistakes.length} {t('mistakeCount')}
              </span>
              <span>
                {app.materials.length} {t('materialsCount')}
              </span>
              <span>
                {app.messages.length} {t('messagesCount')}
              </span>
              <span>{storage?.persisted ? t('persisted') : t('localStore')}</span>
            </div>
          </div>

          <div className="data-actions">
            <button type="button" className="data-action" onClick={() => app.exportData()}>
              <span className="data-action-icon">
                <Icon name="download" size={20} />
              </span>
              <span>
                <strong>{t('exportBackup')}</strong>
                <small>{t('exportBackupDesc')}</small>
              </span>
              <Icon name="chevron_right" size={17} />
            </button>
            <button
              type="button"
              className="data-action"
              onClick={() => importRef.current?.click()}
            >
              <span className="data-action-icon">
                <Icon name="upload" size={20} />
              </span>
              <span>
                <strong>{t('importBackup')}</strong>
                <small>{t('importBackupDesc')}</small>
              </span>
              <Icon name="chevron_right" size={17} />
            </button>
            <input
              ref={importRef}
              type="file"
              accept="application/json,.json"
              className="visually-hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void app.importData(file);
                event.target.value = '';
              }}
            />
            <button
              type="button"
              className="data-action"
              onClick={async () => {
                try {
                  if (!navigator.storage?.persist) {
                    app.notify(t('persistUnsupported'), 'error');
                    return;
                  }
                  const granted = await navigator.storage.persist();
                  await refreshStorage();
                  app.notify(
                    granted ? t('persistGranted') : t('persistDenied'),
                    granted ? 'success' : 'error',
                  );
                } catch {
                  app.notify(t('persistFailed'), 'error');
                }
              }}
            >
              <span className="data-action-icon">
                <Icon name="shield_lock" size={20} />
              </span>
              <span>
                <strong>{t('persistStorage')}</strong>
                <small>{t('persistStorageDesc')}</small>
              </span>
              <Icon name="chevron_right" size={17} />
            </button>
          </div>

          <div className="danger-zone">
            <div>
              <strong>{t('resetAll')}</strong>
              <p>{t('resetAllDesc')}</p>
            </div>
            <GhostButton
              icon="delete_forever"
              className="danger-text"
              onClick={() =>
                app.requestConfirm({
                  title: t('resetAllConfirmTitle'),
                  message: t('resetAllConfirmMessage'),
                  confirmLabel: t('resetAllConfirm'),
                  danger: true,
                  onConfirm: () => app.resetAll(),
                })
              }
            >
              {t('delete')}
            </GhostButton>
          </div>
          <p className="settings-note">{t('exportExcludesFiles')}</p>
        </section>

        <section className="settings-card card about-card">
          <div className="settings-card-head">
            <span className="settings-icon tone-primary">
              <Icon name="auto_stories" size={21} filled />
            </span>
            <div>
              <h3>{t('aboutTitle')}</h3>
              <p>{t('aboutDesc')}</p>
            </div>
          </div>
          <div className="about-rows">
            <div>
              <span>{t('version')}</span>
              <strong>1.0.2</strong>
            </div>
            <div>
              <span>{t('design')}</span>
              <strong>Material 3 Expressive</strong>
            </div>
            <div>
              <span>{t('dataStorageShort')}</span>
              <strong>IndexedDB · Cloud Sync</strong>
            </div>
            <div>
              <span>{t('zomiShort')}</span>
              <strong>Local + Backend AI</strong>
            </div>
          </div>
          <p className="about-copy">{t('aboutCopy')}</p>
          <div className="about-actions">
            <SecondaryButton icon="auto_awesome" onClick={() => app.openZomi()}>
              {t('askZomi')}
            </SecondaryButton>
            <GhostButton icon="cleaning_services" onClick={() => void refreshStorage()}>
              {t('refreshStorage')}
            </GhostButton>
          </div>
        </section>
      </div>

      <div className="settings-footnote">
        <Icon name="favorite" size={14} filled />
        {t('settingsFootnote')}
      </div>
    </div>
  );
}