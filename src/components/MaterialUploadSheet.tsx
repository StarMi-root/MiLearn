import { useEffect, useRef, useState } from 'react';
import { MATERIAL_CATEGORIES, MAX_FILE_BYTES } from '../constants';
import { extractFileText, fileKind, fileTypeLabel } from '../lib/files';
import { formatBytes, uid } from '../lib/format';
import type { Material, MaterialCategory } from '../types';
import { useApp } from '../store/AppStore';
import { Field } from './Field';
import { Icon, PrimaryButton, SecondaryButton } from './Icon';
import { Modal, SheetHeader } from './Menu';

export function MaterialUploadSheet() {
  const app = useApp();
  const open = app.upload.open;
  const [file, setFile] = useState<File | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [category, setCategory] = useState<MaterialCategory>('study');
  const [examId, setExamId] = useState('');
  const [notes, setNotes] = useState('');
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [progressText, setProgressText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setFile(null);
    setDisplayName('');
    setCategory(app.upload.category);
    setExamId(app.selectedExam?.id ?? '');
    setNotes('');
    setDragging(false);
    setBusy(false);
    setError('');
    setProgressText('');
    if (inputRef.current) inputRef.current.value = '';
  }, [open, app.upload.category, app.selectedExam?.id]);

  const chooseFile = (next: File | null) => {
    if (!next) return;
    if (next.size > MAX_FILE_BYTES) {
      setError(`文件超过 ${formatBytes(MAX_FILE_BYTES)}，请压缩后再上传。`);
      return;
    }
    setError('');
    setFile(next);
    setDisplayName(next.name);
  };

  const save = async () => {
    if (!file) {
      setError('请先选择要上传的文件');
      return;
    }
    if (!displayName.trim()) {
      setError('请填写资料名称');
      return;
    }
    try {
      setBusy(true);
      setError('');
      setProgressText('正在读取文件…');
      const kind = fileKind({ mimeType: file.type, name: file.name });
      let text = '';
      let extractionStatus: Material['extractionStatus'] = 'none';
      if (kind === 'text' || kind === 'pdf') {
        setProgressText(kind === 'pdf' ? '正在提取 PDF 文字…' : '正在读取文字内容…');
        const extracted = await extractFileText(file, file.name, file.type);
        text = extracted.text;
        extractionStatus = extracted.status;
      }
      setProgressText('正在保存到本机…');
      const material: Material = {
        id: uid('mat'),
        name: displayName.trim(),
        mimeType: file.type || 'application/octet-stream',
        size: file.size,
        category,
        examId: examId || null,
        notes: notes.trim() || undefined,
        createdAt: new Date().toISOString(),
        blob: file,
        text: text || undefined,
        extractionStatus,
      };
      await app.addMaterial(material);
      if (app.upload.attachToZomi) {
        const nextIds = Array.from(new Set([...app.zomiAttachmentIds, material.id]));
        app.openZomi('', nextIds);
        app.notify('已添加到 Zomi 对话', 'success');
      }
      app.closeUpload();
    } catch (err) {
      console.error(err);
      setError(err instanceof Error ? err.message : '上传失败，请重试');
    } finally {
      setBusy(false);
      setProgressText('');
    }
  };

  if (!open) return null;

  const kind = file ? fileKind({ mimeType: file.type, name: file.name }) : null;

  return (
    <Modal
      open={open}
      onClose={app.closeUpload}
      className="upload-sheet"
      labelId="upload-title"
      closeOnScrim={!busy}
    >
      <SheetHeader
        title="上传学习资料"
        subtitle="试卷、答题卡、答题规范、改卷标准与日常笔记都可以放在这里"
        icon="upload_file"
        labelId="upload-title"
        onClose={app.closeUpload}
      />
      <div className="upload-body">
        <div
          className={`dropzone ${dragging ? 'is-dragging' : ''} ${file ? 'has-file' : ''}`.trim()}
          onClick={() => inputRef.current?.click()}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            const dropped = event.dataTransfer.files?.[0];
            if (dropped) chooseFile(dropped);
          }}
          role="button"
          tabIndex={0}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              inputRef.current?.click();
            }
          }}
        >
          <input
            ref={inputRef}
            type="file"
            className="visually-hidden"
            accept="image/*,.pdf,.txt,.md,.csv,.json,.doc,.docx,.ppt,.pptx,.xls,.xlsx"
            onChange={(event) => chooseFile(event.target.files?.[0] ?? null)}
          />
          {!file ? (
            <>
              <div className="dropzone-icon">
                <Icon name="cloud_upload" size={30} />
              </div>
              <strong>拖入文件，或点击选择</strong>
              <span>支持图片、PDF、Word、PPT、文本，最大 {formatBytes(MAX_FILE_BYTES)}</span>
              <span className="dropzone-tip">
                <Icon name="photo_camera" size={14} />
                用手机拍摄答题卡也能上传
              </span>
            </>
          ) : (
            <div className="selected-file">
              <div className={`selected-file-icon kind-${kind}`}>
                <Icon
                  name={
                    kind === 'image'
                      ? 'image'
                      : kind === 'pdf'
                        ? 'picture_as_pdf'
                        : kind === 'text'
                          ? 'docs'
                          : 'draft'
                  }
                  size={26}
                />
              </div>
              <div className="selected-file-meta">
                <strong>{file.name}</strong>
                <span>
                  {fileTypeLabel({ mimeType: file.type, name: file.name })} ·{' '}
                  {formatBytes(file.size)}
                </span>
              </div>
              <button
                type="button"
                className="icon-ghost"
                aria-label="移除文件"
                onClick={(event) => {
                  event.stopPropagation();
                  setFile(null);
                  setDisplayName('');
                  if (inputRef.current) inputRef.current.value = '';
                }}
              >
                <Icon name="close" size={20} />
              </button>
            </div>
          )}
        </div>
        {error ? (
          <div className="form-alert" role="alert">
            <Icon name="error" size={18} filled />
            <span>{error}</span>
          </div>
        ) : null}

        <div className="upload-fields">
          <Field
            label="资料名称 *"
            value={displayName}
            onChange={setDisplayName}
            placeholder="如：高二上期中数学试卷"
          />
          <label className="native-field">
            <span className="native-label">关联考试</span>
            <select
              className="native-input"
              value={examId}
              onChange={(event) => setExamId(event.target.value)}
            >
              <option value="">不关联</option>
              {app.exams.map((exam) => (
                <option key={exam.id} value={exam.id}>
                  {exam.name} · {exam.date}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="upload-category">
          <span className="upload-section-label">资料类型</span>
          <div className="category-grid">
            {MATERIAL_CATEGORIES.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`category-option ${category === item.id ? 'is-selected' : ''}`.trim()}
                onClick={() => setCategory(item.id)}
              >
                <span className="category-icon">
                  <Icon name={item.icon} size={21} filled={category === item.id} />
                </span>
                <span>
                  <strong>{item.label}</strong>
                  <small>{item.description}</small>
                </span>
                {category === item.id ? (
                  <Icon name="check_circle" size={20} filled className="category-check" />
                ) : null}
              </button>
            ))}
          </div>
        </div>

        <Field
          label="备注"
          value={notes}
          onChange={setNotes}
          type="textarea"
          rows={2}
          placeholder="这份资料要重点关注什么？"
        />
        <div className="upload-note">
          <Icon name="tips_and_updates" size={18} />
          <p>
            {category === 'paper'
              ? '图片和扫描件会在配置在线 AI 后发送给 Zomi 识别；文字版 PDF 的文本会在本机提取，用于搜索与本地分析。'
              : '资料保存在浏览器本地，重新打开页面后仍然可用；你也可以随时删除。'}
          </p>
        </div>
      </div>
      <footer className="sheet-footer">
        <div className="footer-hint">
          <Icon name="lock" size={14} />
          本地存储
        </div>
        <div className="footer-actions">
          <SecondaryButton onClick={app.closeUpload} disabled={busy}>
            取消
          </SecondaryButton>
          <PrimaryButton icon="upload" onClick={() => void save()} disabled={busy || !file}>
            {busy ? progressText || '上传中…' : '保存资料'}
          </PrimaryButton>
        </div>
      </footer>
    </Modal>
  );
}
