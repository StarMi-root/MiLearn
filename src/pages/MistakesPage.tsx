import { useMemo, useState } from 'react';
import { SUBJECTS, subjectMeta } from '../constants';
import { useApp } from '../store/AppStore';
import type { StudyMistake, SubjectId } from '../types';
import { formatDate } from '../lib/format';
import { plainMarkdown } from '../lib/study';
import { EmptyState, PageHeader } from '../components/EmptyState';
import { Icon, PrimaryButton, SecondaryButton } from '../components/Icon';
import { RichText } from '../components/RichText';
import { useTranslation } from '../hooks/useTranslation';

type StatusFilter = 'pending' | 'resolved' | 'all';

export function MistakesPage() {
  const app = useApp();
  const { t } = useTranslation();
  const [subject, setSubject] = useState<SubjectId | 'all'>('all');
  const [status, setStatus] = useState<StatusFilter>('pending');
  const [openId, setOpenId] = useState<string | null>(null);

  const counts = useMemo(() => {
    const map = new Map<SubjectId, number>();
    for (const mistake of app.mistakes) {
      map.set(mistake.subjectId, (map.get(mistake.subjectId) ?? 0) + 1);
    }
    return map;
  }, [app.mistakes]);

  const pendingCount = app.mistakes.filter((mistake) => !mistake.resolved).length;
  const resolvedCount = app.mistakes.length - pendingCount;
  const filtered = useMemo(
    () =>
      app.mistakes.filter((mistake) => {
        if (subject !== 'all' && mistake.subjectId !== subject) return false;
        if (status === 'pending' && mistake.resolved) return false;
        if (status === 'resolved' && !mistake.resolved) return false;
        return true;
      }),
    [app.mistakes, status, subject],
  );

  const toggleResolved = async (mistake: StudyMistake) => {
    const next = {
      ...mistake,
      resolved: !mistake.resolved,
      updatedAt: new Date().toISOString(),
    };
    await app.updateMistake(next);
    app.notify(next.resolved ? t('mistakesMarkedResolved') : t('mistakesMovedPending'), 'success');
  };

  return (
    <div className="page mistakes-page">
      <PageHeader
        eyebrow={t('studyModeEyebrow')}
        title={t('navMistakes')}
        description={t('mistakesDesc')}
        actions={
          <PrimaryButton icon="quiz" onClick={() => app.navigate('review')}>
            {t('mistakesGoReview')}
          </PrimaryButton>
        }
      />

      <section className="mistake-stats">
        <div className="mistake-stat">
          <span className="tone-surface">
            <Icon name="menu_book" size={20} />
          </span>
          <div>
            <strong>{app.mistakes.length}</strong>
            <small>{t('mistakesAll')}</small>
          </div>
        </div>
        <div className="mistake-stat">
          <span className="tone-error">
            <Icon name="error_med" size={20} />
          </span>
          <div>
            <strong>{pendingCount}</strong>
            <small>{t('mistakesPending')}</small>
          </div>
        </div>
        <div className="mistake-stat">
          <span className="tone-primary">
            <Icon name="task_alt" size={20} />
          </span>
          <div>
            <strong>{resolvedCount}</strong>
            <small>{t('mistakesResolved')}</small>
          </div>
        </div>
        <div className="mistake-stat">
          <span className="tone-tertiary">
            <Icon name="school" size={20} />
          </span>
          <div>
            <strong>{counts.size}</strong>
            <small>{t('mistakesSubjectsCount')}</small>
          </div>
        </div>
      </section>

      <div className="mistake-toolbar">
        <div className="mistake-subject-filter" role="group" aria-label={t('mistakesSubjectFilterAria')}>
          <button
            type="button"
            className={`knowledge-filter ${subject === 'all' ? 'is-active' : ''}`.trim()}
            onClick={() => setSubject('all')}
          >
            {t('all')}
            <span>{app.mistakes.length}</span>
          </button>
          {SUBJECTS.filter((item) => counts.get(item.id)).map((item) => (
            <button
              key={item.id}
              type="button"
              className={`knowledge-filter ${subject === item.id ? 'is-active' : ''}`.trim()}
              onClick={() => setSubject(item.id)}
            >
              <Icon name={item.icon} size={16} />
              {item.name}
              <span>{counts.get(item.id) ?? 0}</span>
            </button>
          ))}
        </div>
        <div className="mistake-status-filter" role="group" aria-label={t('mistakesStatusFilterAria')}>
          {(
            [
              ['pending', t('mistakesPending')],
              ['resolved', t('mistakesResolved')],
              ['all', t('all')],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={status === value ? 'is-active' : ''}
              onClick={() => setStatus(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length ? (
        <div className="mistake-list">
          {filtered.map((mistake) => {
            const expanded = openId === mistake.id;
            return (
              <article
                key={mistake.id}
                className={`mistake-card ${mistake.resolved ? 'is-resolved' : ''} ${
                  expanded ? 'is-open' : ''
                }`.trim()}
              >
                <div className="mistake-card-top">
                  <div className="mistake-tags">
                    <span className="review-subject-badge">
                      <Icon name={subjectMeta(mistake.subjectId).icon} size={15} />
                      {subjectMeta(mistake.subjectId).name}
                    </span>
                    <span className="mistake-source">
                      <Icon name={mistake.source === 'photo' ? 'photo_camera' : 'quiz'} size={14} />
                      {mistake.source === 'photo' ? t('mistakesPhotoSource') : t('mistakesReviewSource')}
                    </span>
                    {mistake.resolved ? (
                      <span className="mistake-resolved-badge">
                        <Icon name="check_circle" size={14} filled />
                        {t('mistakesResolved')}
                      </span>
                    ) : null}
                  </div>
                  <span className="mistake-date">{formatDate(mistake.createdAt, false)}</span>
                </div>

                <h3 className="mistake-question">{mistake.question}</h3>
                {mistake.knowledgeTitle ? (
                  <span className="mistake-knowledge-title">
                    <Icon name="menu_book" size={14} />
                    {mistake.knowledgeTitle}
                  </span>
                ) : null}

                {expanded ? (
                  <div className="mistake-detail">
                    {mistake.userAnswer ? (
                      <div className="mistake-user-answer">
                        <span>{t('mistakesLastAnswer')}</span>
                        <p>{mistake.userAnswer}</p>
                      </div>
                    ) : (
                      <div className="mistake-user-answer is-empty">
                        <span>{t('mistakesLastAnswer')}</span>
                        <p>{t('mistakesNoWrittenAnswer')}</p>
                      </div>
                    )}
                    <div className="mistake-answer">
                      <span>
                        <Icon name="menu_book" size={16} />
                        {t('mistakesReferenceAnswer')}
                      </span>
                      <RichText content={mistake.answer} />
                    </div>
                    {mistake.explanation ? (
                      <p className="mistake-explanation">
                        <Icon name="lightbulb" size={15} />
                        {plainMarkdown(mistake.explanation, 260)}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                <div className="mistake-card-actions">
                  <button
                    type="button"
                    className="text-link"
                    onClick={() => setOpenId(expanded ? null : mistake.id)}
                  >
                    <Icon name={expanded ? 'visibility_off' : 'visibility'} size={16} />
                    {expanded ? t('mistakesCollapseAnswer') : t('mistakesViewAnswer')}
                  </button>
                  <div>
                    <SecondaryButton
                      icon={mistake.resolved ? 'undo' : 'check'}
                      onClick={() => void toggleResolved(mistake)}
                    >
                      {mistake.resolved ? t('mistakesBackPending') : t('mistakesMarkResolved')}
                    </SecondaryButton>
                    <button
                      type="button"
                      className="icon-ghost danger-text"
                      aria-label={t('mistakesDeleteAria')}
                      title={t('delete')}
                      onClick={() =>
                        app.requestConfirm({
                          title: t('mistakesDeleteTitle'),
                          message: t('mistakesDeleteDesc'),
                          confirmLabel: t('delete'),
                          danger: true,
                          onConfirm: () => app.deleteMistake(mistake.id),
                        })
                      }
                    >
                      <Icon name="delete" size={19} />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="card">
          <EmptyState
            icon={status === 'resolved' ? 'task_alt' : 'error_med'}
            title={
              app.mistakes.length
                ? status === 'resolved'
                  ? t("mistakesEmptyResolvedTitle")
                  : t("mistakesEmptyFilteredTitle")
                : t("mistakesEmptyTitle")
            }
            description={
              app.mistakes.length
                ? t('mistakesEmptyFilteredDesc')
                : t('mistakesEmptyDesc')
            }
            actionLabel={app.mistakes.length ? undefined : t("mistakesStartReview")}
            onAction={app.mistakes.length ? undefined : () => app.navigate('review')}
            secondaryLabel={app.mistakes.length ? undefined : t("mistakesGoKnowledge")}
            onSecondary={app.mistakes.length ? undefined : () => app.navigate('knowledge')}
          />
        </div>
      )}

      <div className="mistake-tip">
        <Icon name="lightbulb" size={18} />
        <div>
          <strong>{t('mistakesTipTitle')}</strong>
          <p>{t('mistakesTipDesc')}</p>
        </div>
      </div>
    </div>
  );
}
