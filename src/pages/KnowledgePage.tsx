import { useEffect, useMemo, useRef, useState } from 'react';
import { SUBJECTS, subjectMeta } from '../constants';
import { useApp } from '../store/AppStore';
import type { KnowledgePoint, SubjectId } from '../types';
import { formatDate, uid } from '../lib/format';
import { libraryApi, type LibraryKnowledgeItem } from '../lib/api';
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
  let label = '手动录入';
  if (point.source === 'photo') label = '拍照整理';
  if (point.source === 'import') label = '导入 Markdown';
  if (point.source === 'library') {
    label = point.authorName ? `精选 · ${point.authorName}` : '精选知识库';
  }
  return point.shared ? `${label} · 已共享` : label;
}

function authorLabel(authors: string[]): string {
  const names = authors.filter((name) => name.trim());
  if (!names.length) return '匿名同学';
  if (names.length <= 3) return names.join('、');
  return `${names.slice(0, 3).join('、')} 等 ${names.length} 人`;
}

type KnowledgeScope = 'mine' | 'library';
type LibraryState = 'idle' | 'loading' | 'ready' | 'error';

export function KnowledgePage() {
  const app = useApp();
  const routeSubject = isSubjectId(app.route.id) ? app.route.id : null;
  const [scope, setScope] = useState<KnowledgeScope>('mine');
  const [active, setActive] = useState<SubjectId | 'all'>(routeSubject ?? 'all');
  const [query, setQuery] = useState('');
  const [libraryItems, setLibraryItems] = useState<LibraryKnowledgeItem[]>([]);
  const [libraryTotal, setLibraryTotal] = useState(0);
  const [libraryState, setLibraryState] = useState<LibraryState>('idle');
  const [libraryError, setLibraryError] = useState('');
  const importRef = useRef<HTMLInputElement>(null);

  const loadLibrary = async () => {
    setLibraryState('loading');
    setLibraryError('');
    try {
      const result = await libraryApi.list();
      setLibraryItems(result.items);
      setLibraryTotal(result.total);
      setLibraryState('ready');
    } catch (error) {
      setLibraryError(error instanceof Error ? error.message : '精选知识库加载失败');
      setLibraryState('error');
    }
  };

  useEffect(() => {
    setActive(routeSubject ?? 'all');
  }, [routeSubject]);

  useEffect(() => {
    if (scope === 'library' && libraryState === 'idle') {
      void loadLibrary();
    }
  }, [scope, libraryState]);

  const counts = useMemo(() => subjectCounts(app.knowledge), [app.knowledge]);
  const libraryCounts = useMemo(() => {
    const next = Object.fromEntries(SUBJECTS.map((subject) => [subject.id, 0])) as Record<
      SubjectId,
      number
    >;
    for (const item of libraryItems) {
      if (isSubjectId(item.subjectId)) next[item.subjectId] += 1;
    }
    return next;
  }, [libraryItems]);
  const visibleCounts = scope === 'mine' ? counts : libraryCounts;
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return app.knowledge
      .filter((point) => active === 'all' || point.subjectId === active)
      .filter((point) => {
        if (!needle) return true;
        return `${point.title}\n${point.content}`.toLowerCase().includes(needle);
      });
  }, [active, app.knowledge, query]);
  const filteredLibrary = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return libraryItems.filter((item) => {
      if (active !== 'all' && item.subjectId !== active) return false;
      if (!needle) return true;
      return `${item.title}\n${item.content}\n${item.authors.join('\n')}`
        .toLowerCase()
        .includes(needle);
    });
  }, [active, libraryItems, query]);

  const activeSubject = active === 'all' ? null : subjectMeta(active);

  const addLibraryItem = async (item: LibraryKnowledgeItem) => {
    if (!isSubjectId(item.subjectId)) {
      app.notify('这条知识的学科信息不完整，暂时无法加入', 'error');
      return;
    }
    const exists = app.knowledge.some(
      (point) =>
        point.subjectId === item.subjectId &&
        point.title.trim().toLowerCase() === item.title.trim().toLowerCase(),
    );
    if (exists) {
      app.notify('你的知识库已经有同名知识点，没有重复加入');
      return;
    }
    const now = new Date().toISOString();
    const authorName = authorLabel(item.authors);
    try {
      await app.addKnowledge({
        id: uid('knowledge'),
        subjectId: item.subjectId,
        title: item.title,
        content: item.content,
        source: 'library',
        authorName: authorName === '匿名同学' ? undefined : authorName,
        shared: false,
        createdAt: now,
        updatedAt: now,
      });
    } catch (error) {
      app.notify(error instanceof Error ? error.message : '加入知识库失败', 'error');
    }
  };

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
        description={
          scope === 'mine'
            ? '每科要背的知识点，用 Markdown 保存在本地。可以手动录入、导入 .md，也可以拍照交给 Zomi 整理。'
            : '由 MiLearn 用户主动共享的优质知识点，服务器按学科和标题自动合并，并保留作者署名。加入后只复制到你的本地知识库。'
        }
        actions={
          scope === 'mine' ? (
            <>
              <SecondaryButton icon="document_scanner" onClick={() => app.openStudyCapture('knowledge')}>
                拍照整理
              </SecondaryButton>
              <PrimaryButton icon="note_add" onClick={() => app.openKnowledgeEditor(null)}>
                新建知识点
              </PrimaryButton>
            </>
          ) : (
            <SecondaryButton
              icon="refresh"
              disabled={libraryState === 'loading'}
              onClick={() => void loadLibrary()}
            >
              {libraryState === 'loading' ? '加载中…' : '刷新精选库'}
            </SecondaryButton>
          )
        }
      />

      <div className="knowledge-scope-tabs" role="tablist" aria-label="知识库范围">
        <button
          type="button"
          role="tab"
          aria-selected={scope === 'mine'}
          className={`knowledge-scope-tab${scope === 'mine' ? ' is-active' : ''}`}
          onClick={() => setScope('mine')}
        >
          <Icon name="menu_book" size={17} />
          我的知识库
          <span>{app.knowledge.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={scope === 'library'}
          className={`knowledge-scope-tab${scope === 'library' ? ' is-active' : ''}`}
          onClick={() => setScope('library')}
        >
          <Icon name="public" size={17} />
          精选知识库
          <span>{libraryState === 'ready' ? libraryTotal : '…'}</span>
        </button>
      </div>

      <div className="knowledge-toolbar">
        <div className="knowledge-search">
          <Field
            label="搜索知识点"
            value={query}
            onChange={setQuery}
            leadingIcon="search"
            placeholder={scope === 'mine' ? '标题或内容关键词' : '标题、内容或作者昵称'}
            supportingText=""
          />
        </div>
        {scope === 'mine' ? (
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
        ) : null}
      </div>

      <div className="knowledge-filter-row" role="group" aria-label="按学科筛选">
        <button
          type="button"
          className={`knowledge-filter ${active === 'all' ? 'is-active' : ''}`.trim()}
          onClick={() => setActive('all')}
        >
          全部
          <span>
            {scope === 'mine' ? app.knowledge.length : libraryTotal || libraryItems.length}
          </span>
        </button>
        {SUBJECTS.map((subject) => (
          <button
            key={subject.id}
            type="button"
            className={`knowledge-filter ${active === subject.id ? 'is-active' : ''} ${
              visibleCounts[subject.id] ? 'has-content' : ''
            }`.trim()}
            onClick={() => setActive(subject.id)}
          >
            <Icon name={subject.icon} size={16} />
            {subject.name}
            <span>{visibleCounts[subject.id] ?? 0}</span>
          </button>
        ))}
      </div>

      {scope === 'mine' ? (
        filtered.length ? (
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
        )
      ) : libraryState === 'loading' || libraryState === 'idle' ? (
        <div className="card knowledge-empty-card knowledge-library-state">
          <div className="knowledge-library-loading">
            <span className="knowledge-library-loader" aria-hidden />
            <div>
              <strong>正在加载精选知识库</strong>
              <p>服务器正在汇总各科知识点和作者署名。</p>
            </div>
          </div>
        </div>
      ) : libraryState === 'error' ? (
        <div className="card knowledge-empty-card">
          <EmptyState
            icon="cloud_off"
            title="精选知识库暂时加载失败"
            description={libraryError || '请检查网络后再试一次。'}
          >
            <SecondaryButton icon="refresh" onClick={() => void loadLibrary()}>
              重新加载
            </SecondaryButton>
          </EmptyState>
        </div>
      ) : filteredLibrary.length ? (
        <div className="knowledge-grid">
          {filteredLibrary.map((item) => (
            <article key={item.id} className="knowledge-card knowledge-library-card">
              <div className="knowledge-card-top">
                <span className={`knowledge-subject tone-${isSubjectId(item.subjectId) ? item.subjectId : 'chinese'}`}>
                  <Icon
                    name={isSubjectId(item.subjectId) ? subjectMeta(item.subjectId).icon : 'public'}
                    size={15}
                  />
                  {isSubjectId(item.subjectId) ? subjectMeta(item.subjectId).name : '综合'}
                </span>
                <span className="knowledge-source knowledge-source-picked">
                  <Icon name="verified" size={14} filled />
                  精选
                </span>
              </div>
              <h3>{item.title}</h3>
              <p className="knowledge-card-preview">
                {plainMarkdown(item.content, 210) || '还没有正文内容'}
              </p>
              <div className="knowledge-library-author">
                <Icon name="person" size={15} />
                <span>作者：{authorLabel(item.authors)}</span>
              </div>
              <div className="knowledge-card-foot">
                <span>{item.updatedAt ? formatDate(item.updatedAt, false) : '精选整理'}</span>
                <button
                  type="button"
                  className="knowledge-library-add"
                  onClick={() => void addLibraryItem(item)}
                >
                  <Icon name="add" size={17} />
                  加入我的知识库
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="card knowledge-empty-card">
          <EmptyState
            icon={query ? 'search_off' : 'public'}
            title={
              query
                ? '没有找到匹配的精选知识点'
                : activeSubject
                  ? `${activeSubject.name}还没有精选知识点`
                  : '精选知识库还是空的'
            }
            description={
              query
                ? '换一个关键词，或清空搜索查看全部精选内容。'
                : '在知识点编辑页打开「收入精选知识库」，云同步后就会按学科和标题合并到这里，并保留你的昵称署名。'
            }
          >
            {query ? (
              <SecondaryButton icon="close" onClick={() => setQuery('')}>
                清空搜索
              </SecondaryButton>
            ) : (
              <>
                <SecondaryButton icon="menu_book" onClick={() => setScope('mine')}>
                  回到我的知识库
                </SecondaryButton>
                <SecondaryButton icon="refresh" onClick={() => void loadLibrary()}>
                  刷新
                </SecondaryButton>
              </>
            )}
          </EmptyState>
        </div>
      )}

      <div className="knowledge-tip">
        <Icon name="lightbulb" size={18} />
        <div>
          <strong>{scope === 'mine' ? '怎么整理更好背？' : '精选库是怎么合并的？'}</strong>
          <p>
            {scope === 'mine'
              ? '一条知识点只放一个主题；用短句写定义、条件和易错点；最后加一个自测问题。导出 .md 后可以放进任何笔记软件。'
              : '只有你主动打开「收入精选知识库」并完成云同步的知识点才会被收录。服务器按学科和标题合并重复内容，保留所有贡献者的昵称；取消共享或删除后，下次同步会自动移除。'}
          </p>
        </div>
      </div>
    </div>
  );
}
