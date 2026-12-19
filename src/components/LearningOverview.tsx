import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  buildLearningOverview,
  subjectChartColor,
  type OverviewAttempt,
  type OverviewScope,
  type SubjectOverview,
} from '../lib/overview';
import { formatShortDate, percent, signed } from '../lib/format';
import type { Exam } from '../types';
import { useApp } from '../store/AppStore';
import { Icon, SecondaryButton } from './Icon';
import {
  DonutChart,
  LineChart,
  type DonutSlice,
  type LineSeries,
} from './Charts';
import { useTranslation } from '../hooks/useTranslation';

function pointChange(value: number | null): string {
  if (value === null) return '—';
  return `${signed(value * 100, 1)} 个百分点`;
}

function roundedPoints(value: number): string {
  return `${Math.round(value)} 分`;
}

function trendTone(value: number | null): 'up' | 'down' | 'flat' {
  if (value === null || Math.abs(value) < 0.002) return 'flat';
  return value > 0 ? 'up' : 'down';
}

function trendIcon(value: number | null): string {
  const tone = trendTone(value);
  return tone === 'up' ? 'trending_up' : tone === 'down' ? 'trending_down' : 'trending_flat';
}

interface KpiCardProps {
  icon: string;
  tone: string;
  label: string;
  value: ReactNode;
  note: string;
}

function KpiCard({ icon, tone, label, value, note }: KpiCardProps) {
  return (
    <article className="card overview-kpi">
      <span className={`overview-kpi-icon ${tone}`.trim()}>
        <Icon name={icon} size={20} />
      </span>
      <div className="overview-kpi-copy">
        <span>{label}</span>
        <strong>{value}</strong>
        <p>{note}</p>
      </div>
    </article>
  );
}

function SubjectRows({
  subjects,
  onSelect,
}: {
  subjects: SubjectOverview[];
  onSelect: (id: SubjectOverview['id']) => void;
}) {
  const { t } = useTranslation();
  const sorted = [...subjects].sort((a, b) => b.rate - a.rate);
  return (
    <div className="overview-table-wrap">
      <table className="overview-table">
        <thead>
          <tr>
            <th>{t("subject")}</th>
            <th>{t("overviewAttempts")}</th>
            <th>{t("averageScoreRate")}</th>
            <th>{t("lostPoints")}</th>
            <th>{t("averageDiff")}</th>
            <th>{t("scoreRateChange")}</th>
            <th>{t("averageGradeRank")}</th>
            <th aria-label={t("viewSubjectAnalysis")} />
          </tr>
        </thead>
        <tbody>
          {sorted.map((subject) => {
            const trend = trendTone(subject.trend);
            return (
              <tr
                key={subject.id}
                onClick={() => onSelect(subject.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onSelect(subject.id);
                  }
                }}
                tabIndex={0}
                aria-label={`${t("viewSubjectAnalysisPrefix")}${subject.name}${t("viewSubjectAnalysisSuffix")}`}
              >
                <td>
                  <span className="overview-subject-name">
                    <span
                      className="overview-subject-dot"
                      style={{ background: subject.color }}
                      aria-hidden="true"
                    />
                    <strong>{subject.name}</strong>
                  </span>
                </td>
                <td>{subject.attemptCount} {t("timesUnit")}</td>
                <td>
                  <span className="overview-rate-cell">
                    <b>{percent(subject.rate, 1)}</b>
                    <span className="overview-rate-bar" aria-hidden="true">
                      <span style={{ width: `${Math.min(100, subject.rate * 100)}%` }} />
                    </span>
                  </span>
                </td>
                <td>{roundedPoints(subject.lostPoints)}</td>
                <td>
                  {subject.deltaAvgRate === null ? (
                    '—'
                  ) : (
                    <span className={`overview-delta is-${subject.deltaAvgRate >= 0 ? 'up' : 'down'}`}>
                      {signed(subject.deltaAvgRate * 100, 1)}%
                    </span>
                  )}
                </td>
                <td>
                  <span className={`overview-trend is-${trend}`}>
                    <Icon name={trendIcon(subject.trend)} size={15} />
                    {pointChange(subject.trend)}
                  </span>
                </td>
                <td>
                  {subject.avgGradeRank === null ? '—' : `#${Math.round(subject.avgGradeRank)}`}
                </td>
                <td>
                  <Icon name="chevron_right" size={18} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function AttemptRows({
  attempts,
  onOpenExam,
}: {
  attempts: OverviewAttempt[];
  onOpenExam: (id: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="overview-table-wrap">
      <table className="overview-table">
        <thead>
          <tr>
            <th>{t("exam")}</th>
            <th>{t("date")}</th>
            <th>{t("score")} / {t("fullScore")}</th>
            <th>{t("scoreRate")}</th>
            <th>{t("gradeAverageDiff")}</th>
            <th>{t("gradeRank")}</th>
            <th>{t("classRank")}</th>
            <th aria-label={t("viewExamDetails")} />
          </tr>
        </thead>
        <tbody>
          {[...attempts].reverse().map((attempt) => {
            const delta =
              attempt.gradeAverageRate === null ? null : attempt.rate - attempt.gradeAverageRate;
            return (
              <tr
                key={`${attempt.examId}-${attempt.date}`}
                onClick={() => onOpenExam(attempt.examId)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onOpenExam(attempt.examId);
                  }
                }}
                tabIndex={0}
                aria-label={`${t("viewExamPrefix")}${attempt.examName}${t("viewExamSuffix")}`}
              >
                <td>
                  <span className="overview-exam-name">{attempt.examName}</span>
                </td>
                <td>{formatShortDate(attempt.date)}</td>
                <td>
                  <b>{attempt.score}</b>
                  <span className="overview-score-full"> / {attempt.fullScore}</span>
                </td>
                <td>
                  <b>{percent(attempt.rate, 1)}</b>
                </td>
                <td>
                  {delta === null ? (
                    '—'
                  ) : (
                    <span className={`overview-delta is-${delta >= 0 ? 'up' : 'down'}`}>
                      {signed(delta * 100, 1)}%
                    </span>
                  )}
                </td>
                <td>{attempt.gradeRank === null ? '—' : `#${attempt.gradeRank}`}</td>
                <td>{attempt.classRank === null ? '—' : `#${attempt.classRank}`}</td>
                <td>
                  <Icon name="chevron_right" size={18} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function LearningOverview({ exams }: { exams: Exam[] }) {
  const app = useApp();
  const { t, lang } = useTranslation();
  const [scope, setScope] = useState<OverviewScope>('all');
  const overview = useMemo(() => buildLearningOverview(exams, scope), [exams, scope]);
  const isAll = overview.scope === 'all';
  const subject = overview.activeSubject;
  const timeline = overview.timeline;

  useEffect(() => {
    if (scope !== 'all' && !overview.activeSubject) setScope('all');
  }, [scope, overview.activeSubject]);

  const lineSeries = useMemo<LineSeries[]>(() => {
    if (!timeline.length) return [];
    if (isAll) {
      const series: LineSeries[] = [
        {
          key: 'rate',
          label: t('overallScoreRate'),
          color: 'var(--md-sys-color-primary)',
          values: timeline.map((point) => point.rate),
          area: true,
        },
      ];
      if (timeline.length >= 4) {
        series.push({
          key: 'moving',
          label: t('threeAverage'),
          color: 'var(--md-sys-color-tertiary)',
          values: overview.movingAverage,
          dashed: true,
        });
      }
      return series;
    }
    if (!subject) return [];
    const series: LineSeries[] = [
      {
        key: 'subject',
        label: `${subject.name} ${t('scoreRate')}`,
        color: subjectChartColor(subject.id),
        values: timeline.map((point) => point.rate),
        area: true,
      },
    ];
    if (timeline.some((point) => point.gradeAverageRate !== null)) {
      series.push({
        key: 'average',
        label: '年级均分',
        color: 'var(--md-sys-color-tertiary)',
        values: timeline.map((point) => point.gradeAverageRate),
        dashed: true,
      });
    }
    if (timeline.some((point) => point.highestRate !== null)) {
      series.push({
        key: 'highest',
        label: '年级最高',
        color: 'var(--md-sys-color-outline)',
        values: timeline.map((point) => point.highestRate),
        dashed: true,
      });
    }
    return series;
  }, [isAll, overview.movingAverage, subject, timeline]);

  const lossDistribution = isAll && overview.lostPoints > 0.01;
  const pieSlices = useMemo<DonutSlice[]>(() => {
    if (isAll) {
      return overview.subjects
        .map((item) => ({
          key: item.id,
          label: item.name,
          value: lossDistribution ? item.lostPoints : item.totalScore,
          color: item.color,
        }))
        .filter((slice) => slice.value > 0.01)
        .sort((a, b) => b.value - a.value);
    }
    if (!subject) return [];
    return [
      {
        key: 'earned',
        label: t('totalScore'),
        value: subject.totalScore,
        color: 'var(--md-sys-color-primary)',
      },
      {
        key: 'lost',
        label: t('lostPoints'),
        value: subject.lostPoints,
        color: 'var(--md-sys-color-error-container)',
      },
    ].filter((slice) => slice.value > 0.01);
  }, [isAll, lossDistribution, overview.subjects, subject]);

  const mostLost = useMemo(
    () => [...overview.subjects].sort((a, b) => b.lostPoints - a.lostPoints)[0] ?? null,
    [overview.subjects],
  );

  const dates = timeline.map((point) => point.date);
  const dateRange =
    dates.length === 0
      ? t('noRecords')
      : dates.length === 1
        ? formatShortDate(dates[0])
        : `${formatShortDate(dates[0])} — ${formatShortDate(dates[dates.length - 1])}`;

  const reviewSubject =
    mostLost && mostLost.lostPoints > 0.01 ? mostLost : overview.weakest;
  const insight = isAll
    ? overview.strongest && overview.weakest
      ? overview.lostPoints <= 0.01
        ? `全部 ${overview.examCount} 场考试都接近满分，综合得分率 ${percent(
            overview.rate,
            1,
          )}。可以尝试挑战更高难度的题目或提前学习下一阶段内容。`
        : `${overview.strongest.name}的平均得分率最高（${percent(
            overview.strongest.rate,
            1,
          )}）；${overview.weakest.name}最需要关注（${percent(overview.weakest.rate, 1)}）${
            reviewSubject
              ? `，累计失分 ${Math.round(reviewSubject.lostPoints)} 分`
              : ''
          }。建议先复盘${reviewSubject?.name ?? overview.weakest.name}的高频失分点。`
      : '继续记录更多考试后，学情总览会给出跨考试的强弱科判断。'
    : subject
      ? `${subject.name}共记录 ${subject.attemptCount} {t("timesUnit")}，综合得分率 ${percent(subject.rate, 1)}。${
          subject.best
            ? `最好表现是「${subject.best.examName}」的 ${subject.best.score}/${subject.best.fullScore} 分（${percent(subject.best.rate, 1)}）`
            : ''
        }${subject.deltaAvgRate !== null ? `，整体较年级均分${subject.deltaAvgRate >= 0 ? '高' : '低'} ${Math.abs(
          Number((subject.deltaAvgRate * 100).toFixed(1)),
        )} 个百分点。` : '。'}${
          subject.trend !== null
            ? ` 线性趋势${subject.trend >= 0 ? '向上' : '向下'} ${Math.abs(
                Number((subject.trend * 100).toFixed(1)),
              )} 个百分点。`
            : ''
        }`
      : '';

  const zomiPrompt = isAll
    ? `请基于我全部 ${overview.examCount} 场考试做一次学情总览：综合得分率 ${percent(
        overview.rate,
        1,
      )}，累计失分 ${Math.round(overview.lostPoints)} 分。优势学科是${
        overview.strongest?.name ?? '暂无'
      }，优先提升${overview.weakest?.name ?? '暂无'}。请总结跨考试趋势，指出最值得优先投入的 3 件事，并给出未来两周的具体行动。`
    : `请综合我全部 ${overview.examCount} 次${subject?.name ?? ''}考试做单科学情分析：综合得分率 ${percent(
        overview.rate,
        1,
      )}，累计失分 ${Math.round(overview.lostPoints)} 分。请结合每次考试的波动、年级均分和排名，分析原因并给出未来两周的提升计划。`;

  return (
    <section className="learning-overview" aria-labelledby="learning-overview-title">
      <div className="overview-head">
        <div className="overview-head-copy">
          <span className="section-eyebrow">{t("overviewEyebrow")}</span>
          <h2 id="learning-overview-title">
            {isAll ? t('viewAllExamsTogether') : `${subject?.name ?? ''} · ${t('subjectFullAnalysis')}`}
          </h2>
          <p>
            {isAll
              ? `合并全部 ${overview.examCount} 场考试，按得分率统一比较，不同满分和考试模式也能放在同一张图里。`
              : `合并全部 ${overview.examCount} 次${subject?.name ?? ''}记录，按得分率统一比较，并保留每一次考试的波动。`}
          </p>
        </div>
        <SecondaryButton icon="auto_awesome" onClick={() => app.openZomi(zomiPrompt)}>
          {t("letZomiAnalyze")}
        </SecondaryButton>
      </div>

      <div className="overview-scope">
        <span className="overview-scope-label">
          <Icon name="tune" size={15} />
          {t("analysisScope")}
        </span>
        <div className="chip-row" role="tablist" aria-label={t('analysisScope')}>
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'all'}
            className={`chip ${scope === 'all' ? 'is-selected' : ''}`.trim()}
            onClick={() => setScope('all')}
          >
            {t("allSubjects")}
          </button>
          {overview.subjects.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={scope === item.id}
              className={`chip ${scope === item.id ? 'is-selected' : ''}`.trim()}
              onClick={() => setScope(item.id)}
            >
              {item.name}
            </button>
          ))}
        </div>
      </div>

      <div className="overview-kpis">
        <KpiCard
          icon="event_note"
          tone="tone-primary"
          label={isAll ? t('fullExams') : t('overviewAttempts')}
          value={
            <>
              {overview.examCount}
              <small> {isAll ? '场' : '次'}</small>
            </>
          }
          note={isAll ? `${overview.subjectCount} 个学科 · ${dateRange}` : dateRange}
        />
        <KpiCard
          icon="pie_chart"
          tone="tone-secondary"
          label={t('overallScoreRate')}
          value={percent(overview.rate, 1)}
          note={`累计 ${Math.round(overview.totalScore)} / ${Math.round(overview.totalFull)} 分`}
        />
        <KpiCard
          icon="trending_down"
          tone="tone-error"
          label={t('lostPoints')}
          value={roundedPoints(overview.lostPoints)}
          note={
            isAll
              ? overview.lostPoints <= 0.01
                ? t('allSubjectsFullScore')
                : `来自 ${
                    overview.subjects.filter((item) => item.lostPoints > 0.01).length
                  } 个学科`
              : `占该科全部满分 ${percent(
                  overview.totalFull > 0 ? overview.lostPoints / overview.totalFull : null,
                  1,
                )}`
          }
        />
        <KpiCard
          icon={trendIcon(overview.trend)}
          tone="tone-tertiary"
          label={t('scoreRateChange')}
          value={
            overview.trend === null ? (
              '—'
            ) : (
              <>
                {signed(overview.trend * 100, 1)}
                <small> 个百分点</small>
              </>
            )
          }
          note={
            overview.volatility === null
              ? '至少需要 2 次记录'
              : `波动 ±${percent(overview.volatility, 1)} · 线性趋势`
          }
        />
      </div>

      <div className="overview-charts">
        <article className="card chart-card overview-pie-card">
          <div className="card-head">
            <div>
              <span className="card-eyebrow">{isAll ? '失分构成' : '单科构成'}</span>
              <h3>
                {isAll
                  ? lossDistribution
                    ? '各科累计失分占比'
                    : '各科累计得分占比'
                  : `${subject?.name ?? ''}得分与失分`}
              </h3>
            </div>
            <span className="card-note">
              {isAll ? `${overview.subjectCount} 个学科` : `${overview.examCount} 次记录`}
            </span>
          </div>
          <DonutChart
            slices={pieSlices}
            centerValue={
              isAll
                ? roundedPoints(lossDistribution ? overview.lostPoints : overview.totalScore)
                : percent(overview.rate, 1)
            }
            centerLabel={isAll ? (lossDistribution ? '累计失分' : '累计得分') : '综合得分率'}
            formatValue={(value) => roundedPoints(value)}
            ariaLabel={isAll ? t('allExamDonutAria') : `${subject?.name ?? ''} ${t('subjectDonutAria')}`}
            emptyTitle={t('noDistributionData')}
            emptyHint={t('distributionHint')}
          />
          <p className="chart-caption">
            <Icon name="info" size={15} />
            {isAll
              ? lossDistribution
                ? '扇区面积代表各科全部考试的累计失分；悬停可查看具体分值，并结合参考次数判断优先级。'
                : '全部学科均取得满分，扇区展示各科累计得分贡献。'
              : '实色部分为累计得分，浅色部分为累计失分；悬停或点按扇区可查看占比。'}
          </p>
        </article>

        <article className="card chart-card overview-line-card">
          <div className="card-head">
            <div>
              <span className="card-eyebrow">{t("fullTrend")}</span>
              <h3>{isAll ? t('overallScoreTrendChart') : `${subject?.name ?? ''} ${t('scoreTrendChart')}`}</h3>
            </div>
            <span className="card-note">
              全部 {timeline.length} {isAll ? '场考试' : '次记录'}
            </span>
          </div>
          <LineChart
            labels={timeline.map((point) => point.examName)}
            series={lineSeries}
            height={300}
            yDomain={[0, 1]}
            ariaLabel={isAll ? t('overallScoreTrendChart') : `${subject?.name ?? ''} ${t('scoreTrendChart')}`}
            emptyTitle={t('noTrendData')}
            emptyHint={t('trendHint')}
          />
          <p className="chart-caption">
            <Icon name={isAll ? 'lightbulb' : 'show_chart'} size={15} />
            {isAll
              ? '全部考试按各自满分折算为得分率，避免不同考试模式的分值差异影响趋势判断。'
              : '折线包含全部同科记录，并展示已填写的年级均分与最高分作为参照。'}
          </p>
        </article>
      </div>

      <article className="overview-insight">
        <span className="overview-insight-icon tone-tertiary">
          <Icon name="auto_awesome" size={19} filled />
        </span>
        <div>
          <strong>{isAll ? t("overallObservation") : `${subject?.name ?? ""} ${t("observation")}`}</strong>
          <p>{insight}</p>
        </div>
      </article>

      {isAll ? (
        <article className="card overview-table-card">
          <div className="card-head">
            <div>
              <span className="card-eyebrow">{t("allSubjectsTotal")}</span>
              <h3>{t('allExamSubjectPerformance')}</h3>
            </div>
            <span className="card-note">{t('subjectTableSortHint')}</span>
          </div>
          <SubjectRows subjects={overview.subjects} onSelect={setScope} />
          <p className="overview-table-footnote">
            <Icon name="info" size={14} />
            <span>
              <span className="overview-mobile-hint">{t('mobileScrollHint')}</span>
              均分差只统计已填写年级均分的考试；得分率变化为线性趋势估算。
            </span>
          </p>
        </article>
      ) : subject ? (
        <article className="card overview-table-card">
          <div className="card-head">
            <div>
              <span className="card-eyebrow">{t("examHistory")}</span>
              <h3>{subject.name}的全部考试</h3>
            </div>
            <button type="button" className="text-link" onClick={() => setScope('all')}>
              {t("backToAllSubjects")}
              <Icon name="arrow_forward" size={15} />
            </button>
          </div>
          <AttemptRows
            attempts={subject.attempts}
            onOpenExam={(id) => void app.selectExam(id, true)}
          />
          <p className="overview-table-footnote">
            <Icon name="info" size={14} />
            <span>
              <span className="overview-mobile-hint">{t('mobileScrollHint')}</span>
              点击任意记录可查看该场考试的完整详情。
            </span>
          </p>
        </article>
      ) : null}
    </section>
  );
}
