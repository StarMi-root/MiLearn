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
import { useTranslation } from '../hooks/useTranslation';
import { t } from '../lib/i18n';

function isSubjectId(value: string | undefined): value is SubjectId {
  return SUBJECTS.some((subject) => subject.id === value);
}

function sourceLabel(point: KnowledgePoint): string {
  const sourceMap: Record<string, string> = {
    manual: t('knowledgeSourceManual'),
    photo: t('knowledgeSourcePhoto'),
    import: t('knowledgeSourceImport'),
    library: t('knowledgeSourcePicked'),
  };
  let label = sourceMap[point.source] ?? t('knowledgeSourceManual');
  if (point.source === 'library') {
    label =
      point.authorName && point.authorName.trim()
        ? `${t('knowledgeSourceCuratedPrefix')} · ${point.authorName}`
        : t('knowledgeSourcePicked');
  }
  return point.shared ? `${label} · ${t('knowledgeSourceShared')}` : label;
}

function authorLabel(authors: string[]): string {
  const names = authors.filter((name) => name.trim());
  if (!names.length) return t('knowledgeAnonymous');
  if (names.length <= 3) return names.join('、');
  return `${names.slice(0, 3).join('、')} ${t('knowledgeManyAuthorsPrefix')} ${names.length} ${t('knowledgePeopleUnit')}`;
}

type KnowledgeScope = 'mine' | 'library';
type LibraryState = 'idle' | 'loading' | 'ready' | 'error';

export function KnowledgePage() {
  const app = useApp();
  const { t } = useTranslation();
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
      setLibraryError(error instanceof Error ? error.message : t('knowledgeLibraryErrorFallback'));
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
      app.notify(t('knowledgeToastInvalidSubject'), 'error');
      return;
    }
    const exists = app.knowledge.some(
      (point) =>
        point.subjectId === item.subjectId &&
        point.title.trim().toLowerCase() === item.title.trim().toLowerCase(),
    );
    if (exists) {
      app.notify(t('knowledgeToastDuplicate'));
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
        authorName: authorName === t('knowledgeAnonymous') ? undefined : authorName,
        shared: false,
        createdAt: now,
        updatedAt: now,
      });
    } catch (error) {
      app.notify(error instanceof Error ? error.message : t('knowledgeToastAddFailed'), 'error');
    }
  };

  const importMarkdown = async (file: File | undefined) => {
    if (!file) return;
    try {
      const raw = await file.text();
      const heading = firstMarkdownHeading(raw);
      const title =
        heading || file.name.replace(/\.md$/i, '').trim() || t('knowledgeDefaultTitle');
      const content = stripLeadingHeading(raw);
      app.openKnowledgeEditor(null, {
        subjectId: active === 'all' ? 'chinese' : active,
        title,
        content,
        source: 'import',
      });
    } catch (error) {
      app.notify(error instanceof Error ? error.message : t('knowledgeToastReadFailed'), 'error');
    }
  };

  const subjectName = (id: string) => {
    const key = ({
      chinese: 'subjectChinese', math: 'subjectMath', english: 'subjectEnglish', physics: 'subjectPhysics',
      chemistry: 'subjectChemistry', biology: 'subjectBiology', history: 'subjectHistory', geography: 'subjectGeography', politics: 'subjectPolitics',
    } as Record<string, string>)[id] ?? 'subjectChinese';
    return t(key);
  };

  return (
    <div className="page knowledge-page">
      <PageHeader
        eyebrow={t('knowledgeEyebrow')}
        title={t('knowledgeTitle')}
        description={
          scope === 'mine'
            ? t('knowledgeDescMine')
            : t('knowledgeDescLibrary')
        }
        actions={
          scope === 'mine' ? (
            <>
              <SecondaryButton icon="document_scanner" onClick={() => app.openStudyCapture('knowledge')}>
                {t('knowledgePhotoOrganize')}
              </SecondaryButton>
              <PrimaryButton icon="note_add" onClick={() => app.openKnowledgeEditor(null)}>
                {t('knowledgeNewPoint')}
              </PrimaryButton>
            </>
          ) : (
            <SecondaryButton
              icon="refresh"
              disabled={libraryState === 'loading'}
              onClick={() => void loadLibrary()}
            >
              {libraryState === 'loading' ? t('knowledgeLoading') : t('knowledgeRefresh')}
            </SecondaryButton>
          )
        }
      />

      <div className="knowledge-scope-tabs" role="tablist" aria-label={t('knowledgeScopeAria')}>
        <button
          type="button"
          role="tab"
          aria-selected={scope === 'mine'}
          className={`knowledge-scope-tab${scope === 'mine' ? ' is-active' : ''}`}
          onClick={() => setScope('mine')}
        >
          <Icon name="menu_book" size={17} />
          {t('knowledgeScopeMine')}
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
          {t('knowledgeScopeLibrary')}
          <span>{libraryState === 'ready' ? libraryTotal : '…'}</span>
        </button>
      </div>

      <div className="knowledge-toolbar">
        <div className="knowledge-search">
          <Field
            label={t('knowledgeSearchLabel')}
            value={query}
            onChange={setQuery}
            leadingIcon="search"
            placeholder={scope === 'mine' ? t('knowledgeSearchMine') : t('knowledgeSearchLibrary')}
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
              {t('knowledgeImportMd')}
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
                {t('knowledgeExportMd').replace('{subject}', subjectName(activeSubject.id))}
              </SecondaryButton>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="knowledge-filter-row" role="group" aria-label={t('knowledgeFilterAria')}>
        <button
          type="button"
          className={`knowledge-filter ${active === 'all' ? 'is-active' : ''}`.trim()}
          onClick={() => setActive('all')}
        >
          {t('knowledgeAll')}
          <span>
            {scope === 'mine' ? app.knowledge.length : libraryTotal || libraryItems.length}
          </span>
        </button>
        {SUBJECTS.map((subject) => {
          const name = subjectName(subject.id);
          return (
            <button
              key={subject.id}
              type="button"
              className={`knowledge-filter ${active === subject.id ? 'is-active' : ''} ${
                visibleCounts[subject.id] ? 'has-content' : ''
              }`.trim()}
              onClick={() => setActive(subject.id)}
            >
              <Icon name={subject.icon} size={16} />
              {name}
              <span>{visibleCounts[subject.id] ?? 0}</span>
            </button>
          );
        })}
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
                    {subjectName(point.subjectId)}
                  </span>
                  <span className="knowledge-source">{sourceLabel(point)}</span>
                </div>
                <h3>{point.title}</h3>
                <p className="knowledge-card-preview">
                  {plainMarkdown(point.content, 190) || t('knowledgeNoBody')}
                </p>
                <div className="knowledge-card-foot">
                  <span>{formatDate(point.updatedAt, false)}</span>
                  <div className="knowledge-card-actions">
                    <button
                      type="button"
                      className="icon-ghost"
                      aria-label={`${t('knowledgeEditAria')} ${point.title}`}
                      title={t('knowledgeEditAria')}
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
                      aria-label={`${t('knowledgeDownloadAria')} ${point.title}`}
                      title={t('knowledgeDownloadAria')}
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
                      aria-label={`${t('knowledgeDeleteAria')} ${point.title}`}
                      title={t('knowledgeDeleteAria')}
                      onClick={(event) => {
                        event.stopPropagation();
                        app.requestConfirm({
                          title: t('knowledgeConfirmTitle'),
                          message: `「${point.title}」${t('knowledgeConfirmMessageTail')}`,
                          confirmLabel: t('knowledgeConfirm'),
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
              title={
                query
                  ? t('knowledgeEmptyTitleQuery')
                  : activeSubject
                    ? `${subjectName(activeSubject.id)} ${t('knowledgeEmptyNoPoint')}`
                    : t('knowledgeEmptyTitleAll')
              }
              description={
                query
                  ? t('knowledgeEmptyDescQuery')
                  : t('knowledgeEmptyDescStart')
              }
            >
              {query ? (
                <SecondaryButton icon="close" onClick={() => setQuery('')}>
                  {t('knowledgeClearSearch')}
                </SecondaryButton>
              ) : null}
            </EmptyState>
            {!query ? (
              <div className="knowledge-empty-actions">
                <PrimaryButton icon="note_add" onClick={() => app.openKnowledgeEditor(null)}>
                  {t('knowledgeNewPoint')}
                </PrimaryButton>
                <SecondaryButton icon="document_scanner" onClick={() => app.openStudyCapture('knowledge')}>
                  {t('knowledgePhotoOrganize')}
                </SecondaryButton>
                <SecondaryButton icon="upload_file" onClick={() => importRef.current?.click()}>
                  {t('knowledgeImportMd')}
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
              <strong>{t('knowledgeLibraryLoadingTitle')}</strong>
              <p>{t('knowledgeLibraryLoadingDesc')}</p>
            </div>
          </div>
        </div>
      ) : libraryState === 'error' ? (
        <div className="card knowledge-empty-card">
          <EmptyState
            icon="cloud_off"
            title={t('knowledgeLibraryErrorTitle')}
            description={libraryError || t('knowledgeLibraryErrorFallback')}
          >
            <SecondaryButton icon="refresh" onClick={() => void loadLibrary()}>
              {t('knowledgeReload')}
            </SecondaryButton>
          </EmptyState>
        </div>
      ) : filteredLibrary.length ? (
        <div className="knowledge-grid">
          {filteredLibrary.map((item) => {
            const hasSubject = isSubjectId(item.subjectId);
            return (
              <article key={item.id} className="knowledge-card knowledge-library-card">
                <div className="knowledge-card-top">
                  <span
                    className={`knowledge-subject tone-${
                      hasSubject ? item.subjectId : 'chinese'
                    }`}
                  >
                    <Icon
                      name={
                        hasSubject
                          ? subjectMeta(item.subjectId as SubjectId).icon
                          : 'public'
                      }
                      size={15}
                    />
                    {hasSubject ? subjectName(item.subjectId) : t('knowledgeSourcePicked')}
                  </span>
                  <span className="knowledge-source knowledge-source-picked">
                    <Icon name="verified" size={14} filled />
                    {t('knowledgePicked')}
                  </span>
                </div>
                <h3>{item.title}</h3>
                <p className="knowledge-card-preview">
                  {plainMarkdown(item.content, 210) || t('knowledgeNoBody')}
                </p>
                <div className="knowledge-library-author">
                  <Icon name="person" size={15} />
                  <span>
                    {t('knowledgeAuthorLabel')}{authorLabel(item.authors)}
                  </span>
                </div>
                <div className="knowledge-card-foot">
                  <span>
                    {item.updatedAt ? formatDate(item.updatedAt, false) : t('knowledgePickedTime')}
                  </span>
                  <button
                    type="button"
                    className="knowledge-library-add"
                    onClick={() => void addLibraryItem(item)}
                  >
                    <Icon name="add" size={17} />
                    {t('knowledgeAddToMine')}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="card knowledge-empty-card">
          <EmptyState
            icon={query ? 'search_off' : 'public'}
            title={
              query
                ? t('knowledgeLibraryEmptyTitleQuery')
                : activeSubject
                  ? `${subjectName(activeSubject.id)} ${t('knowledgeLibraryEmptyNoPoint')}`
                  : t('knowledgeLibraryEmptyTitleAll')
            }
            description={
              query
                ? t('knowledgeLibraryEmptyDescQuery')
                : t('knowledgeLibraryEmptyDesc')
            }
          >
            {query ? (
              <SecondaryButton icon="close" onClick={() => setQuery('')}>
                {t('knowledgeClearSearch')}
              </SecondaryButton>
            ) : (
              <>
                <SecondaryButton icon="menu_book" onClick={() => setScope('mine')}>
                  {t('knowledgeBackToMine')}
                </SecondaryButton>
                <SecondaryButton icon="refresh" onClick={() => void loadLibrary()}>
                  {t('knowledgeReload')}
                </SecondaryButton>
              </>
            )}
          </EmptyState>
        </div>
      )}

      <div className="knowledge-tip">
        <Icon name="lightbulb" size={18} />
        <div>
          <strong>{scope === 'mine' ? t('knowledgeTipMineTitle') : t('knowledgeTipLibraryTitle')}</strong>
          <p>
            {scope === 'mine'
              ? t('knowledgeTipMine')
              : t('knowledgeTipLibrary')}
          </p>
        </div>
      </div>
    </div>
  );
}