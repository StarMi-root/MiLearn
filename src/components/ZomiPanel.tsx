import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../store/AppStore';
import { localZomiReply, buildWelcomePromptSuggestions } from '../lib/zomi';
import { isOnlineAiReady, requestOnlineZomi } from '../lib/ai';
import { uid } from '../lib/format';
import { Icon, IconButton, PrimaryButton, SecondaryButton } from './Icon';
import { Field } from './Field';
import { Modal, SheetHeader } from './Menu';
import { MenuAnchor } from './Menu';
import { RichText } from './RichText';
import { isBackendAiEndpoint, materialCategoryMeta } from '../constants';
import { useTranslation } from '../hooks/useTranslation';

export function ZomiPanel() {
  const app = useApp();
  const { t } = useTranslation();
  const open = app.zomiOpen;
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const autoSentRef = useRef<string | null>(null);
  const attachments = useMemo(
    () => app.materials.filter((m) => app.zomiAttachmentIds.includes(m.id)),
    [app.materials, app.zomiAttachmentIds],
  );
  const scopedMessages = useMemo(
    () =>
      app.messages.filter(
        (message) => (message.mode ?? 'exam') === app.settings.learningMode,
      ),
    [app.messages, app.settings.learningMode],
  );
  const online = isOnlineAiReady(app.settings, Boolean(app.account.user));
  const usingBackend = app.settings.aiEnabled && isBackendAiEndpoint(app.settings.aiEndpoint);
  const backendUnavailable = usingBackend && app.account.backendAvailable === false;
  const backendNeedsLogin = usingBackend && !app.account.user && !backendUnavailable;
  const studyMode = app.settings.learningMode === 'study';

  const sendMessage = async (raw?: string) => {
    const text = (raw ?? draft).trim();
    if (!text || sending) return;
    const activeMode = app.settings.learningMode;
    const attachmentSnapshot = [...attachments];
    const userMessage = {
      id: uid('msg'),
      role: 'user' as const,
      content: text,
      createdAt: new Date().toISOString(),
      mode: activeMode,
      attachments: attachmentSnapshot.map((m) => ({
        materialId: m.id,
        name: m.name,
        mimeType: m.mimeType,
      })),
    };
    setDraft('');
    setSending(true);
    setAttachMenuOpen(false);
    await app.appendMessage(userMessage);
    app.setZomiAttachmentIds([]);
    const history = app.messages.filter(
      (message) => (message.mode ?? 'exam') === activeMode,
    );
    try {
      let content = '';
      let engine: 'local' | 'online' = 'local';
      let isError = false;
      if (online) {
        try {
          content = await requestOnlineZomi({
            settings: app.settings,
            exams: app.exams,
            materials: app.materials,
            knowledge: app.knowledge,
            mistakes: app.mistakes,
            attachments: attachmentSnapshot,
            question: text,
            history,
          });
          engine = 'online';
        } catch (error) {
          const local = localZomiReply(text, {
            exams: app.exams,
            materials: app.materials,
            knowledge: app.knowledge,
            mistakes: app.mistakes,
            settings: app.settings,
            attachments: attachmentSnapshot,
          });
          const message =
            error instanceof Error ? error.message : '未知错误，请检查接口配置';
          content = `> 在线 AI 暂时不可用：${message}\n\n${local}`;
          engine = 'local';
          isError = true;
        }
      } else {
        await new Promise((resolve) => window.setTimeout(resolve, 550));
        content = localZomiReply(text, {
          exams: app.exams,
          materials: app.materials,
          knowledge: app.knowledge,
          mistakes: app.mistakes,
          settings: app.settings,
          attachments: attachmentSnapshot,
        });
      }
      await app.appendMessage({
        id: uid('msg'),
        role: 'assistant',
        content,
        createdAt: new Date().toISOString(),
        engine,
        error: isError,
        mode: activeMode,
      });
    } finally {
      setSending(false);
    }
  };

  useEffect(() => {
    if (!open) {
      setPickerOpen(false);
      setAttachMenuOpen(false);
      autoSentRef.current = null;
      return;
    }
    const prefill = app.zomiPrefill.trim();
    if (prefill && autoSentRef.current !== prefill) {
      autoSentRef.current = prefill;
      void sendMessage(prefill);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, app.zomiPrefill]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      const el = scrollRef.current;
      if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [open, scopedMessages.length, sending]);

  if (!open) return null;

  const suggestions = buildWelcomePromptSuggestions(
    app.settings.learningMode,
    app.exams,
    app.knowledge,
  );
  const lastAssistant = [...scopedMessages].reverse().find((m) => m.role === 'assistant');

  return (
    <Modal
      open={open}
      onClose={app.closeZomi}
      className="zomi-modal"
      labelId="zomi-title"
    >
      <div className="zomi-shell">
        <SheetHeader
          title="Zomi"
          subtitle={
            online
              ? `${t('zomiOnline')} · ${app.settings.aiModel || t('zomiConfigured')}`
              : studyMode
                ? `${t('zomiLocalStudy')} · ${t('zomiLocalStudySub')}`
                : `${t('zomiLocalExam')} · ${t('zomiLocalExamSub')}`
          }
          icon="auto_awesome"
          labelId="zomi-title"
          onClose={app.closeZomi}
          actions={
            <>
              <button
                type="button"
                className="icon-ghost"
                title={t('zomiClearChat')}
                aria-label={t('zomiClearChat')}
                onClick={() =>
                  app.requestConfirm({
                    title: t('zomiClearConfirmTitle'),
                    message: t('zomiClearConfirm'),
                    confirmLabel: t('zomiClearChat'),
                    danger: true,
                    onConfirm: () => app.clearChat(),
                  })
                }
              >
                <Icon name="delete" size={21} />
              </button>
            </>
          }
        />
        <div className="zomi-mode-banner">
          <span className={`mode-badge ${online ? 'is-online' : ''}`.trim()}>
            <Icon
              name={online ? 'cloud_done' : backendNeedsLogin ? 'login' : 'lock'}
              size={14}
            />
            {online
              ? t('zomiOnlineEnabled')
              : backendUnavailable
                ? t('zomiBackendUnavailable')
                : backendNeedsLogin
                  ? t('zomiNeedsLogin')
                  : t('zomiLocalMode')}
          </span>
          <span className="mode-copy">
            {online
              ? studyMode
                ? t('zomiStudySendInfo')
                : t('zomiExamSendInfo')
              : backendUnavailable
                ? '当前部署没有连接 MiLearn 后端，在线 AI 不可用；仍可使用本地分析。'
                : backendNeedsLogin
                  ? '默认 AI 通过 MiLearn 后端转发，登录后可用；当前先使用本地分析。'
                  : studyMode
                    ? '本地模式可整理文字知识点、出题和复习；图片总结与解析题目需要在线 AI。'
                    : '配置在线 AI 后可识别试卷图片；本地模式可分析成绩与文本资料。'}
          </span>
          {!online ? (
            <button type="button" className="text-link" onClick={() => app.navigate('settings')}>
              {backendNeedsLogin ? t('zomiGoLogin') : backendUnavailable ? t('zomiGoSettings') : t('zomiGoConfig')}
            </button>
          ) : null}
        </div>

        <div className="zomi-messages" ref={scrollRef}>
          {!scopedMessages.length ? (
            <div className="zomi-welcome">
              <div className="zomi-orb-large" aria-hidden="true">
                <Icon name="auto_awesome" size={34} filled />
              </div>
              <h3>{t('zomiHello')}</h3>
              <p>
                {studyMode
                  ? t('zomiStudyWelcome')
                  : t('zomiExamWelcome')}
              </p>
              <div className="zomi-suggestions">
                {suggestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    className="suggestion-chip"
                    onClick={() => void sendMessage(suggestion)}
                  >
                    {suggestion}
                    <Icon name="arrow_outward" size={15} />
                  </button>
                ))}
              </div>
              {!app.materials.length ? (
                <button
                  type="button"
                  className="zomi-upload-hint"
                  onClick={() =>
                    studyMode
                      ? app.openStudyCapture('knowledge')
                      : app.openUpload('paper')
                  }
                >
                  <Icon name={studyMode ? 'document_scanner' : 'upload_file'} size={18} />
                  {studyMode ? t('zomiFirstKnowledgePhoto') : t('zomiFirstExamPhoto')}
                </button>
              ) : null}
            </div>
          ) : (
            scopedMessages.map((message) => (
              <div
                key={message.id}
                className={`zomi-message is-${message.role} ${message.error ? 'has-error' : ''}`.trim()}
              >
                {message.role === 'assistant' ? (
                  <div className="message-avatar">
                    <Icon name="auto_awesome" size={18} filled />
                  </div>
                ) : null}
                <div className="message-body">
                  {message.role === 'assistant' ? (
                    <div className="message-meta">
                      <strong>Zomi</strong>
                      <span>{message.engine === 'online' ? t('zomiOnlineAnalysis') : t('zomiLocalAnalysis')}</span>
                    </div>
                  ) : null}
                  <div className="message-bubble">
                    {message.role === 'assistant' ? (
                      <RichText content={message.content} />
                    ) : (
                      <p>{message.content}</p>
                    )}
                    {message.attachments?.length ? (
                      <div className="message-attachments">
                        {message.attachments.map((attachment) => (
                          <span key={attachment.materialId} className="message-attachment">
                            <Icon name="attach_file" size={14} />
                            {attachment.name}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            ))
          )}
          {sending ? (
            <div className="zomi-message is-assistant">
              <div className="message-avatar">
                <Icon name="auto_awesome" size={18} filled />
              </div>
              <div className="message-body">
                <div className="message-meta">
                  <strong>Zomi</strong>
                  <span>{online ? t('zomiThinking') : t('zomiAnalyzing')}</span>
                </div>
                <div className="typing-indicator" aria-label={t('zomiTypingAria')}>
                  <span />
                  <span />
                  <span />
                </div>
              </div>
            </div>
          ) : null}
        </div>

        <div className="zomi-composer">
          {attachments.length ? (
            <div className="composer-attachments">
              {attachments.map((material) => (
                <span key={material.id} className="composer-attachment">
                  <Icon name={materialCategoryMeta(material.category).icon} size={15} />
                  <span>{material.name}</span>
                  <button
                    type="button"
                    aria-label={`移除 ${material.name}`}
                    onClick={() =>
                      app.setZomiAttachmentIds(
                        app.zomiAttachmentIds.filter((id) => id !== material.id),
                      )
                    }
                  >
                    <Icon name="close" size={14} />
                  </button>
                </span>
              ))}
            </div>
          ) : null}
          <div className="composer-row">
            <div className="menu-anchor" data-menu-trigger>
              <IconButton
                icon="attach_file"
                label={t('zomiAddMaterial')}
                onClick={() => setAttachMenuOpen((v) => !v)}
              />
              <MenuAnchor
                open={attachMenuOpen}
                onClose={() => setAttachMenuOpen(false)}
                align="start"
                actions={[
                  ...(studyMode
                    ? [
                        {
                          label: t('zomiPhotoKnowledge'),
                          icon: 'document_scanner',
                          onClick: () => app.openStudyCapture('knowledge'),
                        },
                        {
                          label: t('zomiPhotoQuestion'),
                          icon: 'photo_camera',
                          onClick: () => app.openStudyCapture('question'),
                        },
                      ]
                    : []),
                  {
                    label: t('zomiChooseMaterial'),
                    icon: 'folder_open',
                    onClick: () => setPickerOpen(true),
                  },
                  {
                    label: studyMode ? t('zomiUploadStudy') : t('zomiUploadPaper'),
                    icon: studyMode ? 'upload_file' : 'description',
                    onClick: () => app.openUpload(studyMode ? 'study' : 'paper', true),
                  },
                  ...(studyMode
                    ? []
                    : [
                        {
                          label: t('zomiUploadStandard'),
                          icon: 'fact_check',
                          onClick: () => app.openUpload('standard', true),
                        },
                        {
                          label: t('zomiUploadGrading'),
                          icon: 'grading',
                          onClick: () => app.openUpload('grading', true),
                        },
                      ]),
                  {
                    label: t('zomiUploadStudyMaterial'),
                    icon: 'menu_book',
                    onClick: () => app.openUpload('study', true),
                  },
                ]}
              />
            </div>
            <Field
              className="zomi-chat-field"
              label="问 Zomi 任何学习问题"
              value={draft}
              onChange={setDraft}
              onEnter={() => void sendMessage()}
              supportingText={lastAssistant ? t('zomiEnterHint') : t('zomiSavedHint')}
            />
            <PrimaryButton
              icon="send"
              onClick={() => void sendMessage()}
              disabled={!draft.trim() || sending}
              className="zomi-send"
            >
              {t('zomiSend')}
            </PrimaryButton>
          </div>
          <p className="composer-privacy">
            <Icon name="lock" size={12} />
            {t('zomiPrivacy')}
          </p>
        </div>
      </div>

      <Modal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        className="material-picker"
        labelId="picker-title"
      >
        <SheetHeader
          title={t('zomiAddToChat')}
          subtitle={t('zomiChooseFiles')}
          icon="attach_file"
          labelId="picker-title"
          onClose={() => setPickerOpen(false)}
        />
        <div className="picker-list">
          {app.materials.length ? (
            app.materials.map((material) => {
              const selected = app.zomiAttachmentIds.includes(material.id);
              return (
                <button
                  key={material.id}
                  type="button"
                  className={`picker-item ${selected ? 'is-selected' : ''}`.trim()}
                  onClick={() =>
                    app.setZomiAttachmentIds(
                      selected
                        ? app.zomiAttachmentIds.filter((id) => id !== material.id)
                        : [...app.zomiAttachmentIds, material.id],
                    )
                  }
                >
                  <span className="picker-icon">
                    <Icon name={materialCategoryMeta(material.category).icon} size={20} />
                  </span>
                  <span className="picker-meta">
                    <strong>{material.name}</strong>
                    <span>
                      {materialCategoryMeta(material.category).short} ·{' '}
                      {material.text ? t('zomiTextReadable') : t('zomiFile')}
                    </span>
                  </span>
                  <span className="picker-check">
                    <Icon name={selected ? 'check_circle' : 'radio_button_unchecked'} size={22} filled={selected} />
                  </span>
                </button>
              );
            })
          ) : (
            <div className="picker-empty">
              <Icon name="folder_off" size={36} />
              <p>
                {studyMode
                  ? t('zomiPickerEmptyStudy')
                  : t('zomiPickerEmptyExam')}
              </p>
            </div>
          )}
        </div>
        <div className="picker-footer">
          <SecondaryButton
            icon="upload_file"
            onClick={() => {
              setPickerOpen(false);
              app.openUpload('paper', true);
            }}
          >
            {t('zomiUploadNew')}
          </SecondaryButton>
          <PrimaryButton onClick={() => setPickerOpen(false)}>{t('zomiDone')}</PrimaryButton>
        </div>
      </Modal>
    </Modal>
  );
}
