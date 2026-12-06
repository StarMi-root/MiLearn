import { useEffect, useMemo, useRef, useState } from 'react';
import { SUBJECTS, subjectMeta } from '../constants';
import { useApp } from '../store/AppStore';
import type { KnowledgePoint, SubjectId } from '../types';
import { formatDate } from '../lib/format';
import {
  downloadKnowledge,
  downloadSubjectKnowledge,
  firstMarkdownHeading,
  plainMarkdown,
  stripLeadingHeading,
  subjectCounts,
} from '../lib/study';
import { EmptyState, PageHeader } from '../components/EmptyState';
import { Field } from '../components/Field';
import { Icon, PrimaryButton, SecondaryButton } from '../components/Icon';

function isSubjectId(value: string | undefined): value is SubjectId {
  return SUBJECTS.some((subject) => subject.id === value);
}

function sourceLabel(point: KnowledgePoint): string {
  if (point.source === 'photo') return '拍照整理';
  if (point.source === 'import') return '导入 Markdown';
  return '手动录入';
}

export function KnowledgePage() {
  const app = useApp();
  const routeSubject = isSubjectId(app.route.id) ? app.route.id : null;
  const [active, setActive] = useState<SubjectId | 'all'>(routeSubject ?? 'all');
  const [query, setQuery] = useState('');
  const importRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setActive(routeSubject ?? 'all');
  }, [routeSubject]);

  const counts = useMemo(() => subjectCounts(app.knowledge), [app.knowledge]);
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return app.knowledge
      .filter((point) => active === 'all' || point.subjectId === active)
      .filter((point) => {
        if (!needle) return true;
        return `${point.title}\n${point.content}`.toLowerCase().includes(needle);
      });
  }, [active, app.knowledge, query]);

  const activeSubject = active === 'all' ? null : subjectMeta(active);

  const importMarkdown = async (file: File | undefined) => {
    if (!file) return;
    try {
      const raw = await file.text();
      const heading = firstMarkdownHeading(raw);
      const title = heading || file.name.replace(/\.md$/i, '').trim() || '导入的知识点';
      const content = stripLeadingHeading(raw);
      app.openKnowledgeEditor(null, {
        subjectId: active === 'all' ? 'chinese' : active,
        title,
        content,
        source: 'import',
      });
    } catch (error) {
      app.notify(error instanceof Error ? error.message : '无法读取这个 Markdown 文件', 'error');
    }
  };

  return (
    <div className="page knowledge-page">
      <PageHeader
        eyebrow="辅助学习"
        title="知识库"
        description="每科要背的知识点，用 Markdown 保存在本地。可以手动录入、导入 .md，也可以拍照交给 Zomi 整理。"
        actions={
          <>
            <SecondaryButton icon="document_scanner" onClick={() => app.openStudyCapture('knowledge')}>
              拍照整理
            </SecondaryButton>
            <PrimaryButton icon="note_add" onClick={() => app.openKnowledgeEditor(null)}>
              新建知识点
            </PrimaryButton>
          </>
        }
      />

      <div className="knowledge-toolbar">
        <div className="knowledge-search">
          <Field
            label="搜索知识点"
            value={query}
            onChange={setQuery}
            leadingIcon="search"
            placeholder="标题或内容关键词"
            supportingText=""
          />
        </div>
        <div className="knowledge-toolbar-actions">
          <input
            ref={importRef}
            type="file"
            accept=".md,text/markdown,text/plain"
            hidden
            onChange={(event) => {
              void importMarkdown(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
          <SecondaryButton icon="upload_file" onClick={() => importRef.current?.click()}>
            导入 .md
          </SecondaryButton>
          {activeSubject ? (
            <SecondaryButton
              icon="download"
              onClick={() =>
                downloadSubjectKnowledge(
                  activeSubject.id,
                  app.knowledge.filter((point) => point.subjectId === activeSubject.id),
                )
              }
            >
              导出{activeSubject.name} .md
            </SecondaryButton>
          ) : null}
        </div>
      </div>

      <div className="knowledge-filter-row" role="group" aria-label="按学科筛选">
        <button
          type="button"
          className={`knowledge-filter ${active === 'all' ? 'is-active' : ''}`.trim()}
          onClick={() => setActive('all')}
        >
          全部
          <span>{app.knowledge.length}</span>
        </button>
        {SUBJECTS.map((subject) => (
          <button
            key={subject.id}
            type="button"
            className={`knowledge-filter ${active === subject.id ? 'is-active' : ''} ${
              counts[subject.id] ? 'has-content' : ''
            }`.trim()}
            onClick={() => setActive(subject.id)}
          >
            <Icon name={subject.icon} size={16} />
            {subject.name}
            <span>{counts[subject.id] ?? 0}</span>
          </button>
        ))}
      </div>

      {filtered.length ? (
        <div className="knowledge-grid">
          {filtered.map((point) => (
            <article
              key={point.id}
              className="knowledge-card"
              onClick={() => app.openKnowledgeEditor(point)}
            >
              <div className="knowledge-card-top">
                <span className={`knowledge-subject tone-${subjectMeta(point.subjectId).id}`}>
                  <Icon name={subjectMeta(point.subjectId).icon} size={15} />
                  {subjectMeta(point.subjectId).name}
                </span>
                <span className="knowledge-source">{sourceLabel(point)}</span>
              </div>
              <h3>{point.title}</h3>
              <p className="knowledge-card-preview">
                {plainMarkdown(point.content, 190) || '还没有正文内容'}
              </p>
              <div className="knowledge-card-foot">
                <span>{formatDate(point.updatedAt, false)}</span>
                <div className="knowledge-card-actions">
                  <button
                    type="button"
                    className="icon-ghost"
                    aria-label={`编辑 ${point.title}`}
                    title="编辑"
                    onClick={(event) => {
                      event.stopPropagation();
                      app.openKnowledgeEditor(point);
                    }}
                  >
                    <Icon name="edit" size={18} />
                  </button>
                  <button
                    type="button"
                    className="icon-ghost"
                    aria-label={`下载 ${point.title} 的 .md`}
                    title="下载 .md"
                    onClick={(event) => {
                      event.stopPropagation();
                      downloadKnowledge(point);
                    }}
                  >
                    <Icon name="download" size={18} />
                  </button>
                  <button
                    type="button"
                    className="icon-ghost danger-text"
                    aria-label={`删除 ${point.title}`}
                    title="删除"
                    onClick={(event) => {
                      event.stopPropagation();
                      app.requestConfirm({
                        title: '删除这条知识点？',
                        message: `「${point.title}」将从本设备删除，错题簿中已经保存的题目不会受影响。`,
                        confirmLabel: '删除',
                        danger: true,
                        onConfirm: () => app.deleteKnowledge(point.id),
                      });
                    }}
                  >
                    <Icon name="delete" size={18} />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="card knowledge-empty-card">
          <EmptyState
            icon={query ? 'search_off' : 'menu_book'}
            title={query ? '没有找到匹配的知识点' : activeSubject ? `${activeSubject.name}还没有知识点` : '知识库还是空的'}
            description={
              query
                ? '换一个关键词，或清空搜索查看全部内容。'
                : '从今天最想记住的一页开始。你可以手动输入，也可以拍照让 Zomi 提炼要点。'
            }
          >
            {query ? (
              <SecondaryButton icon="close" onClick={() => setQuery('')}>
                清空搜索
              </SecondaryButton>
            ) : null}
          </EmptyState>
          {!query ? (
            <div className="knowledge-empty-actions">
              <PrimaryButton icon="note_add" onClick={() => app.openKnowledgeEditor(null)}>
                新建知识点
              </PrimaryButton>
              <SecondaryButton icon="document_scanner" onClick={() => app.openStudyCapture('knowledge')}>
                拍照整理
              </SecondaryButton>
              <SecondaryButton icon="upload_file" onClick={() => importRef.current?.click()}>
                导入 .md
              </SecondaryButton>
            </div>
          ) : null}
        </div>
      )}

      <div className="knowledge-tip">
        <Icon name="lightbulb" size={18} />
        <div>
          <strong>怎么整理更好背？</strong>
          <p>一条知识点只放一个主题；用短句写定义、条件和易错点；最后加一个自测问题。导出 .md 后可以放进任何笔记软件。</p>
        </div>
      </div>
    </div>
  );
}
