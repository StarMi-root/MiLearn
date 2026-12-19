import { useMemo, useState } from 'react';
import { SUBJECTS, subjectMeta } from '../constants';
import { useApp } from '../store/AppStore';
import type { QuizQuestion, SubjectId } from '../types';
import { isOnlineAiReady, requestQuizQuestions } from '../lib/ai';
import { buildLocalQuiz } from '../lib/study';
import { uid } from '../lib/format';
import { EmptyState, PageHeader } from '../components/EmptyState';
import { Field } from '../components/Field';
import { Icon, PrimaryButton, SecondaryButton } from '../components/Icon';
import { RichText } from '../components/RichText';
import { useTranslation } from '../hooks/useTranslation';

type Phase = 'setup' | 'quiz' | 'done';

export function ReviewPage() {
  const app = useApp();
  const { t } = useTranslation();
  const [subject, setSubject] = useState<SubjectId | 'all'>('all');
  const [count, setCount] = useState(5);
  const [phase, setPhase] = useState<Phase>('setup');
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [stats, setStats] = useState({ correct: 0, wrong: 0 });
  const [generating, setGenerating] = useState(false);
  const [engine, setEngine] = useState<'ai' | 'local'>('local');
  const [notice, setNotice] = useState('');
  const online = isOnlineAiReady(app.settings, Boolean(app.account.user));

  const counts = useMemo(() => {
    const map = new Map<SubjectId, number>();
    for (const point of app.knowledge) {
      map.set(point.subjectId, (map.get(point.subjectId) ?? 0) + 1);
    }
    return map;
  }, [app.knowledge]);

  const points = useMemo(
    () =>
      app.knowledge.filter((point) => subject === 'all' || point.subjectId === subject),
    [app.knowledge, subject],
  );

  const current = questions[index] ?? null;
  const selectedSubjectName = subject === 'all' ? t('reviewAllSubjects') : subjectMeta(subject).name;

  const start = async () => {
    if (!points.length || generating) return;
    setGenerating(true);
    setNotice('');
    let nextQuestions: QuizQuestion[] = [];
    let nextEngine: 'ai' | 'local' = 'local';
    if (online) {
      try {
        nextQuestions = await requestQuizQuestions(app.settings, points, count);
        nextEngine = 'ai';
      } catch (error) {
        nextQuestions = buildLocalQuiz(points, count);
        setNotice(
          `${t('reviewAiFallbackPrefix')}${
            error instanceof Error ? error.message : t('pleaseTryLater')
          }`,
        );
        nextEngine = 'local';
      }
    } else {
      await new Promise((resolve) => window.setTimeout(resolve, 300));
      nextQuestions = buildLocalQuiz(points, count);
    }
    if (!nextQuestions.length) {
      setNotice(t('reviewNotEnoughContent'));
      setGenerating(false);
      return;
    }
    setQuestions(nextQuestions);
    setEngine(nextEngine);
    setIndex(0);
    setAnswer('');
    setRevealed(false);
    setStats({ correct: 0, wrong: 0 });
    setPhase('quiz');
    setGenerating(false);
  };

  const saveWrong = async (question: QuizQuestion, userAnswer: string) => {
    const now = new Date().toISOString();
    await app.addMistake({
      id: uid('mistake'),
      subjectId: question.subjectId,
      knowledgePointId: question.knowledgePointId,
      knowledgeTitle: question.knowledgeTitle,
      question: question.prompt,
      answer: question.answer,
      userAnswer: userAnswer.trim() || undefined,
      explanation: question.explanation,
      source: 'quiz',
      resolved: false,
      createdAt: now,
      updatedAt: now,
    });
  };

  const finishQuestion = async (correct: boolean) => {
    if (!current) return;
    const nextStats = {
      correct: stats.correct + (correct ? 1 : 0),
      wrong: stats.wrong + (correct ? 0 : 1),
    };
    if (!correct) {
      await saveWrong(current, answer);
    }
    setStats(nextStats);
    if (index + 1 >= questions.length) {
      setPhase('done');
      return;
    }
    setIndex((value) => value + 1);
    setAnswer('');
    setRevealed(false);
  };

  const restart = () => {
    setPhase('setup');
    setQuestions([]);
    setIndex(0);
    setAnswer('');
    setRevealed(false);
    setStats({ correct: 0, wrong: 0 });
    setNotice('');
  };

  if (!app.knowledge.length) {
    return (
      <div className="page review-page">
        <PageHeader
          eyebrow={t('studyModeEyebrow')}
          title={t('navReview')}
          description={t('reviewDesc')}
        />
        <div className="card">
          <EmptyState
            icon="menu_book"
            title={t('noReviewYet')}
            description={t('reviewNoKnowledgeDesc')}
            actionLabel={t('reviewGoKnowledge')}
            onAction={() => app.openKnowledgeEditor(null)}
            secondaryLabel={t('photoOrganize')}
            onSecondary={() => app.openStudyCapture('knowledge')}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="page review-page">
      <PageHeader
        eyebrow={t('studyModeEyebrow')}
        title={t("navReview")}
        description={t('reviewDesc')}
        actions={
          phase !== 'setup' ? (
            <SecondaryButton icon="restart_alt" onClick={restart}>
              {t('reviewReset')}
            </SecondaryButton>
          ) : undefined
        }
      />

      {phase === 'setup' ? (
        <section className="card review-setup">
          <div className="review-setup-head">
            <span className="review-setup-icon tone-primary">
              <Icon name="quiz" size={26} />
            </span>
            <div>
              <h2>{t('reviewGenerateTitle')}</h2>
              <p>
                {online
                  ? t('reviewOnlineInfo')
                  : t('reviewLocalInfo')}
              </p>
            </div>
          </div>

          <div className="review-config-block">
            <div className="review-config-head">
              <strong>{t('reviewChooseSubject')}</strong>
              <span>{selectedSubjectName} · {points.length} {t('reviewPointsCount')}</span>
            </div>
            <div className="review-subject-grid">
              <button
                type="button"
                className={`review-subject-option ${subject === 'all' ? 'is-selected' : ''}`.trim()}
                onClick={() => setSubject('all')}
              >
                <Icon name="select_all" size={18} />
                <span>{t("reviewAll")}</span>
                <strong>{app.knowledge.length}</strong>
              </button>
              {SUBJECTS.filter((item) => counts.get(item.id)).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`review-subject-option ${subject === item.id ? 'is-selected' : ''}`.trim()}
                  onClick={() => setSubject(item.id)}
                >
                  <Icon name={item.icon} size={18} />
                  <span>{item.name}</span>
                  <strong>{counts.get(item.id) ?? 0}</strong>
                </button>
              ))}
            </div>
          </div>

          <div className="review-config-block">
            <div className="review-config-head">
              <strong>{t('reviewCountTitle')}</strong>
              <span>{t('reviewCountHint')}</span>
            </div>
            <div className="review-count-row">
              {[3, 5, 10].map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`review-count-option ${count === value ? 'is-selected' : ''}`.trim()}
                  onClick={() => setCount(value)}
                >
                  {value} {t("reviewQuestionsUnit")}
                </button>
              ))}
            </div>
          </div>

          {notice ? (
            <div className="review-notice" role="status">
              <Icon name="info" size={17} />
              {notice}
            </div>
          ) : null}

          <div className="review-start-row">
            <div className="review-engine-note">
              <Icon name={online ? 'auto_awesome' : 'memory'} size={17} />
              {online ? t('reviewOnlineEngine') : t('reviewLocalEngine')}
              <span>·</span>
              {t('reviewAnswerHint')}
            </div>
            <PrimaryButton
              icon={online ? 'auto_awesome' : 'play_arrow'}
              onClick={() => void start()}
              disabled={!points.length || generating}
            >
              {generating ? t('reviewGenerating') : `${t('reviewStart')} ${count} ${t('reviewQuestionsUnit')}`}
            </PrimaryButton>
          </div>
        </section>
      ) : null}

      {phase === 'quiz' && current ? (
        <section className="card review-quiz-card">
          <div className="review-quiz-head">
            <div className="review-progress-copy">
              <span className="review-progress-label">
                {t("reviewQuestionNo")} {index + 1} / {questions.length} {t("reviewQuestionUnit")}
              </span>
              <span className={`review-engine-badge ${engine === 'ai' ? 'is-ai' : ''}`.trim()}>
                <Icon name={engine === 'ai' ? 'auto_awesome' : 'memory'} size={14} />
                {engine === 'ai' ? t('reviewOnlineEngine') : t('reviewLocalEngine')}
              </span>
            </div>
            <div className="review-progress-track" aria-hidden="true">
              <span style={{ width: `${((index + (revealed ? 1 : 0)) / questions.length) * 100}%` }} />
            </div>
          </div>

          <div className="review-question-meta">
            <span className="review-subject-badge">
              <Icon name={subjectMeta(current.subjectId).icon} size={15} />
              {subjectMeta(current.subjectId).name}
            </span>
            <span>{current.knowledgeTitle}</span>
          </div>
          <h2 className="review-question">{current.prompt}</h2>

          <Field
            className="review-answer-field"
            label={t('reviewWriteAnswer')}
            value={answer}
            onChange={setAnswer}
            type="textarea"
            rows={4}
            placeholder={t('reviewAnswerPlaceholder')}
            supportingText={t('reviewAnswerSupport')}
            disabled={revealed}
          />

          {!revealed ? (
            <div className="review-reveal-row">
              <SecondaryButton icon="visibility" onClick={() => setRevealed(true)}>
                {t('reviewRevealAnswer')}
              </SecondaryButton>
              <span className="review-reveal-hint">{t("reviewRevealHint")}</span>
            </div>
          ) : (
            <>
              <div className="review-reference">
                <div className="review-reference-head">
                  <span>
                    <Icon name="menu_book" size={17} />
                    {t('reviewReferenceAnswer')}
                  </span>
                  {current.explanation ? <span>{current.explanation}</span> : null}
                </div>
                <div className="review-reference-body">
                  <RichText content={current.answer} />
                </div>
              </div>
              {answer.trim() ? (
                <div className="review-user-answer">
                  <span>{t("reviewYourAnswer")}</span>
                  <p>{answer.trim()}</p>
                </div>
              ) : null}
              <div className="review-self-check">
                <div>
                  <strong>{t("reviewRememberPrompt")}</strong>
                  <p>{t("reviewRememberDesc")}</p>
                </div>
                <div className="review-self-actions">
                  <SecondaryButton icon="error_med" onClick={() => void finishQuestion(false)}>
                    {t('reviewForgot')}
                  </SecondaryButton>
                  <PrimaryButton icon="check" onClick={() => void finishQuestion(true)}>
                    {index + 1 >= questions.length ? t('reviewDone') : t('reviewNext')}
                  </PrimaryButton>
                </div>
              </div>
            </>
          )}

          {notice ? (
            <div className="review-notice" role="status">
              <Icon name="info" size={17} />
              {notice}
            </div>
          ) : null}
        </section>
      ) : null}

      {phase === 'done' ? (
        <section className="card review-done">
          <div className="review-done-orb">
            <Icon name={stats.wrong ? 'school' : 'celebration'} size={38} filled />
          </div>
          <span className="section-eyebrow">{t("reviewCompleteEyebrow")}</span>
          <h2>{stats.wrong ? t('reviewCompleteWrongTitle') : t('reviewCompleteGoodTitle')}</h2>
          <p>
            {t('reviewCompleteSummaryPrefix')} {questions.length} {t('reviewQuestionsUnit')}, {stats.correct} {t('reviewRemembered')}, {stats.wrong} {t('reviewForgot')}.
            {stats.wrong ? ` ${stats.wrong} ${t('reviewCompleteSummaryWrong')}` : ` ${t('mistakesNoNewContent')}`}
          </p>
          <div className="review-done-stats">
            <span>
              <strong>{stats.correct}</strong>
              <small>{t("reviewRemembered")}</small>
            </span>
            <span>
              <strong>{stats.wrong}</strong>
              <small>{t("navMistakes")}</small>
            </span>
            <span>
              <strong>{questions.length}</strong>
              <small>{t("reviewSetCountLabel")}</small>
            </span>
          </div>
          <div className="review-done-actions">
            <SecondaryButton icon="menu_book" onClick={() => app.navigate('knowledge')}>
              {t('reviewBackKnowledge')}
            </SecondaryButton>
            <SecondaryButton icon="error_med" onClick={() => app.navigate('mistakes')}>
              {t('reviewOpenMistakes')}
            </SecondaryButton>
            <PrimaryButton icon="replay" onClick={restart}>
              {t('reviewAgain')}
            </PrimaryButton>
          </div>
        </section>
      ) : null}
    </div>
  );
}
