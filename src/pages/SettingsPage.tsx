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

const THEMES: { id: ThemeMode; label: string; icon: string; description: string }[] = [
  { id: 'system', label: '跟随系统', icon: 'brightness_auto', description: '随设备自动切换' },
  { id: 'light', label: '浅色', icon: 'light_mode', description: '明亮清爽' },
  { id: 'dark', label: '深色', icon: 'dark_mode', description: '夜间护眼' },
];

export function SettingsPage() {
  const app = useApp();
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
      app.notify('个人资料已保存', 'success');
    } finally {
      setSavingProfile(false);
    }
  };

  const saveAi = async () => {
    if (aiEnabled) {
      const backend = isBackendAiEndpoint(endpoint);
      if (!endpoint.trim()) {
        app.notify('请填写 API 接口地址', 'error');
        return;
      }
      if (!backend && !apiKey.trim()) {
        app.notify('请填写 API Key', 'error');
        return;
      }
      if (!model.trim()) {
        app.notify('请填写模型名称', 'error');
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
      app.notify('Zomi 的 AI 设置已保存', 'success');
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
          ? '请先填写接口地址和模型名称。'
          : '请先填写接口地址、API Key 和模型名称。',
      });
      return;
    }
    if (backend && app.account.backendAvailable === false) {
      setTestResult({
        ok: false,
        message: '当前部署没有连接 MiLearn 后端，默认 AI 不可用。请部署后端，或改用自定义接口。',
      });
      return;
    }
    if (backend && !app.account.user) {
      setTestResult({
        ok: false,
        message: '默认 AI 通过后端转发，需要先登录账号。请在上方“账户与云同步”中登录。',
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
      setTestResult({ ok: true, message: `连接成功：${reply}` });
    } catch (error) {
      setTestResult({
        ok: false,
        message: error instanceof Error ? error.message : '连接失败，请检查配置',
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
      app.notify('请先完成 AI 接口配置后再启用', 'error');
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
        eyebrow="设置"
        title="按你的方式学习"
        description="外观、个人资料、账户云同步、Zomi 的后端 AI 与本地数据都由你掌控。"
      />

      <div className="settings-grid">
        <section className="settings-card card mode-settings-card">
          <div className="settings-card-head">
            <span className="settings-icon tone-tertiary">
              <Icon name="swap_horiz" size={21} />
            </span>
            <div>
              <h3>学习模式</h3>
              <p>两种模式共用本地数据备份，但界面和 Zomi 的关注点会切换。</p>
            </div>
          </div>
          <div className="settings-mode-grid" role="radiogroup" aria-label="学习模式">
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
                <strong>考试分析</strong>
                <small>记录考试与成绩，查看总分、排名、趋势和学科强弱。</small>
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
                <strong>辅助学习</strong>
                <small>整理每科知识点、拍照总结、AI 抽问、错题簿与拍照解题。</small>
              </span>
              {settings.learningMode === 'study' ? (
                <Icon name="check_circle" size={21} filled className="theme-check" />
              ) : null}
            </button>
          </div>
          <p className="settings-note">切换模式不会删除数据，也不会影响已保存的考试、知识点或错题。</p>
        </section>

        <AccountCard />

        <section className="settings-card card">
          <div className="settings-card-head">
            <span className="settings-icon tone-primary">
              <Icon name="person" size={21} />
            </span>
            <div>
              <h3>个人资料</h3>
              <p>让 Zomi 用更合适的方式称呼你。</p>
            </div>
          </div>
          <div className="settings-fields">
            <Field label="姓名或昵称" value={studentName} onChange={setStudentName} placeholder="如：小林" />
            <div className="settings-inline-fields">
              <Field
                label="年级"
                value={gradeName}
                onChange={setGradeName}
                placeholder="如：初二 / 高二"
                supportingText="用于新考试默认模式"
              />
              <Field label="班级" value={className} onChange={setClassName} placeholder="如：3 班" />
            </div>
            <Field label="学校" value={schoolName} onChange={setSchoolName} placeholder="选填" />
          </div>
          <div className="settings-card-actions">
            <PrimaryButton icon="save" onClick={() => void saveProfile()} disabled={savingProfile}>
              {savingProfile ? '保存中…' : '保存资料'}
            </PrimaryButton>
          </div>
        </section>

        <section className="settings-card card">
          <div className="settings-card-head">
            <span className="settings-icon tone-tertiary">
              <Icon name="palette" size={21} />
            </span>
            <div>
              <h3>明暗模式</h3>
              <p>选择明亮或深色外观；视觉风格在「主题」页切换。</p>
            </div>
          </div>
          <div className="theme-grid" role="radiogroup" aria-label="外观模式">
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
                  <strong>{theme.label}</strong>
                  <small>{theme.description}</small>
                </span>
                {settings.themeMode === theme.id ? (
                  <Icon name="check_circle" size={20} filled className="theme-check" />
                ) : null}
              </button>
            ))}
          </div>
          <div className="theme-preview-note">
            <Icon name="contrast" size={17} />
            当前界面会跟随系统设置自动切换浅色与深色。
          </div>
          <button
            type="button"
            className="text-link settings-theme-link"
            onClick={() => app.navigate('themes')}
          >
            <Icon name="palette" size={16} />
            打开主题选择
            <Icon name="arrow_forward" size={15} />
          </button>
        </section>

        <section className="settings-card card ai-settings">
          <div className="settings-card-head">
            <span className="settings-icon tone-secondary">
              <Icon name="auto_awesome" size={21} filled />
            </span>
            <div>
              <h3>Zomi 在线 AI</h3>
              <p>默认 AI 通过 MiLearn 后端转发；登录后即可使用，也可以配置自己的 OpenAI 兼容接口。</p>
            </div>
            <div className="switch-row">
              <span>{aiEnabled ? '已启用' : '本地模式'}</span>
              <md-switch
                aria-label="启用在线 AI"
                selected={aiEnabled || undefined}
                onClick={toggleAiEnabled}
              />
            </div>
          </div>

          <div className="ai-settings-toggle-row">
            <span className="ai-danger-note" role="note">
              <Icon name="warning" size={16} filled />
              看不懂，不要碰！
            </span>
            <button
              type="button"
              className="ai-config-trigger"
              aria-expanded={aiExpanded}
              aria-controls="ai-settings-panel"
              onClick={() => setAiExpanded((value) => !value)}
            >
              <Icon name="tune" size={16} />
              {aiExpanded ? '收起 AI 设置' : '配置 AI 接口'}
              <Icon name={aiExpanded ? 'expand_less' : 'expand_more'} size={18} />
            </button>
          </div>

          {aiExpanded ? (
            <div
              className="ai-settings-panel"
              id="ai-settings-panel"
              role="region"
              aria-label="AI 接口设置"
            >
              <div className="ai-presets">
                <span>快速配置</span>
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
                  label="API 接口地址"
                  value={endpoint}
                  onChange={setEndpoint}
                  placeholder="https://api.openai.com/v1/chat/completions"
                  supportingText="OpenAI 兼容的 Chat Completions 接口完整地址"
                />
                <div className="settings-inline-fields">
                  <Field
                    label="API Key"
                    value={apiKey}
                    onChange={setApiKey}
                    type={showKey ? 'text' : 'password'}
                    placeholder={isBackendAiEndpoint(endpoint) ? '默认 AI 无需填写' : 'sk-…'}
                    trailingIcon={showKey ? 'visibility_off' : 'visibility'}
                    onTrailingIconClick={() => setShowKey((v) => !v)}
                    supportingText={
                      isBackendAiEndpoint(endpoint)
                        ? '默认 AI 由后端鉴权，浏览器不需要 API Key'
                        : '仅保存在本机；自定义接口才需要填写'
                    }
                  />
                  <Field
                    label="模型名称"
                    value={model}
                    onChange={setModel}
                    placeholder="agnes-3.0-flash"
                    supportingText="默认 agnes-3.0-flash，也可填写其他模型"
                  />
                </div>
              </div>

              <div className="ai-security-note">
                <Icon name="security" size={18} />
                <p>
                  默认 AI 会先请求本机部署的 MiLearn 后端，再由后端携带服务端密钥转发给服务商；浏览器不保存默认 AI 的密钥。使用第三方或自定义接口时，请求会直接发送到你填写的地址，API Key 仅保存在当前浏览器。
                </p>
              </div>

              {testResult ? (
                <div className={`test-result ${testResult.ok ? 'is-ok' : 'is-error'}`.trim()} role="status">
                  <Icon name={testResult.ok ? 'check_circle' : 'error'} size={18} filled />
                  <span>{testResult.message}</span>
                </div>
              ) : null}

              <div className="settings-card-actions">
                <SecondaryButton icon="network_check" onClick={() => void runTest()} disabled={testing}>
                  {testing ? '测试中…' : '测试连接'}
                </SecondaryButton>
                <PrimaryButton icon="save" onClick={() => void saveAi()} disabled={savingAi}>
                  {savingAi ? '保存中…' : '保存 AI 设置'}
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
              <h3>数据与存储</h3>
              <p>数据始终保存在本机浏览器；登录后还会自动备份到你的 MiLearn 后端。</p>
            </div>
          </div>

          <div className="storage-block">
            <div className="storage-top">
              <span>
                已使用 {storage ? formatBytes(storage.usage) : '—'}
                {storage?.quota ? ` / 约 ${formatBytes(storage.quota)}` : ''}
              </span>
              <button type="button" className="text-link" onClick={() => void refreshStorage()}>
                刷新
              </button>
            </div>
            <div className="storage-track">
              <div className="storage-fill" style={{ width: `${Math.max(1, usagePercent)}%` }} />
            </div>
            <div className="storage-meta">
              <span>{app.exams.length} 场考试</span>
              <span>{app.knowledge.length} 条知识点</span>
              <span>{app.mistakes.length} 条错题</span>
              <span>{app.materials.length} 份资料</span>
              <span>{app.messages.length} 条对话</span>
              <span>{storage?.persisted ? '已持久化' : '普通存储'}</span>
            </div>
          </div>

          <div className="data-actions">
            <button type="button" className="data-action" onClick={() => app.exportData()}>
              <span className="data-action-icon">
                <Icon name="download" size={20} />
              </span>
              <span>
                <strong>导出备份</strong>
                <small>考试、知识点、错题、对话与设置为 JSON</small>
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
                <strong>导入备份</strong>
                <small>覆盖现有考试、知识点、错题与对话</small>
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
                    app.notify('当前浏览器不支持持久化存储申请', 'error');
                    return;
                  }
                  const granted = await navigator.storage.persist();
                  await refreshStorage();
                  app.notify(granted ? '已启用持久化存储' : '浏览器暂未授予持久化存储', granted ? 'success' : 'error');
                } catch {
                  app.notify('申请失败，请稍后再试', 'error');
                }
              }}
            >
              <span className="data-action-icon">
                <Icon name="shield_lock" size={20} />
              </span>
              <span>
                <strong>申请持久化存储</strong>
                <small>降低被浏览器自动清理的概率</small>
              </span>
              <Icon name="chevron_right" size={17} />
            </button>
          </div>

          <div className="danger-zone">
            <div>
              <strong>清除所有数据</strong>
              <p>考试、知识点、错题、资料文件、对话与设置都会永久删除，无法恢复。</p>
            </div>
            <GhostButton
              icon="delete_forever"
              className="danger-text"
              onClick={() =>
                app.requestConfirm({
                  title: '清除所有数据？',
                  message:
                    '这会删除本机保存的全部考试、知识点、错题、资料文件、Zomi 对话与设置，且无法恢复。建议先导出备份。',
                  confirmLabel: '全部清除',
                  danger: true,
                  onConfirm: () => app.resetAll(),
                })
              }
            >
              清除
            </GhostButton>
          </div>
          <p className="settings-note">导出备份不包含资料库中的文件本体。</p>
        </section>

        <section className="settings-card card about-card">
          <div className="settings-card-head">
            <span className="settings-icon tone-primary">
              <Icon name="auto_stories" size={21} filled />
            </span>
            <div>
              <h3>关于 MiLearn</h3>
              <p>考试分析和辅助学习，都在一个本地优先、可选云端同步的学习空间里。</p>
            </div>
          </div>
          <div className="about-rows">
            <div>
              <span>版本</span>
              <strong>1.0.2</strong>
            </div>
            <div>
              <span>设计</span>
              <strong>Material 3 Expressive</strong>
            </div>
            <div>
              <span>数据</span>
              <strong>IndexedDB · 可选云端同步</strong>
            </div>
            <div>
              <span>Zomi</span>
              <strong>本地分析 + 后端代理 AI</strong>
            </div>
          </div>
          <p className="about-copy">
            MiLearn 可以记录考试、分析成绩，也可以在辅助学习模式里整理知识点、抽问和复盘错题。数据默认保存在本机 IndexedDB；登录后会自动备份到你的后端，并支持从云端恢复。默认在线 AI 请求会先经过 MiLearn 后端，再由后端转发给服务商。
          </p>
          <div className="about-actions">
            <SecondaryButton icon="auto_awesome" onClick={() => app.openZomi()}>
              问问 Zomi
            </SecondaryButton>
            <GhostButton icon="cleaning_services" onClick={() => void refreshStorage()}>
              刷新存储信息
            </GhostButton>
          </div>
        </section>
      </div>

      <div className="settings-footnote">
        <Icon name="favorite" size={14} filled />
        学习是长期的事。记录、复盘，然后继续前进。
      </div>
    </div>
  );
}
