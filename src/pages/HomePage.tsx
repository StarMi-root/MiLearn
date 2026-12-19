import { useMemo, useState } from 'react';
import { SUBJECTS, examStageMeta, inferExamStage } from '../constants';
import {
  analyzeExam,
  buildLocalInsights,
  computeTotal,
  latestAnalysis,
  sortExams,
  totalTrend,
} from '../lib/analysis';
import {
  formatDate,
  formatShortDate,
  greetingForNow,
  percent,
  signed,
  todayLabel,
} from '../lib/format';
import { useApp } from '../store/AppStore';
import type { SubjectId } from '../types';
import { Icon, PrimaryButton, SecondaryButton } from '../components/Icon';
import { LineChart, Sparkline } from '../components/Charts';
import { EmptyState } from '../components/EmptyState';
import { BrandFooter } from '../components/AppBar';
import { materialCategoryMeta } from '../constants';
import { getLanguage, t } from '../lib/i18n';

type TrendFocus = 'total' | SubjectId;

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

function rateDeltaLabel(delta: number | null, suffix = t('percentagePoints')): string {
  if (delta === null) return t('firstRecord');
  const value = Number((delta * 100).toFixed(1));
  if (value === 0) return t('flat');
  return `${value > 0 ? '↑' : '↓'} ${Math.abs(value)} ${suffix}`;
}

export function HomePage() {
  const app = useApp();
  const lang = getLanguage();
  const analysis = latestAnalysis(app.exams, app.settings.selectedExamId);
  const ordered = sortExams(app.exams);
  const [trendFocus, setTrendFocus] = useState<TrendFocus>('total');

  const subjectName = (id: string) => t(SUBJECT_I18N_KEYS[id] ?? 'subjectChinese');

  const subjectOptions = useMemo(() => {
    const ids = new Set<SubjectId>();
    app.exams.forEach((exam) => {
      SUBJECTS.forEach((subject) => {
        if (exam.subjects[subject.id]?.score != null) ids.add(subject.id);
      });
    });
    return [
      { id: 'total' as const, name: t('thisTotal') },
      ...SUBJECTS.filter((s) => ids.has(s.id)).map((s) => ({ id: s.id, name: subjectName(s.id) })),
    ];
  }, [app.exams]);

  const trend = useMemo(() => {
    if (trendFocus === 'total') {
      const points = ordered.map((exam) => {
        const examAnalysis = analyzeExam(exam, app.exams);
        return {
          exam,
          score: examAnalysis.totalScore,
          full: examAnalysis.totalFull,
          rate: examAnalysis.totalRate,
          average:
            examAnalysis.gradeAverageTotal !== null
              ? examAnalysis.gradeAverageTotal / examAnalysis.totalFull
              : null,
          highest:
            examAnalysis.highestTotal !== null
              ? examAnalysis.highestTotal / examAnalysis.totalFull
              : null,
        };
      });
      return {
        labels: points.map((p) => p.exam.name),
        my: points.map((p) => p.rate),
        average: points.map((p) => p.average),
        highest: points.map((p) => p.highest),
        points,
      };
    }
    const points = ordered
      .map((exam) => {
        const data = exam.subjects[trendFocus];
        if (!data || data.score === null) return null;
        return { exam, full: data.fullScore, score: data.score, data };
      })
      .filter((p): p is NonNullable<typeof p> => p !== null);
    return {
      labels: points.map((p) => p.exam.name),
      my: points.map((p) => p.score / p.full),
      average: points.map((p) =>
        p.data.gradeAverage != null ? p.data.gradeAverage / p.full : null,
      ),
      highest: points.map((p) =>
        p.data.highest != null ? p.data.highest / p.full : null,
      ),
      points: points.map((p) => ({
        exam: p.exam,
        score: p.score,
        full: p.full,
        rate: p.score / p.full,
        average: p.data.gradeAverage != null ? p.data.gradeAverage / p.full : null,
        highest: p.data.highest != null ? p.data.highest / p.full : null,
      })),
    };
  }, [ordered, trendFocus, app.exams]);

  const recentExams = [...ordered].reverse().slice(0, 4);
  const recentMaterials = app.materials.slice(0, 3);
  const totalRates = totalTrend(app.exams).map((p) => p.rate);
  const gradeRanks = ordered.map((e) => (e.gradeRank != null ? -e.gradeRank : null));
  const classRanks = ordered.map((e) => (e.classRank != null ? -e.classRank : null));
  const deltaRates = ordered.map((exam) => {
    const a = analyzeExam(exam, app.exams);
    return a.deltaAvgRateTotal;
  });

  const insights = analysis ? buildLocalInsights(analysis) : [];
  const latestMaterials = recentMaterials;

  return (
    <div className="page home-page">
      <section className="home-hero">
        <div className="hero-decoration hero-decoration-a" aria-hidden="true" />
        <div className="hero-decoration hero-decoration-b" aria-hidden="true" />
        <div className="hero-copy">
          <span className="hero-eyebrow">
            <Icon
              name={
                'waving_hand'
              }
              size={15}
              filled={false}
            />
            {greetingForNow(lang)} · {todayLabel()}
          </span>
          <h2>
            {app.settings.studentName
              ? `${app.settings.studentName}，${t('heroKeepProgress')}`
              : t('heroTagline')}
          </h2>
          <p>
            {analysis ? (
              <>
                {t('recentRecordLead')}「{analysis.exam.name}」{t('recentRecordScore')} <strong>{analysis.totalScore}</strong>{t('recentRecordSuffix')}
                {analysis.weaknesses[0]
                  ? <> {t('weaknessPrefix')}{analysis.weaknesses[0].name}{t('weaknessSuffix')}</>
                  : t('keepGoing')}
              </>
            ) : (
              t('homeEmptyDesc')
            )}
          </p>
          <div className="hero-actions">
            {analysis ? (
              <>
                <PrimaryButton
                  icon="monitoring"
                  onClick={() => app.navigate('exam', analysis.exam.id)}
                >
                  {t('viewExam')}
                </PrimaryButton>
                <SecondaryButton
                  icon="auto_awesome"
                  onClick={() =>
                    app.openZomi(
                      `请总结「${analysis.exam.name}」的表现，指出最值得优先提升的地方，并给出三条具体建议。`,
                    )
                  }
                >
                  {t('chatWithZomi')}
                </SecondaryButton>
              </>
            ) : (
              <>
                <PrimaryButton icon="add" onClick={() => app.openExamForm(null)}>
                  {t('addExam')}
                </PrimaryButton>
                <SecondaryButton icon="upload_file" onClick={() => app.openUpload('paper')}>
                  {t('uploadPaper')}
                </SecondaryButton>
              </>
            )}
          </div>
        </div>
        {analysis ? (
          <div className="hero-visual">
            <div
              className="hero-ring"
              style={{ ['--progress' as string]: `${Math.round(analysis.totalRate * 360)}deg` }}
            >
              <div className="hero-ring-inner">
                <span>{t('totalRate')}</span>
                <strong>{percent(analysis.totalRate, 1)}</strong>
                <small>
                  {analysis.exam.gradeRank != null
                    ? `${t('gradeRankShort')} ${analysis.exam.gradeRank}`
                    : analysis.exam.classRank != null
                      ? `${t('classRankShort')} ${analysis.exam.classRank}`
                      : `${analysis.exam.name}`}
                </small>
              </div>
            </div>
            <div className="hero-chip-row">
              <span className="hero-chip">
                <Icon name={analysis.exam.favorite ? 'star' : 'event'} size={14} filled={analysis.exam.favorite} />
                {formatShortDate(analysis.exam.date)}
              </span>
              <span className="hero-chip">
                <Icon name="menu_book" size={14} />
                {analysis.subjects.length} {t('subjectsCount')}
              </span>
            </div>
          </div>
        ) : (
          <div className="hero-visual hero-illustration" aria-hidden="true">
            <div className="hero-float-card">
              <Icon name="show_chart" size={26} />
              <span>{t('trendAtGlance')}</span>
            </div>
            <div className="hero-float-card is-second">
              <Icon name="auto_awesome" size={26} filled />
              <span>{t('zomiReviewsWithYou')}</span>
            </div>
            <div className="hero-big-symbol">
              <Icon name="school" size={92} />
            </div>
          </div>
        )}
      </section>


      {!analysis ? (
        <>
          <section className="onboarding card">
            <div className="onboarding-main">
              <EmptyState
                icon="insights"
                title={t('noExamsYet')}
                description={t('onboardingDesc')}
                actionLabel={t('addExam')}
                onAction={() => app.openExamForm(null)}
                secondaryLabel={t('uploadFirst')}
                onSecondary={() => app.openUpload('paper')}
              />
            </div>
            <div className="onboarding-steps">
              <div className="onboarding-step">
                <span className="step-number">1</span>
                <div>
                  <strong>{t('stepRecord')}</strong>
                  <p>{t('stepRecordDesc')}</p>
                </div>
              </div>
              <div className="onboarding-step">
                <span className="step-number">2</span>
                <div>
                  <strong>{t('stepTrend')}</strong>
                  <p>{t('stepTrendDesc')}</p>
                </div>
              </div>
              <div className="onboarding-step">
                <span className="step-number">3</span>
                <div>
                  <strong>{t('stepReview')}</strong>
                  <p>{t('stepReviewDesc')}</p>
                </div>
              </div>
            </div>
          </section>
          <div className="home-empty-grid">
            <article className="card feature-card">
              <div className="feature-icon tone-tertiary">
                <Icon name="folder_open" size={24} />
              </div>
              <h3>{t('navMaterials')}</h3>
              <p>{t('materialsFeatureDesc')}</p>
              <button type="button" className="text-link" onClick={() => app.navigate('materials')}>
                {t('openMaterials')}
                <Icon name="arrow_forward" size={15} />
              </button>
            </article>
            <article className="card feature-card">
              <div className="feature-icon tone-primary">
                <Icon name="auto_awesome" size={24} filled />
              </div>
              <h3>{t('zomiAssistant')}</h3>
              <p>{t('zomiFeatureDesc')}</p>
              <button type="button" className="text-link" onClick={() => app.openZomi()}>
                {t('startChat')}
                <Icon name="arrow_forward" size={15} />
              </button>
            </article>
          </div>
        </>
      ) : (
        <>
          <section className="kpi-grid" aria-label={t('thisTotal')}>
            <article className="kpi-card tone-primary">
              <div className="kpi-top">
                <span className="kpi-icon">
                  <Icon name="trophy" size={20} filled />
                </span>
                <span className="kpi-delta">
                  {analysis.scoreTrend === null
                    ? t('firstRecord')
                    : rateDeltaLabel(analysis.scoreTrend, t('rateUnit'))}
                </span>
              </div>
              <strong className="kpi-value">
                {analysis.totalScore}
                <small> / {analysis.totalFull}</small>
              </strong>
              <span className="kpi-label">{t('thisTotal')}</span>
              <div className="kpi-spark">
                <Sparkline values={totalRates} color="var(--md-sys-color-primary)" width={96} />
              </div>
            </article>
            <article className="kpi-card tone-secondary">
              <div className="kpi-top">
                <span className="kpi-icon">
                  <Icon name="military_tech" size={20} filled />
                </span>
                <span className="kpi-delta">
                  {analysis.rankTrend === null
                    ? analysis.exam.gradeRank != null
                      ? t('noComparison')
                      : t('notFilled')
                    : analysis.rankTrend === 0
                      ? t('flat')
                      : `${analysis.rankTrend > 0 ? '↑' : '↓'} ${Math.abs(analysis.rankTrend)} ${t('places')}`}
                </span>
              </div>
              <strong className="kpi-value">
                {analysis.exam.gradeRank != null ? `#${analysis.exam.gradeRank}` : '—'}
              </strong>
              <span className="kpi-label">{t('gradeRank')}</span>
              <div className="kpi-spark">
                <Sparkline values={gradeRanks} color="var(--md-sys-color-secondary)" width={96} />
              </div>
            </article>
            <article className="kpi-card tone-tertiary">
              <div className="kpi-top">
                <span className="kpi-icon">
                  <Icon name="groups" size={20} filled />
                </span>
                <span className="kpi-delta">
                  {analysis.classRankTrend === null
                    ? analysis.exam.classRank != null
                      ? t('noComparison')
                      : t('notFilled')
                    : analysis.classRankTrend === 0
                      ? t('flat')
                      : `${analysis.classRankTrend > 0 ? '↑' : '↓'} ${Math.abs(analysis.classRankTrend)} ${t('places')}`}
                </span>
              </div>
              <strong className="kpi-value">
                {analysis.exam.classRank != null ? `#${analysis.exam.classRank}` : '—'}
              </strong>
              <span className="kpi-label">{t('classRank')}</span>
              <div className="kpi-spark">
                <Sparkline values={classRanks} color="var(--md-sys-color-tertiary)" width={96} />
              </div>
            </article>
            <article className="kpi-card tone-surface">
              <div className="kpi-top">
                <span className="kpi-icon">
                  <Icon name="compare_arrows" size={20} />
                </span>
                <span className="kpi-delta">
                  {analysis.deltaAvgRateTotal === null
                    ? t('addGradeAverage')
                    : analysis.deltaAvgRateTotal >= 0
                      ? t('aboveAverage')
                      : t('belowAverage')}
                </span>
              </div>
              <strong className="kpi-value">
                {analysis.deltaAvgTotal !== null
                  ? `${signed(analysis.deltaAvgTotal)}`
                  : percent(analysis.totalRate, 0)}
                <small>{analysis.deltaAvgTotal !== null ? ` ${t('scoreUnit')}` : ` ${t('rateUnit')}`}</small>
              </strong>
              <span className="kpi-label">{t('gapVsAverage')}</span>
              <div className="kpi-spark">
                <Sparkline values={deltaRates} color="var(--md-sys-color-primary)" width={96} />
              </div>
            </article>
          </section>

          <div className="home-grid">
            <article className="card trend-card">
              <div className="card-head">
                <div>
                  <span className="card-eyebrow">{t('trend')}</span>
                  <h3>{t('scoreTrend')}</h3>
                </div>
                <button type="button" className="text-link" onClick={() => app.navigate('analysis')}>
                  {t('fullAnalysis')}
                  <Icon name="arrow_forward" size={15} />
                </button>
              </div>
              <div className="chip-row trend-chip-row" role="tablist" aria-label={t('chooseTrendSubject')}>
                {subjectOptions.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    role="tab"
                    aria-selected={trendFocus === option.id}
                    className={`chip ${trendFocus === option.id ? 'is-selected' : ''}`.trim()}
                    onClick={() => setTrendFocus(option.id as TrendFocus)}
                  >
                    {option.name}
                  </button>
                ))}
              </div>
              <LineChart
                labels={trend.labels}
                series={[
                  { key: 'my', label: t('myRate'), color: 'var(--md-sys-color-primary)', values: trend.my, area: true },
                  { key: 'avg', label: t('gradeAverage'), color: 'var(--md-sys-color-tertiary)', values: trend.average, dashed: true },
                  { key: 'highest', label: t('gradeHighest'), color: 'var(--md-sys-color-outline)', values: trend.highest, dashed: true },
                ]}
                height={272}
                yDomain={[0, 1]}
                ariaLabel={`${trendFocus === 'total' ? t('thisTotal') : subjectName(trendFocus)} ${t('scoreTrend')}`}
                emptyHint={t('trendEmptyHint')}
              />
              <div className="trend-footnote">
                <Icon name="info" size={15} />
                <span>{t('trendFootnote')}</span>
              </div>
            </article>

            <article className="card zomi-insight-card">
              <div className="card-head">
                <div className="zomi-card-title">
                  <span className="zomi-mini-orb">
                    <Icon name="auto_awesome" size={18} filled />
                  </span>
                  <div>
                    <span className="card-eyebrow">{t('zomiInsight')}</span>
                    <h3>{t('whatThisExamMeans')}</h3>
                  </div>
                </div>
              </div>
              <ul className="insight-list">
                {insights.slice(0, 3).map((insight, index) => (
                  <li key={index}>
                    <span className="insight-index">{String(index + 1).padStart(2, '0')}</span>
                    <p>{insight}</p>
                  </li>
                ))}
              </ul>
              <PrimaryButton
                icon="chat_bubble"
                className="insight-action"
                onClick={() =>
                  app.openZomi(
                    `请结合「${analysis.exam.name}」的成绩，帮我分析下一步最应该做什么，并给出具体安排。`,
                  )
                }
              >
                {t('chatDeeply')}
              </PrimaryButton>
            </article>

            <article className="card strengths-card">
              <div className="card-head">
                <div>
                  <span className="card-eyebrow">{t('strengthsWeaknesses')}</span>
                  <h3>{t('focusWhereItMatters')}</h3>
                </div>
                <button type="button" className="text-link" onClick={() => app.navigate('analysis')}>
                  {t('details')}
                  <Icon name="arrow_forward" size={15} />
                </button>
              </div>
              <div className="strength-groups">
                <div>
                  <div className="strength-label is-positive">
                    <Icon name="trending_up" size={17} />
                    {t('strongSubjects')}
                  </div>
                  {analysis.strengths.length ? (
                    analysis.strengths.map((subject) => (
                      <div className="strength-row" key={subject.id}>
                        <span className="strength-badge tone-primary">{subject.name.slice(0, 1)}</span>
                        <div className="strength-text">
                          <strong>{subject.name}</strong>
                          <span>
                            {subject.score} / {subject.fullScore}
                            {subject.deltaAvg !== null ? ` · ${t('aboveAverage')} ${signed(subject.deltaAvg)}` : ''}
                          </span>
                        </div>
                        <span className="strength-rate">{percent(subject.rate, 0)}</span>
                      </div>
                    ))
                  ) : (
                    <p className="muted-copy">{t('noStrengths')}</p>
                  )}
                </div>
                <div>
                  <div className="strength-label is-negative">
                    <Icon name="trending_down" size={17} />
                    {t('improve')}
                  </div>
                  {analysis.weaknesses.length ? (
                    analysis.weaknesses.map((subject) => (
                      <div className="strength-row" key={subject.id}>
                        <span className="strength-badge tone-error">{subject.name.slice(0, 1)}</span>
                        <div className="strength-text">
                          <strong>{subject.name}</strong>
                          <span>
                            {subject.score} / {subject.fullScore}
                            {subject.deltaAvg !== null
                              ? ` · ${t('belowAverage')} ${signed(Math.abs(subject.deltaAvg))}`
                              : ''}
                          </span>
                        </div>
                        <span className="strength-rate is-low">{percent(subject.rate, 0)}</span>
                      </div>
                    ))
                  ) : (
                    <p className="muted-copy">{t('noWeaknesses')}</p>
                  )}
                </div>
              </div>
              {analysis.weaknesses[0] ? (
                <button
                  type="button"
                  className="strength-cta"
                  onClick={() =>
                    app.openZomi(`${analysis.weaknesses[0].name}比较薄弱，帮我制定一个可执行的提升计划。`)
                  }
                >
                  <Icon name="auto_awesome" size={18} />
                  {t('makePlanPrefix')}{analysis.weaknesses[0].name}{t('makePlanSuffix')}
                  <Icon name="arrow_forward" size={16} />
                </button>
              ) : null}
            </article>

            <article className="card subjects-card">
              <div className="card-head">
                <div>
                  <span className="card-eyebrow">{t('subjectPerformance')}</span>
                  <h3>{t('subjectRates')}</h3>
                </div>
                <span className="card-note">{t('markerIsAverage')}</span>
              </div>
              <div className="subject-list">
                {analysis.subjects.map((subject) => {
                  const isWeak = subject.deltaAvgRate !== null && subject.deltaAvgRate < -0.02;
                  return (
                    <button
                      type="button"
                      className="subject-line"
                      key={subject.id}
                      onClick={() => app.navigate('analysis')}
                    >
                      <span className="subject-name">
                        <Icon name={SUBJECTS.find((s) => s.id === subject.id)?.icon ?? 'subject'} size={18} />
                        {subject.name}
                      </span>
                      <span className="subject-bar-wrap">
                        <span className="subject-bar">
                          <span
                            className={`subject-bar-fill ${isWeak ? 'is-low' : ''}`.trim()}
                            style={{ width: `${Math.min(100, subject.rate * 100)}%` }}
                          />
                          {subject.gradeAverage !== null ? (
                            <span
                              className="subject-bar-marker"
                              style={{
                                left: `${Math.min(100, Math.max(0, (subject.gradeAverage / subject.fullScore) * 100))}%`,
                              }}
                            />
                          ) : null}
                        </span>
                      </span>
                      <span className="subject-score">
                        {subject.score}
                        <small> / {subject.fullScore}</small>
                      </span>
                      <span className={`subject-delta ${isWeak ? 'is-low' : ''}`.trim()}>
                        {subject.deltaAvg !== null ? signed(subject.deltaAvg) : percent(subject.rate, 0)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </article>

            <article className="card recent-card">
              <div className="card-head">
                <div>
                  <span className="card-eyebrow">{t('examArchive')}</span>
                  <h3>{t('recentRecords')}</h3>
                </div>
                <button type="button" className="text-link" onClick={() => app.openExamForm(null)}>
                  <Icon name="add" size={16} />
                  {t('add')}
                </button>
              </div>
              <div className="recent-list">
                {recentExams.map((exam, index) => {
                  const total = computeTotal(exam);
                  const prev = recentExams[index + 1];
                  const prevTotal = prev ? computeTotal(prev) : null;
                  const delta = prevTotal ? total.rate - prevTotal.rate : null;
                  return (
                    <button
                      type="button"
                      key={exam.id}
                      className="recent-row"
                      onClick={() => void app.selectExam(exam.id, true)}
                    >
                      <span className="recent-date">
                        <strong>{formatShortDate(exam.date)}</strong>
                        <small>{exam.date.slice(0, 4)}</small>
                      </span>
                      <span className="recent-main">
                        <strong>{exam.name}</strong>
                        <span>
                          {examStageMeta(inferExamStage(exam)).label} ·{' '}
                          {exam.gradeRank != null ? `${t('gradeRankShort')} ${exam.gradeRank}` : t('rankNotFilled')}
                          {exam.classRank != null ? ` · ${t('classRankShort')} ${exam.classRank}` : ''}
                        </span>
                      </span>
                      <span className="recent-score">
                        {total.score}
                        <small>/{total.full}</small>
                      </span>
                      <span className={`recent-delta ${delta !== null && delta < 0 ? 'is-down' : ''}`.trim()}>
                        {delta === null ? t('firstRecord') : `${delta >= 0 ? '+' : ''}${(delta * 100).toFixed(1)}%`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </article>

            <article className="card materials-mini-card">
              <div className="card-head">
                <div>
                  <span className="card-eyebrow">{t('navMaterials')}</span>
                  <h3>{t('recentUploads')}</h3>
                </div>
                <button type="button" className="text-link" onClick={() => app.openUpload('study')}>
                  <Icon name="upload" size={16} />
                  {t('upload')}
                </button>
              </div>
              {latestMaterials.length ? (
                <div className="mini-material-list">
                  {latestMaterials.map((material) => {
                    const category = materialCategoryMeta(material.category);
                    return (
                      <button
                        type="button"
                        key={material.id}
                        className="mini-material"
                        onClick={() => app.previewMaterial(material.id)}
                      >
                        <span className="mini-material-icon">
                          <Icon name={category.icon} size={19} />
                        </span>
                        <span className="mini-material-text">
                          <strong>{material.name}</strong>
                          <span>
                            {category.short} · {formatDate(material.createdAt, false)}
                          </span>
                        </span>
                        <Icon name="chevron_right" size={17} />
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="mini-empty">
                  <Icon name="folder_open" size={26} />
                  <p>{t('materialsEmptyDesc')}</p>
                  <SecondaryButton icon="upload_file" onClick={() => app.openUpload('paper')}>
                    {t('uploadFirstMaterial')}
                  </SecondaryButton>
                </div>
              )}
            </article>
          </div>
        </>
      )}

      <BrandFooter />
      {!app.exams.length ? (
        <button type="button" className="floating-zomi-tip" onClick={() => app.openZomi()}>
          <Icon name="auto_awesome" size={16} filled />
          {t('askHowToUse')}
        </button>
      ) : null}
    </div>
  );
}