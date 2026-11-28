import { useEffect, useMemo, useState } from 'react';
import { MATERIAL_CATEGORIES, materialCategoryMeta } from '../constants';
import { downloadBlob, fileIcon, fileKind, fileTypeLabel } from '../lib/files';
import { formatBytes, formatDate } from '../lib/format';
import { useApp } from '../store/AppStore';
import { Field } from './Field';
import { Icon, GhostButton, PrimaryButton, SecondaryButton } from './Icon';
import { Modal, SheetHeader } from './Menu';

const ZOMI_PROMPTS: Record<string, string> = {
  paper:
    '请帮我复盘这份试卷 / 答题卡：先概括涉及的题型，再按知识漏洞、审题、计算和表达分类，指出最可能的失分点，并给出 3 条下一步训练建议。',
  standard:
    '请帮我提炼这份答题规范里最重要的得分要求，列出最容易忽略的 5 条，并说明考试时如何检查。',
  grading:
    '请分析这份改卷标准：有哪些关键得分点？我的作答应该怎样组织才能踩中这些点？',
  study:
    '请总结这份学习资料的核心知识点，并给我一个 3 天的复习安排。',
};

export function MaterialPreviewSheet() {
  const app = useApp();
  const material = useMemo(
    () => app.materials.find((m) => m.id === app.previewMaterialId) ?? null,
    [app.materials, app.previewMaterialId],
  );
  const [url, setUrl] = useState<string | null>(null);
  const [textContent, setTextContent] = useState('');
  const [editMode, setEditMode] = useState(false);
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [category, setCategory] = useState<'paper' | 'standard' | 'grading' | 'study'>('study');
  const [examId, setExamId] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setEditMode(false);
    if (!material) return;
    setName(material.name);
    setNotes(material.notes ?? '');
    setCategory(material.category);
    setExamId(material.examId ?? '');
  }, [material?.id]);

  useEffect(() => {
    if (!material) {
      setUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(material.blob);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [material?.id, material?.blob]);

  useEffect(() => {
    if (!material || fileKind(material) !== 'text') {
      setTextContent('');
      return;
    }
    if (material.text) {
      setTextContent(material.text);
      return;
    }
    let cancelled = false;
    material.blob
      .text()
      .then((text) => {
        if (!cancelled) setTextContent(text.slice(0, 200_000));
      })
      .catch(() => {
        if (!cancelled) setTextContent('无法读取文本内容，请下载文件后查看。');
      });
    return () => {
      cancelled = true;
    };
  }, [material?.id, material?.text, material?.blob]);

  if (!material || !url) return null;

  const kind = fileKind(material);
  const cat = materialCategoryMeta(material.category);
  const relatedExam = app.exams.find((exam) => exam.id === material.examId) ?? null;

  const saveMeta = async () => {
    if (!name.trim()) {
      app.notify('资料名称不能为空', 'error');
      return;
    }
    try {
      setSaving(true);
      await app.updateMaterial({
        ...material,
        name: name.trim(),
        notes: notes.trim() || undefined,
        category,
        examId: examId || null,
      });
      setEditMode(false);
      app.notify('资料信息已更新', 'success');
    } catch (error) {
      console.error(error);
      app.notify('保存失败，请重试', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={Boolean(material)}
      onClose={app.closePreview}
      className="preview-sheet"
      labelId="preview-title"
    >
      <SheetHeader
        title={editMode ? '编辑资料信息' : material.name}
        subtitle={`${cat.label} · ${formatDate(material.createdAt, false)} · ${formatBytes(material.size)}`}
        icon={fileIcon(material)}
        labelId="preview-title"
        onClose={app.closePreview}
        actions={
          editMode ? null : (
            <>
              <button
                type="button"
                className={`icon-ghost ${material.favorite ? 'is-favorite' : ''}`.trim()}
                aria-label={material.favorite ? '取消收藏' : '收藏资料'}
                title={material.favorite ? '取消收藏' : '收藏资料'}
                onClick={() => void app.toggleMaterialFavorite(material.id)}
              >
                <Icon name="star" size={21} filled={material.favorite} />
              </button>
              <button
                type="button"
                className="icon-ghost"
                aria-label="编辑资料信息"
                title="编辑资料信息"
                onClick={() => setEditMode(true)}
              >
                <Icon name="edit" size={20} />
              </button>
            </>
          )
        }
      />

      {editMode ? (
        <>
          <div className="preview-body is-editing">
            <div className="upload-fields">
              <Field label="资料名称" value={name} onChange={setName} />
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
              <div className="category-grid is-compact">
                {MATERIAL_CATEGORIES.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`category-option ${category === item.id ? 'is-selected' : ''}`.trim()}
                    onClick={() => setCategory(item.id)}
                  >
                    <span className="category-icon">
                      <Icon name={item.icon} size={20} />
                    </span>
                    <span>
                      <strong>{item.short}</strong>
                    </span>
                  </button>
                ))}
              </div>
            </div>
            <Field
              label="备注"
              value={notes}
              onChange={setNotes}
              type="textarea"
              rows={3}
            />
          </div>
          <footer className="sheet-footer">
            <div className="footer-hint">修改只影响资料信息，不会改变文件内容</div>
            <div className="footer-actions">
              <SecondaryButton onClick={() => setEditMode(false)} disabled={saving}>
                取消
              </SecondaryButton>
              <PrimaryButton icon="save" onClick={() => void saveMeta()} disabled={saving}>
                {saving ? '保存中…' : '保存'}
              </PrimaryButton>
            </div>
          </footer>
        </>
      ) : (
        <>
          <div className="preview-body">
            <div className="preview-canvas">
              {kind === 'image' ? (
                <img src={url} alt={material.name} className="preview-image" />
              ) : kind === 'pdf' ? (
                <iframe src={url} title={material.name} className="preview-frame" />
              ) : kind === 'text' ? (
                <pre className="preview-text">{textContent || '正在读取文本…'}</pre>
              ) : (
                <div className="preview-unsupported">
                  <div className="preview-unsupported-icon">
                    <Icon name={fileIcon(material)} size={44} />
                  </div>
                  <strong>此格式暂不支持在线预览</strong>
                  <p>支持预览图片、PDF 与纯文本。下载后可以用本地应用打开。</p>
                  <SecondaryButton
                    icon="download"
                    onClick={() => downloadBlob(material.blob, material.name)}
                  >
                    下载文件
                  </SecondaryButton>
                </div>
              )}
            </div>
            <aside className="preview-side">
              <div className="preview-meta-block">
                <span className="meta-label">文件信息</span>
                <div className="meta-row">
                  <Icon name={fileIcon(material)} size={17} />
                  {fileTypeLabel(material)} · {formatBytes(material.size)}
                </div>
                <div className="meta-row">
                  <Icon name="calendar_today" size={16} />
                  {formatDate(material.createdAt)}
                </div>
                <div className="meta-row">
                  <Icon name="category" size={16} />
                  {cat.label}
                </div>
                {relatedExam ? (
                  <button
                    type="button"
                    className="meta-row meta-link"
                    onClick={() => {
                      app.closePreview();
                      void app.selectExam(relatedExam.id, true);
                    }}
                  >
                    <Icon name="history_edu" size={16} />
                    {relatedExam.name}
                    <Icon name="chevron_right" size={14} />
                  </button>
                ) : null}
              </div>
              {material.notes ? (
                <div className="preview-meta-block">
                  <span className="meta-label">备注</span>
                  <p className="preview-notes">{material.notes}</p>
                </div>
              ) : null}
              <div className="preview-meta-block">
                <span className="meta-label">内容状态</span>
                <p className="preview-status">
                  <Icon
                    name={
                      material.text
                        ? 'check_circle'
                        : kind === 'image'
                          ? 'image'
                          : 'info'
                    }
                    size={16}
                    filled
                  />
                  {material.text
                    ? '已提取文字，可被搜索与本地分析使用'
                    : kind === 'image'
                      ? '图片文件：在线 AI 模式下可识别，本地模式仅保存'
                      : '未提取文字，仍可用于在线 AI 分析'}
                </p>
              </div>
            </aside>
          </div>
          <footer className="sheet-footer preview-footer">
            <GhostButton
              icon="delete"
              className="danger-text"
              onClick={() =>
                app.requestConfirm({
                  title: '删除这份资料？',
                  message: `「${material.name}」将从本机永久删除，已发送给 Zomi 的历史对话不会改变。`,
                  confirmLabel: '删除',
                  danger: true,
                  onConfirm: async () => {
                    await app.deleteMaterial(material.id);
                    app.closePreview();
                  },
                })
              }
            >
              删除
            </GhostButton>
            <div className="footer-actions">
              <SecondaryButton
                icon="download"
                onClick={() => downloadBlob(material.blob, material.name)}
              >
                下载
              </SecondaryButton>
              <PrimaryButton
                icon="auto_awesome"
                onClick={() => {
                  app.closePreview();
                  app.openZomi(ZOMI_PROMPTS[material.category], [material.id]);
                }}
              >
                让 Zomi 分析
              </PrimaryButton>
            </div>
          </footer>
        </>
      )}
    </Modal>
  );
}
