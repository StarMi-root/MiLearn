import { useEffect, useMemo, useState } from 'react';
import { SUBJECTS, subjectMeta } from '../constants';
import { useApp } from '../store/AppStore';
import type { KnowledgeSource, SubjectId } from '../types';
import { uid } from '../lib/format';
import { downloadKnowledge } from '../lib/study';
import { Field, FieldGroup } from './Field';
import { Icon, PrimaryButton, SecondaryButton } from './Icon';
import { Modal, SheetHeader } from './Menu';
import { RichText } from './RichText';

function sourceLabel(source: KnowledgeSource, compact = false): string {
  if (source === 'photo') return compact ? '拍照整理' : '由拍照整理生成';
  if (source === 'import') return compact ? '导入 Markdown' : '从 .md 导入';
  if (source === 'library') return compact ? '精选知识库' : '来自精选知识库';
  return compact ? '手动录入' : '手动录入';
}

function sourceIcon(source: KnowledgeSource): string {
  if (source === 'photo') return 'document_scanner';
  if (source === 'import') return 'upload_file';
  if (source === 'library') return 'public';
  return 'edit_note';
}

export function KnowledgeEditorSheet() {
  const app = useApp();
  const open = app.knowledgeEditor.open;
  const point = app.knowledgeEditor.point;
  const draft = app.knowledgeEditor.draft;
  const [subjectId, setSubjectId] = useState<SubjectId>('chinese');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [shared, setShared] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setSubjectId(draft?.subjectId ?? point?.subjectId ?? 'chinese');
    setTitle(draft?.title ?? point?.title ?? '');
    setContent(draft?.content ?? point?.content ?? '');
    setShared(point?.shared === true || draft?.shared === true);
    setError('');
  }, [open, point, draft]);

  const source: KnowledgeSource = point?.source ?? draft?.source ?? 'manual';
  const authorName = point?.authorName || draft?.authorName || '';
  const preview = useMemo(() => content.trim(), [content]);

  const save = async () => {
    const trimmedTitle = title.trim();
    const trimmedContent = content.trim();
    if (!trimmedTitle) {
      setError('先给这条知识点起一个标题');
      return;
    }
    if (!trimmedContent) {
      setError('知识点内容不能为空');
      return;
    }
    const now = new Date().toISOString();
    const sharedAt = shared ? (point?.shared && point.sharedAt ? point.sharedAt : now) : undefined;
    if (point) {
      await app.updateKnowledge({
        ...point,
        subjectId,
        title: trimmedTitle,
        content: trimmedContent,
        updatedAt: now,
        shared,
        sharedAt,
      });
    } else {
      await app.addKnowledge({
        id: uid('knowledge'),
        subjectId,
        title: trimmedTitle,
        content: trimmedContent,
        source,
        createdAt: now,
        updatedAt: now,
        shared,
        sharedAt,
        authorName: authorName || undefined,
      });
    }
    app.closeKnowledgeEditor();
  };

  return (
    <Modal
      open={open}
      onClose={app.closeKnowledgeEditor}
      className="knowledge-sheet"
      labelId="knowledge-editor-title"
    >
      <SheetHeader
        title={point ? '编辑知识点' : '新建知识点'}
        subtitle={
          point
            ? `${subjectMeta(subjectId).name} · ${sourceLabel(point.source, true)}${authorName ? ` · ${authorName}` : ''}`
            : source === 'library'
              ? '加入你的知识库；原作者署名会一起保留'
              : '用 Markdown 记录要背的内容，保存后可导出 .md'
        }
        icon={point ? 'edit_note' : 'note_add'}
        labelId="knowledge-editor-title"
        onClose={app.closeKnowledgeEditor}
      />
      <div className="knowledge-editor-body">
        <div className="knowledge-editor-fields">
          <div className="knowledge-editor-meta">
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
            <div className="knowledge-source-note">
              <Icon name={sourceIcon(source)} size={16} />
              {sourceLabel(source)}
            </div>
          </div>
          {source === 'library' ? (
            <div className="knowledge-author-note">
              <Icon name="person" size={17} />
              <span>
                <strong>原作者：{authorName || '精选知识库'}</strong>
                这份内容从精选库加入，修改后只影响你自己的副本。
              </span>
            </div>
          ) : (
            <div className={`knowledge-share-row${shared ? ' is-on' : ''}`}>
              <span className="knowledge-share-icon" aria-hidden>
                <Icon name="public" size={19} filled={shared} />
              </span>
              <div className="knowledge-share-copy">
                <strong>收入精选知识库</strong>
                <p>
                  公开给所有 MiLearn 用户，并按标题自动合并、署名
                  「{app.account.user?.displayName || '你的昵称'}」。请勿放入隐私或试卷分数。
                </p>
              </div>
              <md-switch
                aria-label="收入精选知识库"
                selected={shared || undefined}
                onClick={() => setShared((value) => !value)}
              />
            </div>
          )}
          <Field
            label="知识点标题"
            value={title}
            onChange={setTitle}
            placeholder="例如：二次函数的图像与性质"
            required
            autoFocus={!point && !draft?.content}
            error={Boolean(error) && !title.trim()}
            errorText={error}
          />
          <Field
            className="knowledge-markdown-field"
            label="Markdown 内容"
            value={content}
            onChange={(value) => {
              setContent(value);
              if (error) setError('');
            }}
            type="textarea"
            rows={14}
            placeholder={
              '把要背的内容写成 Markdown：\n\n## 核心概念\n- ……\n\n## 必背要点\n- ……\n\n## 易错点\n- ……'
            }
            supportingText="支持标题、列表、粗体和公式文本；保存后可导出为 .md 文件。"
            error={Boolean(error) && Boolean(title.trim())}
            errorText={error}
          />
        </div>
        <section className="knowledge-preview-pane" aria-label="Markdown 预览">
          <div className="knowledge-preview-head">
            <span>
              <Icon name="preview" size={17} />
              预览
            </span>
            <span>{subjectMeta(subjectId).name}</span>
          </div>
          <div className="knowledge-preview-scroll">
            {preview ? (
              <>
                <h3>{title.trim() || '未命名知识点'}</h3>
                <RichText content={preview} />
              </>
            ) : (
              <div className="knowledge-preview-empty">
                <Icon name="article" size={32} />
                <p>开始输入后，这里会显示 Markdown 预览。</p>
              </div>
            )}
          </div>
        </section>
      </div>
      <div className="sheet-footer knowledge-editor-footer">
        <div>
          {point ? (
            <SecondaryButton
              icon="download"
              disabled={!title.trim() || !content.trim()}
              onClick={() =>
                downloadKnowledge({
                  ...point,
                  subjectId,
                  title: title.trim() || point.title,
                  content: content.trim() || point.content,
                  updatedAt: new Date().toISOString(),
                })
              }
            >
              下载 .md
            </SecondaryButton>
          ) : null}
        </div>
        <div className="sheet-footer-main">
          <SecondaryButton onClick={app.closeKnowledgeEditor}>取消</SecondaryButton>
          <PrimaryButton icon="save" onClick={() => void save()}>
            {point ? '保存修改' : '保存知识点'}
          </PrimaryButton>
        </div>
      </div>
    </Modal>
  );
}
