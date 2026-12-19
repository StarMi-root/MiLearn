import { useMemo, useState } from 'react';
import { SUBJECTS, subjectMeta } from '../constants';
import { useApp } from '../store/AppStore';
import { formatDate } from '../lib/format';
import { plainMarkdown, subjectCounts } from '../lib/study';
import { useTranslation } from '../hooks/useTranslation';
import { BrandFooter } from '../components/AppBar';
import { Icon, PrimaryButton, SecondaryButton } from '../components/Icon';

const SUBJECT_I18N_KEYS: Record<string, string> = {
  chinese: 'subjectChinese',
  math: 'subjectMath',
  english: 'subjectEnglish',
  physics: 'subjectPhysics',
  chemistry: 'subjectChemistry',
  biology: 'subjectBiology',
  history: 'subjectHistory',
  geography: 'subjectGeography',
  politics: 'subjectPolitics',
};

export function StudyHomePage() {
  const app = useApp();
  const { t } = useTranslation();
  const [flashIndex, setFlashIndex] = useState(0);
  const counts = useMemo(() => subjectCounts(app.knowledge), [app.knowledge]);
  const pending = app.mistakes.filter((mistake) => !mistake.resolved);
  const covered = SUBJECTS.filter((subject) => (counts[subject.id] ?? 0) > 0);
  const maxCount = Math.max(1, ...SUBJECTS.map((subject) => counts[subject.id] ?? 0));
  const recentKnowledge = app.knowledge.slice(0, 4);
  const recentMistakes = pending.slice(0, 3);
  const flashcardIndex = app.knowledge.length
    ? ((flashIndex % app.knowledge.length) + app.knowledge.length) % app.knowledge.length
    : 0;
  const flashcard = app.knowledge.length ? app.knowledge[flashcardIndex] : null;
  const subjectName = (id: string) => t(SUBJECT_I18N_KEYS[id] ?? 'subjectChinese');

  const moveFlashcard = (direction: number) => {
    if (!app.knowledge.length) return;
    setFlashIndex((previous) => {
      const next = previous + direction;
      return ((next % app.knowledge.length) + app.knowledge.length) % app.knowledge.length;
    });
  };

  const actions = [
    {
      icon: 'note_add',
      tone: 'primary',
      title: t('addKnowledge'),
      copy: t('manualKnowledgeCopy'),
      onClick: () => app.openKnowledgeEditor(null),
    },
    {
      icon: 'document_scanner',
      tone: 'tertiary',
      title: t('photoOrganize'),
      copy: t('photoKnowledgeCopy'),
      onClick: () => app.openStudyCapture('knowledge'),
    },
    {
      icon: 'quiz',
      tone: 'secondary',
      title: t('review'),
      copy: t('reviewCopy'),
      onClick: () => app.navigate('review'),
    },
    {
      icon: 'photo_camera',
      tone: 'surface',
      title: t('photoSolve'),
      copy: t('photoSolveCopy'),
      onClick: () => app.openStudyCapture('question'),
    },
  ];

  return (
    <div className="page home-page study-home-page">
      <section className="home-hero study-hero">
        <div className="hero-decoration hero-decoration-a" aria-hidden="true" />
        <div className="hero-decoration hero-decoration-b" aria-hidden="true" />
        <div className="hero-copy">
          <span className="hero-eyebrow">
            <Icon name='school' size={15} />
            {t('studyModeEyebrow')}
          </span>
          <h2>{t('knowledgeFlashcards')}</h2>
          <p>
            {flashcard
              ? t('flashcardGuide')
              : t('flashcardEmptyGuide')}
          </p>
          {flashcard ? (
            <div className="study-flashcard-wrap">
              <article className="study-flashcard" key={flashcard.id}>
                <div className="study-flashcard-top">
                  <span className="study-flashcard-subject">
                    <Icon name={subjectMeta(flashcard.subjectId).icon} size={14} />
                    {subjectName(flashcard.subjectId)}
                  </span>
                  <span className="study-flashcard-progress">
                    {flashcardIndex + 1} / {app.knowledge.length}
                  </span>
                </div>
                <strong>{flashcard.title}</strong>
                <p>{plainMarkdown(flashcard.content, 180)}</p>
                <div className="study-flashcard-actions">
                  <button
                    type="button"
                    className="study-flashcard-nav"
                    aria-label={t('flashcardPrevious')}
                    onClick={() => moveFlashcard(-1)}
                  >
                    <Icon name="chevron_left" size={18} />
                  </button>
                  <button
                    type="button"
                    className="text-link"
                    onClick={() => app.openKnowledgeEditor(flashcard)}
                  >
                    {t('openThis')}
                  </button>
                  <button
                    type="button"
                    className="study-flashcard-nav"
                    aria-label={t('flashcardNext')}
                    onClick={() => moveFlashcard(1)}
                  >
                    <Icon name="chevron_right" size={18} />
                  </button>
                </div>
              </article>
              <p className="study-flashcard-hint">{t('flashcardHint')}</p>
            </div>
          ) : (
            <div className="study-flashcard-empty">
              <span className="study-flashcard-empty-icon">
                <Icon name="auto_awesome" size={20} filled />
              </span>
              <span>
                <strong>{t('flashcardEmptyTitle')}</strong>
                {t('flashcardEmptyText')}
              </span>
            </div>
          )}
          <div className="hero-actions">
            <PrimaryButton icon="note_add" onClick={() => app.openKnowledgeEditor(null)}>
              {t('addKnowledge')}
            </PrimaryButton>
            <SecondaryButton icon="document_scanner" onClick={() => app.openStudyCapture('knowledge')}>
              {t('photoOrganize')}
            </SecondaryButton>
          </div>
        </div>
        <div className="hero-visual study-hero-visual">
          <div
            className="study-count-orb"
            style={{
              ['--study-progress' as string]: `${Math.min(360, Math.round((app.knowledge.length / 24) * 360))}deg`,
            }}
          >
            <div className="study-count-orb-inner">
              <span>{t('knowledge')}</span>
              <strong>{app.knowledge.length}</strong>
              <small>
                {covered.length
                  ? `${t('subjectsCovered')}: ${covered.length}`
                  : t('startFromFirst')}
              </small>
            </div>
          </div>
          <div className="hero-chip-row">
            <span className="hero-chip">
              <Icon name="quiz" size={14} />
              {pending.length} {t('pendingReview')}
            </span>
            <span className="hero-chip">
              <Icon name="menu_book" size={14} />
              {app.mistakes.length} {t('mistakeCount')}
            </span>
          </div>
        </div>
      </section>


      <section className="study-metrics" aria-label={t('studyOverview')}>
        <div className="study-metric">
          <span className="study-metric-icon tone-primary">
            <Icon name="menu_book" size={20} />
          </span>
          <div>
            <strong>{app.knowledge.length}</strong>
            <span>{t('knowledgePoints')}</span>
          </div>
        </div>
        <div className="study-metric">
          <span className="study-metric-icon tone-error">
            <Icon name="error_med" size={20} />
          </span>
          <div>
            <strong>{pending.length}</strong>
            <span>{t('pendingMistakes')}</span>
          </div>
        </div>
        <div className="study-metric">
          <span className="study-metric-icon tone-tertiary">
            <Icon name="school" size={20} />
          </span>
          <div>
            <strong>{covered.length}</strong>
            <span>{t('subjectsWithKnowledge')}</span>
          </div>
        </div>
      </section>

      <section className="study-action-grid" aria-label={t('studyQuickActions')}>
        {actions.map((action) => (
          <button
            key={action.title}
            type="button"
            className="study-action-card"
            onClick={action.onClick}
          >
            <span className={`study-action-icon tone-${action.tone}`}>
              <Icon name={action.icon} size={21} />
            </span>
            <strong>{action.title}</strong>
            <span>{action.copy}</span>
            <Icon name="arrow_forward" size={17} className="study-action-arrow" />
          </button>
        ))}
      </section>

      <section className="card study-subject-panel">
        <div className="section-head">
          <div>
            <h2 className="section-title">{t('knowledgeDistribution')}</h2>
            <p className="section-subtitle">{t('distributionSubtitle')}</p>
          </div>
          <button type="button" className="text-link" onClick={() => app.navigate('knowledge')}>
            {t('openKnowledgeBase')}
            <Icon name="arrow_forward" size={15} />
          </button>
        </div>
        <div className="study-subject-grid">
          {SUBJECTS.map((subject) => {
            const count = counts[subject.id] ?? 0;
            return (
              <button
                key={subject.id}
                type="button"
                className={`study-subject-chip ${count ? 'has-content' : ''}`.trim()}
                onClick={() => app.navigate('knowledge', subject.id)}
              >
                <span className="study-subject-name">
                  <Icon name={subject.icon} size={17} />
                  {subjectName(subject.id)}
                </span>
                <span className="study-subject-count">{count}</span>
                <span className="study-subject-bar" aria-hidden="true">
                  <i style={{ width: `${Math.round((count / maxCount) * 100)}%` }} />
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <div className="study-home-grid">
        <section className="card study-recent-panel">
          <div className="section-head">
            <div>
              <h2 className="section-title">{t('recentOrganized')}</h2>
              <p className="section-subtitle">{t('recentOrganizedSubtitle')}</p>
            </div>
            {app.knowledge.length ? (
              <button type="button" className="text-link" onClick={() => app.navigate('knowledge')}>
                {t('all')}
              </button>
            ) : null}
          </div>
          {recentKnowledge.length ? (
            <div className="study-recent-list">
              {recentKnowledge.map((point) => (
                <button
                  key={point.id}
                  type="button"
                  className="study-recent-item"
                  onClick={() => app.openKnowledgeEditor(point)}
                >
                  <span className="study-recent-icon">
                    <Icon name={point.source === 'photo' ? 'document_scanner' : point.source === 'import' ? 'upload_file' : point.source === 'library' ? 'public' : 'edit_note'} size={19} />
                  </span>
                  <span className="study-recent-copy">
                    <strong>{point.title}</strong>
                    <span>
                      {subjectName(point.subjectId)} · {formatDate(point.updatedAt, false)} · {plainMarkdown(point.content, 54)}
                    </span>
                  </span>
                  <Icon name="chevron_right" size={18} />
                </button>
              ))}
            </div>
          ) : (
            <div className="study-inline-empty">
              <Icon name="note_add" size={30} />
              <p>{t('noKnowledgeYet')}</p>
              <PrimaryButton icon="add" onClick={() => app.openKnowledgeEditor(null)}>
                {t('createFirst')}
              </PrimaryButton>
            </div>
          )}
        </section>

        <section className="card study-mistake-preview">
          <div className="section-head">
            <div>
              <h2 className="section-title">{t('reviewToday')}</h2>
              <p className="section-subtitle">{t('reviewTodaySubtitle')}</p>
            </div>
            <button type="button" className="text-link" onClick={() => app.navigate('mistakes')}>
              {t('mistakes')}
            </button>
          </div>
          {recentMistakes.length ? (
            <div className="study-mistake-list">
              {recentMistakes.map((mistake) => (
                <button
                  key={mistake.id}
                  type="button"
                  className="study-mistake-item"
                  onClick={() => app.navigate('mistakes')}
                >
                  <span className="study-mistake-dot" />
                  <span>
                    <strong>{subjectName(mistake.subjectId)}</strong>
                    <p>{plainMarkdown(mistake.question, 72)}</p>
                  </span>
                </button>
              ))}
              <button
                type="button"
                className="study-review-cta"
                onClick={() => app.navigate('review')}
              >
                <Icon name="quiz" size={18} />
                {t('startGroupReview')}
                <Icon name="arrow_forward" size={16} />
              </button>
            </div>
          ) : (
            <div className="study-inline-empty">
              <Icon name="task_alt" size={30} />
              <p>
                {app.knowledge.length
                  ? t('noMistakesWithKnowledge')
                  : t('noMistakesBeforeKnowledge')}
              </p>
              <SecondaryButton
                icon="quiz"
                onClick={() => app.navigate(app.knowledge.length ? 'review' : 'knowledge')}
              >
                {app.knowledge.length ? t('startReview') : t('openKnowledgeBase')}
              </SecondaryButton>
            </div>
          )}
        </section>
      </div>

      <BrandFooter />
    </div>
  );
}