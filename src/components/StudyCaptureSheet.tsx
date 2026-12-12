import { useEffect, useRef, useState } from 'react';
import { isBackendAiEndpoint, MAX_FILE_BYTES, SUBJECTS, subjectMeta } from '../constants';
import { useApp } from '../store/AppStore';
import type { StudyCaptureKind, SubjectId } from '../types';
import {
  isOnlineAiReady,
  requestKnowledgeFromImage,
  requestQuestionFromImage,
} from '../lib/ai';
import { firstMarkdownHeading, parseQuestionSolution, stripLeadingHeading } from '../lib/study';
import { formatBytes, uid } from '../lib/format';
import { FieldGroup } from './Field';
import { Icon, PrimaryButton, SecondaryButton } from './Icon';
import { Modal, SheetHeader } from './Menu';
import { RichText } from './RichText';

export function StudyCaptureSheet() {
  const app = useApp();
  const open = app.studyCapture.open;
  const [kind, setKind] = useState<StudyCaptureKind>(app.studyCapture.kind);
  const [subjectId, setSubjectId] = useState<SubjectId>('chinese');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  const [error, setError] = useState('');
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const online = isOnlineAiReady(app.settings, Boolean(app.account.user));
  const usingBackend = app.settings.aiEnabled && isBackendAiEndpoint(app.settings.aiEndpoint);
  const backendUnavailable = usingBackend && app.account.backendAvailable === false;
  const backendNeedsLogin = usingBackend && !app.account.user && !backendUnavailable;

  useEffect(() => {
    if (!open) return;
    setKind(app.studyCapture.kind);
    setSubjectId(app.knowledge[0]?.subjectId ?? 'chinese');
    setFile(null);
    setResult('');
    setError('');
    setBusy(false);
  }, [open, app.studyCapture.kind, app.knowledge]);

  useEffect(() => {
    if (!file) {
      setPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const handleFile = (nextFile: File | undefined) => {
    if (!nextFile) return;
    if (!nextFile.type.startsWith('image/')) {
      setError('请选择图片文件（JPG、PNG、WebP 等）');
      return;
    }
    if (nextFile.size > MAX_FILE_BYTES) {
      setError(`图片太大，请控制在 ${formatBytes(MAX_FILE_BYTES)} 以内`);
      return;
    }
    setFile(nextFile);
    setResult('');
    setError('');
  };

  const switchKind = (next: StudyCaptureKind) => {
    setKind(next);
    setResult('');
    setError('');
  };

  const run = async () => {
    if (!file) {
      setError('先拍照或选择一张图片');
      return;
    }
    if (!online) {
      setError('图片整理与解析需要在线 AI。请先在「设置 → Zomi 在线 AI」中启用；使用默认 AI 时还需要登录账号。');
      return;
    }
    setBusy(true);
    setError('');
    setResult('');
    try {
      const text =
        kind === 'knowledge'
          ? await requestKnowledgeFromImage(app.settings, file, subjectId)
          : await requestQuestionFromImage(app.settings, file, subjectId);
      setResult(text.trim());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '图片处理失败，请稍后重试');
    } finally {
      setBusy(false);
    }
  };

  const saveKnowledge = () => {
    const title =
      firstMarkdownHeading(result) ||
      `${subjectMeta(subjectId).name}拍照知识点 ${new Date().toLocaleDateString('zh-CN')}`;
    app.closeStudyCapture();
    app.openKnowledgeEditor(null, {
      subjectId,
      title,
      content: stripLeadingHeading(result),
      source: 'photo',
    });
  };

  const saveQuestion = async () => {
    const parsed = parseQuestionSolution(result);
    const now = new Date().toISOString();
    await app.addMistake({
      id: uid('mistake'),
      subjectId,
      knowledgePointId: null,
      question: parsed.question,
      answer: parsed.answer,
      explanation: parsed.explanation,
      source: 'photo',
      resolved: false,
      createdAt: now,
      updatedAt: now,
    });
    app.closeStudyCapture();
    app.navigate('mistakes');
  };

  const manualKnowledge = () => {
    app.closeStudyCapture();
    app.openKnowledgeEditor(null, { subjectId, source: 'manual' });
  };

  return (
    <Modal
      open={open}
      onClose={app.closeStudyCapture}
      className="capture-sheet"
      labelId="study-capture-title"
    >
      <SheetHeader
        title={kind === 'knowledge' ? '拍照整理知识点' : '拍照解析题目'}
        subtitle={
          kind === 'knowledge'
            ? '拍下课本、板书或笔记，让 Zomi 整理成可背诵的 Markdown'
            : '拍下题目，让 Zomi 识别题干并给出分步解析'
        }
        icon={kind === 'knowledge' ? 'document_scanner' : 'photo_camera'}
        labelId="study-capture-title"
        onClose={app.closeStudyCapture}
      />
      <div className="capture-body">
        <div className="capture-tabs" role="tablist" aria-label="图片用途">
          <button
            type="button"
            role="tab"
            aria-selected={kind === 'knowledge'}
            className={kind === 'knowledge' ? 'is-active' : ''}
            onClick={() => switchKind('knowledge')}
          >
            <Icon name="document_scanner" size={18} />
            整理知识点
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={kind === 'question'}
            className={kind === 'question' ? 'is-active' : ''}
            onClick={() => switchKind('question')}
          >
            <Icon name="photo_camera" size={18} />
            解析题目
          </button>
        </div>

        <div className="capture-layout">
          <div className="capture-upload-panel">
            <FieldGroup label="学科">
              <select
                className="app-select"
                value={subjectId}
                onChange={(event) => setSubjectId(event.target.value as SubjectId)}
              >
                {SUBJECTS.map((subject) => (
                  <option key={subject.id} value={subject.id}>
                    {subject.name}
                  </option>
                ))}
              </select>
            </FieldGroup>

            <div className={`capture-dropzone ${previewUrl ? 'has-image' : ''}`.trim()}>
              {previewUrl ? (
                <>
                  <img src={previewUrl} alt="待处理的图片预览" />
                  <button
                    type="button"
                    className="capture-remove"
                    aria-label="移除图片"
                    onClick={() => setFile(null)}
                  >
                    <Icon name="close" size={18} />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="capture-pick-area"
                  onClick={() => galleryRef.current?.click()}
                >
                  <span className="capture-pick-icon">
                    <Icon name={kind === 'knowledge' ? 'document_scanner' : 'photo_camera'} size={30} />
                  </span>
                  <strong>选择一张图片</strong>
                  <span>尽量正对纸面，保证文字清晰完整</span>
                </button>
              )}
            </div>
            <div className="capture-pick-actions">
              <SecondaryButton icon="photo_camera" onClick={() => cameraRef.current?.click()}>
                拍照
              </SecondaryButton>
              <SecondaryButton icon="photo_library" onClick={() => galleryRef.current?.click()}>
                从相册选择
              </SecondaryButton>
            </div>
            <p className="capture-privacy">
              <Icon name="lock" size={13} />
              图片只会在你点击「开始」后发送到当前配置的 AI 服务。使用默认 AI 时会先经过你自己的 MiLearn 后端，再由后端转发。
            </p>
            <input
              ref={cameraRef}
              type="file"
              accept="image/*"
              capture="environment"
              hidden
              onChange={(event) => {
                handleFile(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
            <input
              ref={galleryRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(event) => {
                handleFile(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
          </div>

          <div className="capture-result-panel">
            {busy ? (
              <div className="capture-loading">
                <span className="study-loader" aria-hidden="true" />
                <strong>{kind === 'knowledge' ? '正在整理知识点…' : '正在识别并解析题目…'}</strong>
                <p>图片越清晰，整理结果越准确。</p>
              </div>
            ) : result ? (
              <div className="capture-result">
                <div className="capture-result-head">
                  <span>
                    <Icon name={kind === 'knowledge' ? 'menu_book' : 'task_alt'} size={17} />
                    {kind === 'knowledge' ? '知识点整理结果' : '题目解析结果'}
                  </span>
                  <button type="button" className="text-link" onClick={() => void run()}>
                    重新生成
                  </button>
                </div>
                <div className="capture-result-scroll">
                  <RichText content={result} />
                </div>
              </div>
            ) : (
              <div className="capture-placeholder">
                <Icon name={kind === 'knowledge' ? 'auto_awesome' : 'lightbulb'} size={34} />
                <h3>{kind === 'knowledge' ? '从图片到可背诵的笔记' : '从照片到一步步的解析'}</h3>
                <p>
                  {kind === 'knowledge'
                    ? 'Zomi 会提取定义、公式、条件和易错点，生成 Markdown。保存前你还可以在编辑器里修改。'
                    : 'Zomi 会转写题干，说明思路，给出答案。结果可以直接放进错题簿。'}
                </p>
                {!online ? (
                  <div className="capture-offline">
                    <Icon name="cloud_off" size={17} />
                    {backendUnavailable
                      ? '当前部署没有连接 MiLearn 后端，在线 AI 不可用。'
                      : backendNeedsLogin
                        ? '默认 AI 通过后端转发，请重新登录后识别图片。'
                        : '当前未启用可用的在线 AI，图片识别不可用。'}
                    <button type="button" className="text-link" onClick={() => {
                      app.closeStudyCapture();
                      app.navigate('settings');
                    }}>
                      {backendNeedsLogin ? '去登录' : backendUnavailable ? '去设置' : '去配置'}
                    </button>
                  </div>
                ) : null}
              </div>
            )}
            {error ? (
              <div className="capture-error" role="alert">
                <Icon name="error" size={17} />
                {error}
              </div>
            ) : null}
          </div>
        </div>
      </div>
      <div className="sheet-footer">
        <div className="footer-hint">
          <Icon name="auto_awesome" size={15} />
          {online
            ? `在线 AI · ${app.settings.aiModel || '已配置'}`
            : backendUnavailable
              ? '默认 AI 不可用'
              : backendNeedsLogin
                ? '默认 AI 需登录'
                : '本地模式'}
        </div>
        <div className="footer-actions">
          {!result ? (
            <>
              {!online && kind === 'knowledge' ? (
                <SecondaryButton icon="edit_note" onClick={manualKnowledge}>
                  手动录入
                </SecondaryButton>
              ) : null}
              <PrimaryButton
                icon={kind === 'knowledge' ? 'auto_awesome' : 'photo_camera'}
                onClick={() => void run()}
                disabled={!file || busy || !online}
              >
                {kind === 'knowledge' ? '开始整理' : '开始解析'}
              </PrimaryButton>
            </>
          ) : kind === 'knowledge' ? (
            <>
              <SecondaryButton icon="refresh" onClick={() => void run()} disabled={busy}>
                重新生成
              </SecondaryButton>
              <PrimaryButton icon="edit_note" onClick={saveKnowledge}>
                打开编辑器保存
              </PrimaryButton>
            </>
          ) : (
            <>
              <SecondaryButton icon="refresh" onClick={() => void run()} disabled={busy}>
                重新生成
              </SecondaryButton>
              <PrimaryButton icon="bookmark_add" onClick={() => void saveQuestion()}>
                保存到错题簿
              </PrimaryButton>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
