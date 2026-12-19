import { useMemo, useState } from 'react';
import { SUBJECTS, subjectMeta } from '../constants';
import {
  analyzeExam,
  computeTotal,
  latestAnalysis,
  sortExams,
} from '../lib/analysis';
import { formatDate, formatShortDate, percent, signed } from '../lib/format';
import { useApp } from '../store/AppStore';
import type { SubjectId } from '../types';
import { Icon, PrimaryButton, SecondaryButton } from '../components/Icon';
import { LineChart, CompareBar } from '../components/Charts';
import { LearningOverview } from '../components/LearningOverview';
import { EmptyState, PageHeader, SectionHead } from '../components/EmptyState';
import { useTranslation } from '../hooks/useTranslation';
import { t } from '../lib/i18n';
import { trendText } from '../lib/trendText';

type Focus = 'total' | SubjectId;

interface TrendSeries {
  labels: string[];
  my: (number | null)[];
  average: (number | null)[];
  highest: (number | null)[];
}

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

export function AnalysisPage() {
  const app = useApp();
  const { t } = useTranslation();
  const analyses = useMemo(
    () => sortExams(app.exams).map((exam) => analyzeExam(exam, app.exams)),
    [app.exams],
  );
  const latest = latestAnalysis(app.exams, app.settings.selectedExamId);
  const [focus, setFocus] = useState<Focus>('total');
  const [range, setRange] = useState<'5' | 'all'>('5');

  const availableSubjects = useMemo(() => {
    const ids = new Set<SubjectId>();
    app.exams.forEach((exam) => {
      SUBJECTS.forEach((subject) => {
        if (exam.subjects[subject.id]?.score != null) ids.add(subject.id);
      });
    });
    return SUBJECTS.filter((subject) => ids.has(subject.id));
  }, [app.exams]);

  const rangedAnalyses = range === 'all' ? analyses : analyses.slice(-5);

  const trend = useMemo<TrendSeries>(() => {
    if (focus === 'total') {
      return {
        labels: rangedAnalyses.map((a) => a.exam.name),
        my: rangedAnalyses.map((a) => a.totalRate),
        average: rangedAnalyses.map((a) =>
          a.gradeAverageTotal !== null ? a.gradeAverageTotal / a.totalFull : null,
        ),
        highest: rangedAnalyses.map((a) =>
          a.highestTotal !== null ? a.highestTotal / a.totalFull : null,
        ),
      };
    }
    const points = rangedAnalyses
      .map((a) => {
        const data = a.exam.subjects[focus];
        if (!data || data.score === null) return null;
        const full = data.fullScore || subjectMeta(focus).defaultFull;
        return {
          label: a.exam.name,
          my: data.score / full,
          average: data.gradeAverage != null ? data.gradeAverage / full : null,
          highest: data.highest != null ? data.highest / full : null,
        };
      })
      .filter((p): p is NonNullable<typeof p> => p !== null);
    return {
      labels: points.map((p) => p.label),
      my: points.map((p) => p.my),
      average: points.map((p) => p.average),
      highest: points.map((p) => p.highest),
    };
  }, [focus, rangedAnalyses]);

  const rankChart = useMemo(() => {
    const gradeValues = rangedAnalyses.map((a) => a.exam.gradeRank ?? null);
    const classValues = rangedAnalyses.map((a) => a.exam.classRank ?? null);
    return {
      labels: rangedAnalyses.map((a) => a.exam.name),
      gradeValues,
      classValues,
      hasAny: [...gradeValues, ...classValues].some((v) => v !== null),
    };
  }, [rangedAnalyses]);

  const subjectName = (id: string) => t(SUBJECT_I18N_KEYS[id] ?? 'subjectChinese');
  const focusName = focus === 'total' ? t('thisTotal') : subjectName(focus);
  const overallAverageRate =
    latest && latest.subjects.length
      ? latest.subjects.reduce((sum, s) => sum + s.rate, 0) / latest.subjects.length
      : null;

  const strongest = latest?.strengths[0] ?? null;
  const weakest = latest?.weaknesses[0] ?? null;

  if (!app.exams.length) {
    return (
      <div className="page analysis-page">
        <PageHeader
          eyebrow={t('analysisEyebrow')}
          title={t('analysisTitle')}
          description={t('analysisDesc')}
        />
        <article className="card">
          <EmptyState
            icon="monitoring"
            title={t('analysisNoExamTitle')}
            description={t('analysisNoExamDesc')}
            actionLabel={t('analysisNoExamAction')}
            onAction={() => app.openExamForm(null)}
            secondaryLabel={t('analysisNoExamSecondary')}
            onSecondary={() => app.openZomi()}
          />
        </article>
      </div>
    );
  }

  return (
    <div className="page analysis-page">
      <PageHeader
        eyebrow={t('analysisEyebrow')}
        title={t('analysisTitle')}
        description={t('analysisDesc')}
        actions={
          <>
            <SecondaryButton icon="auto_awesome" onClick={() => app.openZomi()}>
              {t('analysisAskZomi')}
            </SecondaryButton>
            <PrimaryButton icon="add" onClick={() => app.openExamForm(null)}>
              {t('analysisRecordExam')}
            </PrimaryButton>
          </>
        }
      />

      <LearningOverview exams={app.exams} />

      <div className="analysis-detail-head">
        <SectionHead
          eyebrow={t('analysisDetailEyebrow')}
          title={t('analysisDetailTitle')}
          description={t('analysisDetailDesc')}
        />
      </div>

      <div className="analysis-toolbar">
        <div className="chip-row" role="tablist" aria-label={t('analysisSubjectsLabel')}>
          <button
            type="button"
            role="tab"
            aria-selected={focus === 'total'}
            className={`chip ${focus === 'total' ? 'is-selected' : ''}`.trim()}
            onClick={() => setFocus('total')}
          >
            {t('analysisTotalLabel')}
          </button>
          {availableSubjects.map((subject) => (
            <button
              key={subject.id}
              type="button"
              role="tab"
              aria-selected={focus === subject.id}
              className={`chip ${focus === subject.id ? 'is-selected' : ''}`.trim()}
              onClick={() => setFocus(subject.id)}
            >
              {subjectName(subject.id)}
            </button>
          ))}
        </div>
        <div className="segmented-control" role="group" aria-label={t('analysisRangeAll')}>
          <button
            type="button"
            className={range === '5' ? 'is-selected' : ''}
            onClick={() => setRange('5')}
          >
            {t('analysisRange5')}
          </button>
          <button
            type="button"
            className={range === 'all' ? 'is-selected' : ''}
            onClick={() => setRange('all')}
          >
            {t('analysisRangeAll')}
          </button>
        </div>
      </div>

      {latest ? (
        <section className="analysis-summary">
          <article className="summary-card card">
            <div className="summary-icon tone-primary">
              <Icon name="ssid_chart" size={21} />
            </div>
            <div>
              <span>
                {latest.exam.name} · {t('analysisTotalLabel')}
              </span>
              <strong>
                {latest.totalScore}
                <small> / {latest.totalFull}</small>
              </strong>
              <p>
                {latest.deltaAvgTotal !== null
                  ? `${latest.deltaAvgTotal >= 0 ? t('analysisVsAverage') : t('analysisImproveGap')} ${Math.abs(
                      Number(latest.deltaAvgTotal.toFixed(1)),
                    )} ${t('scoreUnit')}`
                  : `${percent(latest.totalRate, 1)} ${t('rateUnit')}`}
              </p>
            </div>
          </article>
          <article className="summary-card card">
            <div className="summary-icon tone-secondary">
              <Icon name="rank" size={21} />
            </div>
            <div>
              <span>{t('analysisRankLabel')}</span>
              <strong>
                {latest.exam.gradeRank != null
                  ? `${t('analysisRankOrdinal')} ${latest.exam.gradeRank}`
                  : t('analysisRankUnfilled')}
              </strong>
              <p>
                {t('analysisGradeLabel')}
                {latest.exam.classRank != null
                  ? ` · ${t('analysisClassRankLabel')} ${latest.exam.classRank}`
                  : ''}
              </p>
            </div>
          </article>
          <article className="summary-card card">
            <div className="summary-icon tone-tertiary">
              <Icon name="local_fire_department" size={21} filled />
            </div>
            <div>
              <span>{t('analysisStrengthsLabel')}</span>
              <strong>{strongest ? strongest.name : t('analysisStrengthsEmpty')}</strong>
              <p>
                {strongest
                  ? `${strongest.score} ${t('scoreUnit')} · ${percent(strongest.rate, 0)} ${t('rateUnit')}`
                  : t('analysisStrengthsHint')}
              </p>
            </div>
          </article>
          <article className="summary-card card">
            <div className="summary-icon tone-surface">
              <Icon name="flag" size={21} />
            </div>
            <div>
              <span>{t('analysisImproveLabel')}</span>
              <strong>{weakest ? weakest.name : t('analysisImproveEmpty')}</strong>
              <p>
                {weakest?.deltaAvg != null
                  ? `${t('analysisImproveGap')} ${signed(weakest.deltaAvg)} ${t('scoreUnit')}`
                  : weakest
                    ? `${percent(weakest.rate, 0)} ${t('rateUnit')}`
                    : `${t('analysisOverallRate')} ${percent(overallAverageRate, 0)}`}
              </p>
            </div>
          </article>
        </section>
      ) : null}

      <div className="analysis-charts">
        <article className="card chart-card">
          <div className="card-head">
            <div>
              <span className="card-eyebrow">{t('analysisTrendEyebrow')}</span>
              <h3>
                {focusName} · {t('analysisTrendTitleSuffix')}
              </h3>
            </div>
            <span className="card-note">
              {t('analysisTrendCountPrefix')} {trend.labels.length} {t('analysisTrendCountUnit')}
            </span>
          </div>
          <LineChart
            labels={trend.labels}
            series={[
              {
                key: 'my',
                label: t('analysisSeriesMyRate'),
                color: 'var(--md-sys-color-primary)',
                values: trend.my,
                area: true,
              },
              {
                key: 'avg',
                label: t('analysisSeriesGradeAverage'),
                color: 'var(--md-sys-color-tertiary)',
                values: trend.average,
                dashed: true,
              },
              {
                key: 'highest',
                label: t('analysisSeriesGradeHighest'),
                color: 'var(--md-sys-color-outline)',
                values: trend.highest,
                dashed: true,
              },
            ]}
            height={300}
            yDomain={[0, 1]}
            ariaLabel={`${focusName}${t('analysisTrendAriaSuffix')}`}
            emptyTitle={`${t('analysisTrendEmptyPrefix')}${focusName}${t('analysisTrendEmptySuffix')}`}
            emptyHint={t('analysisTrendEmptyHint')}
          />
          <p className="chart-caption">
            <Icon name="lightbulb" size={15} />
            {t('analysisTrendCaption')}
          </p>
        </article>

        <article className="card chart-card">
          <div className="card-head">
            <div>
              <span className="card-eyebrow">{t('analysisRankEyebrow')}</span>
              <h3>{t('analysisRankTitle')}</h3>
            </div>
            <span className="card-note">{t('analysisRankNote')}</span>
          </div>
          {rankChart.hasAny ? (
            <LineChart
              labels={rankChart.labels}
              series={[
                {
                  key: 'grade',
                  label: t('analysisDiagGradeRank'),
                  color: 'var(--md-sys-color-primary)',
                  values: rankChart.gradeValues,
                },
                {
                  key: 'class',
                  label: t('analysisDiagClassRank'),
                  color: 'var(--md-sys-color-tertiary)',
                  values: rankChart.classValues,
                  dashed: true,
                },
              ]}
              height={300}
              lowerIsBetter
              formatValue={(value) => `${t('analysisRankOrdinal')}${Math.round(value)}`}
              formatTooltip={(value) => `${t('analysisRankOrdinal')}${Math.round(value)}`}
              ariaLabel={t('analysisRankAria')}
              emptyTitle={t('analysisRankNoData')}
              emptyHint={t('analysisRankEmptyHint')}
            />
          ) : (
            <div className="chart-empty" style={{ minHeight: 260 }}>
              <div className="chart-empty-icon">
                <Icon name="tag" size={30} />
              </div>
              <strong>{t('analysisRankNoData')}</strong>
              <p>{t('analysisRankEmptyHint')}</p>
              <SecondaryButton icon="edit" onClick={() => app.openExamForm(latest?.exam ?? null)}>
                {t('analysisRankEmptyAction')}
              </SecondaryButton>
            </div>
          )}
          <p className="chart-caption">
            <Icon name="info" size={15} />
            {t('analysisRankCaption')}
          </p>
        </article>
      </div>

      {latest ? (
        <article className="card diagnosis-card">
          <div className="card-head">
            <div>
              <span className="card-eyebrow">{t('analysisDiagnosisEyebrow')}</span>
              <h3>
                {latest.exam.name} · {t('analysisDiagnosisTitleSuffix')}
              </h3>
            </div>
            <button
              type="button"
              className="text-link"
              onClick={() =>
                app.openZomi(
                  `${t('analysisZomiDiagnoseLead')}「${latest.exam.name}」${t('analysisZomiDiagnoseTail')}`,
                )
              }
            >
              {t('analysisDiagnosisCta')}
              <Icon name="arrow_forward" size={15} />
            </button>
          </div>
          <div className="diagnosis-table" role="table" aria-label={t('analysisDiagTableAria')}>
            <div className="diagnosis-row is-head" role="row">
              <span role="columnheader">{t('analysisDiagSubject')}</span>
              <span role="columnheader">{t('analysisDiagScore')}</span>
              <span role="columnheader">{t('analysisDiagRate')}</span>
              <span role="columnheader">{t('analysisDiagGradeAvg')}</span>
              <span role="columnheader">{t('analysisDiagDiffAvg')}</span>
              <span role="columnheader">{t('analysisDiagClassRank')}</span>
              <span role="columnheader">{t('analysisDiagGradeRank')}</span>
              <span role="columnheader">{t('analysisDiagSinceLast')}</span>
            </div>
            {latest.subjects.map((subject) => {
              const meta = subjectMeta(subject.id);
              const tone =
                subject.deltaAvgRate === null
                  ? ''
                  : subject.deltaAvgRate >= 0.02
                    ? 'is-strong'
                    : subject.deltaAvgRate <= -0.02
                      ? 'is-weak'
                      : '';
              return (
                <div className="diagnosis-row" role="row" key={subject.id}>
                  <span className="diag-subject" role="cell">
                    <span className="diag-icon">
                      <Icon name={meta.icon} size={17} />
                    </span>
                    <strong>{subjectName(subject.id)}</strong>
                  </span>
                  <span role="cell" className="diag-score">
                    {subject.score}
                    <small>/{subject.fullScore}</small>
                  </span>
                  <span role="cell" className={`diag-rate ${tone}`}>
                    {percent(subject.rate, 1)}
                    <span className="diag-mini-bar">
                      <span style={{ width: `${Math.min(100, subject.rate * 100)}%` }} />
                    </span>
                  </span>
                  <span role="cell">{subject.gradeAverage != null ? subject.gradeAverage : '—'}</span>
                  <span role="cell" className={tone}>
                    {subject.deltaAvg != null ? signed(subject.deltaAvg) : '—'}
                  </span>
                  <span role="cell">{subject.classRank != null ? `#${subject.classRank}` : '—'}</span>
                  <span role="cell">{subject.gradeRank != null ? `#${subject.gradeRank}` : '—'}</span>
                  <span role="cell" className={subject.rateTrend != null && subject.rateTrend < 0 ? 'is-weak' : 'is-strong'}>
                    {subject.rateTrend == null
                      ? t('analysisDiagFirst')
                      : `${subject.rateTrend >= 0 ? '↑' : '↓'} ${Math.abs(
                          Number((subject.rateTrend * 100).toFixed(1)),
                        )}%`}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="diagnosis-bars">
            {latest.subjects.map((subject) => (
              <div key={subject.id} className="diagnosis-bar-row">
                <span className="diagnosis-bar-label">{subjectName(subject.id)}</span>
                <CompareBar
                  rate={subject.rate}
                  averageRate={subject.gradeAverage != null ? subject.gradeAverage / subject.fullScore : null}
                  tone={subject.deltaAvgRate != null && subject.deltaAvgRate < -0.02 ? 'error' : 'primary'}
                />
                <span className="diagnosis-bar-value">{percent(subject.rate, 0)}</span>
              </div>
            ))}
          </div>
        </article>
      ) : null}

      <article className="card history-card">
        <SectionHead
          eyebrow={t('analysisHistoryEyebrow')}
          title={t('analysisHistoryTitle')}
          description={t('analysisHistoryDesc')}
          action={
            <SecondaryButton icon="add" onClick={() => app.openExamForm(null)}>
              {t('analysisHistoryAdd')}
            </SecondaryButton>
          }
        />
        <div className="history-table-wrap">
          <table className="history-table">
            <thead>
              <tr>
                <th>{t('analysisHistoryExam')}</th>
                <th>{t('analysisHistoryDate')}</th>
                <th>{t('analysisHistoryTotal')}</th>
                <th>{t('analysisHistoryRate')}</th>
                {availableSubjects.map((subject) => (
                  <th key={subject.id}>{subjectName(subject.id)}</th>
                ))}
                <th>{t('analysisHistoryGradeRank')}</th>
                <th aria-label={t('analysisHistoryAction')} />
              </tr>
            </thead>
            <tbody>
              {[...analyses].reverse().map((analysis) => {
                const exam = analysis.exam;
                return (
                  <tr
                    key={exam.id}
                    onClick={() => void app.selectExam(exam.id, true)}
                    tabIndex={0}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') void app.selectExam(exam.id, true);
                    }}
                    className={exam.id === latest?.exam.id ? 'is-current' : ''}
                  >
                    <td>
                      <span className="history-exam-name">
                        {exam.favorite ? <Icon name="star" size={14} filled /> : null}
                        {exam.name}
                      </span>
                    </td>
                    <td className="history-muted">{formatShortDate(exam.date)}</td>
                    <td className="history-score">
                      {computeTotal(exam).score}
                      <small>/{computeTotal(exam).full}</small>
                    </td>
                    <td>{percent(analysis.totalRate, 1)}</td>
                    {availableSubjects.map((subject) => {
                      const data = exam.subjects[subject.id];
                      const rate =
                        data && data.score != null && data.fullScore
                          ? data.score / data.fullScore
                          : null;
                      return (
                        <td key={subject.id} className={rate != null && rate < 0.6 ? 'is-weak' : ''}>
                          {data?.score != null ? data.score : '—'}
                        </td>
                      );
                    })}
                    <td>{exam.gradeRank != null ? `#${exam.gradeRank}` : '—'}</td>
                    <td>
                      <Icon name="chevron_right" size={18} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </article>

      {latest ? (
        <article className="card next-step-card">
          <div className="next-step-copy">
            <span className="section-eyebrow">{t('analysisNextStepEyebrow')}</span>
            <h3>
              {weakest
                ? `${t('analysisNextStepPrefix')}${weakest.name}${t('analysisNextStepGoalSuffix')} ${Math.min(
                    weakest.fullScore,
                    Math.round(weakest.score + weakest.fullScore * 0.03),
                  )} ${t('scoreUnit')}`
                : t('analysisNextStepNoWeak')}
            </h3>
            <p>
              {weakest
                ? `${trendText(t, weakest.rateTrend)}。${t('analysisNextStepAdvice')}`
                : t('analysisNextStepNoWeakText')}
            </p>
          </div>
          <PrimaryButton
            icon="auto_awesome"
            onClick={() =>
              app.openZomi(
                weakest
                  ? `${t('analysisZomiPlanLead')}${weakest.name}${t('analysisZomiPlanTail')}`
                  : t('analysisZomiTrend'),
              )
            }
          >
            {t('analysisNextStepCta')}
          </PrimaryButton>
        </article>
      ) : null}

      <p className="page-footnote">
        {t('analysisFootnotePrefix')} · {t('analysisFootnoteUpdated')} {formatDate(new Date())}
      </p>
    </div>
  );
}