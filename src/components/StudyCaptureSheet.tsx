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
import { isImageFile } from '../lib/files';
import { Field, FieldGroup } from './Field';
import { Icon, PrimaryButton, SecondaryButton } from './Icon';
import { Modal, SheetHeader } from './Menu';
import { RichText } from './RichText';

const MAX_KNOWLEDGE_PHOTOS = 6;

export function StudyCaptureSheet() {
  const app = useApp();
  const open = app.studyCapture.open;
  const [kind, setKind] = useState<StudyCaptureKind>(app.studyCapture.kind);
  const [subjectId, setSubjectId] = useState<SubjectId>('chinese');
  const [files, setFiles] = useState<File[]>([]);
  const [previewUrls, setPreviewUrls] = useState<string[]>([]);
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  const [error, setError] = useState('');
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const online = isOnlineAiReady(app.settings, Boolean(app.account.user));
  const usingBackend = app.settings.aiEnabled && isBackendAiEndpoint(app.settings.aiEndpoint);
  const backendUnavailable = usingBackend && app.account.backendAvailable === false;
  const backendNeedsLogin = usingBackend && !app.account.user && !backendUnavailable;
  const maxPhotos = kind === 'knowledge' ? MAX_KNOWLEDGE_PHOTOS : 1;

  useEffect(() => {
    if (!open) return;
    setKind(app.studyCapture.kind);
    setSubjectId(app.knowledge[0]?.subjectId ?? 'chinese');
    setFiles([]);
    setPrompt('');
    setResult('');
    setError('');
    setBusy(false);
  }, [open, app.studyCapture.kind, app.knowledge]);

  useEffect(() => {
    const urls = files.map((nextFile) => URL.createObjectURL(nextFile));
    setPreviewUrls(urls);
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [files]);

  const addFiles = (incoming: FileList | File[] | null | undefined) => {
    const list = incoming ? Array.from(incoming) : [];
    if (!list.length) return;
    const errors: string[] = [];
    const accepted: File[] = [];
    for (const nextFile of list) {
      if (!isImageFile(nextFile.type, nextFile.name)) {
        errors.push(`${nextFile.name || '这个文件'} 不是图片`);
        continue;
      }
      if (nextFile.size > MAX_FILE_BYTES) {
        errors.push(`${nextFile.name || '这张图片'} 太大，请控制在 ${formatBytes(MAX_FILE_BYTES)} 以内`);
        continue;
      }
      const duplicate = [...files, ...accepted].some(
        (existing) =>
          existing.name === nextFile.name &&
          existing.size === nextFile.size &&
          existing.lastModified === nextFile.lastModified,
      );
      if (duplicate) {
        errors.push(`${nextFile.name || '这张图片'} 已经添加过了`);
        continue;
      }
      accepted.push(nextFile);
    }

    const available = Math.max(0, maxPhotos - files.length);
    if (accepted.length > available) {
      errors.push(
        kind === 'knowledge'
          ? `一次最多处理 ${MAX_KNOWLEDGE_PHOTOS} 张知识点照片`
          : '题目照片一次只能处理一张，请先移除当前照片',
      );
    }
    const nextFiles = accepted.slice(0, available);
    if (nextFiles.length) {
      setFiles((previous) => [...previous, ...nextFiles].slice(0, maxPhotos));
      setResult('');
    }
    if (errors.length) setError(errors[0]);
    else if (nextFiles.length) setError('');
  };

  const removeFile = (index: number) => {
    setFiles((previous) => previous.filter((_, fileIndex) => fileIndex !== index));
    setResult('');
    setError('');
  };

  const switchKind = (next: StudyCaptureKind) => {
    setKind(next);
    if (next === 'question') {
      setFiles((previous) => previous.slice(0, 1));
    }
    setResult('');
    setError('');
  };

  const run = async () => {
    if (!files.length) {
      setError(kind === 'knowledge' ? '先拍照或选择知识点照片' : '先拍照或选择一张题目照片');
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
          ? await requestKnowledgeFromImage(app.settings, files, subjectId, prompt)
          : await requestQuestionFromImage(app.settings, files[0], subjectId);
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
            ? '拍下课本、板书或笔记，可同时添加多张照片，让 Zomi 整理成可背诵的 Markdown'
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

            {kind === 'knowledge' ? (
              <Field
                className="capture-prompt-field"
                label="AI 处理要求（可选）"
                value={prompt}
                onChange={setPrompt}
                type="textarea"
                rows={2}
                placeholder="例如：只保留公式和条件；按「概念—公式—易错点—自测」整理；每条不超过两句话…"
                supportingText="会作为额外要求交给 AI，图片内容仍以真实可见为准。"
              />
            ) : null}

            <div className={`capture-dropzone ${previewUrls.length ? 'has-image' : ''}`.trim()}>
              {previewUrls.length ? (
                <div
                  className={`capture-photo-grid ${
                    previewUrls.length === 1 ? 'is-single' : previewUrls.length === 2 ? 'is-double' : ''
                  }`.trim()}
                >
                  {previewUrls.map((url, index) => (
                    <div className="capture-photo" key={url}>
                      <img src={url} alt={`待处理图片 ${index + 1}`} />
                      <span className="capture-photo-index">{index + 1}</span>
                      <button
                        type="button"
                        className="capture-remove"
                        aria-label={`移除第 ${index + 1} 张图片`}
                        onClick={() => removeFile(index)}
                      >
                        <Icon name="close" size={18} />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <button
                  type="button"
                  className="capture-pick-area"
                  onClick={() => galleryRef.current?.click()}
                >
                  <span className="capture-pick-icon">
                    <Icon name={kind === 'knowledge' ? 'document_scanner' : 'photo_camera'} size={30} />
                  </span>
                  <strong>
                    {kind === 'knowledge' ? '选择知识点照片' : '选择一张题目照片'}
                  </strong>
                  <span>
                    {kind === 'knowledge'
                      ? '可一次多选，最多 6 张；尽量正对纸面'
                      : '尽量正对纸面，保证文字清晰完整'}
                  </span>
                </button>
              )}
            </div>
            {files.length ? (
              <p className="capture-photo-count" aria-live="polite">
                已选 {files.length} / {maxPhotos} 张
                {kind === 'knowledge' && files.length < maxPhotos ? ' · 可继续拍照或从相册添加' : ''}
              </p>
            ) : null}
            <div className="capture-pick-actions">
              <SecondaryButton icon="photo_camera" onClick={() => cameraRef.current?.click()}>
                {files.length ? '继续拍照' : '拍照'}
              </SecondaryButton>
              <SecondaryButton icon="photo_library" onClick={() => galleryRef.current?.click()}>
                {files.length ? '继续选择' : '从相册选择'}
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
                addFiles(event.target.files);
                event.target.value = '';
              }}
            />
            <input
              ref={galleryRef}
              type="file"
              accept="image/*"
              multiple={kind === 'knowledge'}
              hidden
              onChange={(event) => {
                addFiles(event.target.files);
                event.target.value = '';
              }}
            />
          </div>

          <div className="capture-result-panel">
            {busy ? (
              <div className="capture-loading">
                <span className="study-loader" aria-hidden="true" />
                <strong>
                  {kind === 'knowledge'
                    ? `正在整理 ${files.length} 张图片中的知识点…`
                    : '正在识别并解析题目…'}
                </strong>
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
                    ? 'Zomi 会结合多张照片提取定义、公式、条件和易错点，生成 Markdown；你的额外要求也会一起交给 AI。保存前还可以在编辑器里修改。'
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
                disabled={!files.length || busy || !online}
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
