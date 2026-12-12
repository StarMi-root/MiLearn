import { useMemo, useState } from 'react';
import { SUBJECTS, subjectMeta } from '../constants';
import {
  analyzeExam,
  computeTotal,
  latestAnalysis,
  sortExams,
  trendLabel,
} from '../lib/analysis';
import { formatDate, formatShortDate, percent, signed } from '../lib/format';
import { useApp } from '../store/AppStore';
import type { SubjectId } from '../types';
import { Icon, PrimaryButton, SecondaryButton } from '../components/Icon';
import { LineChart, CompareBar } from '../components/Charts';
import { LearningOverview } from '../components/LearningOverview';
import { EmptyState, PageHeader, SectionHead } from '../components/EmptyState';

type Focus = 'total' | SubjectId;

interface TrendSeries {
  labels: string[];
  my: (number | null)[];
  average: (number | null)[];
  highest: (number | null)[];
}

export function AnalysisPage() {
  const app = useApp();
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

  const focusName = focus === 'total' ? '总分' : subjectMeta(focus).name;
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
          eyebrow="成绩分析"
          title="看清趋势，再做决定"
          description="记录考试后，这里会自动生成趋势、位次与强弱学科分析。"
        />
        <article className="card">
          <EmptyState
            icon="monitoring"
            title="还没有可分析的考试"
            description="添加第一场考试，填写各科成绩和年级均分即可开始。两次以上的记录能看出趋势。"
            actionLabel="添加考试"
            onAction={() => app.openExamForm(null)}
            secondaryLabel="问问 Zomi"
            onSecondary={() => app.openZomi()}
          />
        </article>
      </div>
    );
  }

  return (
    <div className="page analysis-page">
      <PageHeader
        eyebrow="成绩分析"
        title="看清趋势，再做决定"
        description="先用全量总览看长期趋势和学科结构，再深入最新一场考试与单科变化。"
        actions={
          <>
            <SecondaryButton icon="auto_awesome" onClick={() => app.openZomi()}>
              问 Zomi
            </SecondaryButton>
            <PrimaryButton icon="add" onClick={() => app.openExamForm(null)}>
              记录考试
            </PrimaryButton>
          </>
        }
      />

      <LearningOverview exams={app.exams} />

      <div className="analysis-detail-head">
        <SectionHead
          eyebrow="逐场详情"
          title="单场诊断与趋势"
          description="聚焦最新考试、最近记录和单个科目的细分变化。"
        />
      </div>

      <div className="analysis-toolbar">
        <div className="chip-row" role="tablist" aria-label="分析科目">
          <button
            type="button"
            role="tab"
            aria-selected={focus === 'total'}
            className={`chip ${focus === 'total' ? 'is-selected' : ''}`.trim()}
            onClick={() => setFocus('total')}
          >
            总分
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
              {subject.name}
            </button>
          ))}
        </div>
        <div className="segmented-control" role="group" aria-label="时间范围">
          <button
            type="button"
            className={range === '5' ? 'is-selected' : ''}
            onClick={() => setRange('5')}
          >
            最近 5 次
          </button>
          <button
            type="button"
            className={range === 'all' ? 'is-selected' : ''}
            onClick={() => setRange('all')}
          >
            全部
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
              <span>{latest.exam.name} · 总分</span>
              <strong>
                {latest.totalScore}
                <small> / {latest.totalFull}</small>
              </strong>
              <p>
                {latest.deltaAvgTotal !== null
                  ? `${latest.deltaAvgTotal >= 0 ? '高出' : '低于'}年级均分 ${Math.abs(
                      Number(latest.deltaAvgTotal.toFixed(1)),
                    )} 分`
                  : `得分率 ${percent(latest.totalRate, 1)}`}
              </p>
            </div>
          </article>
          <article className="summary-card card">
            <div className="summary-icon tone-secondary">
              <Icon name="rank" size={21} />
            </div>
            <div>
              <span>位次</span>
              <strong>
                {latest.exam.gradeRank != null ? `第 ${latest.exam.gradeRank} 名` : '未填写'}
              </strong>
              <p>
                年级
                {latest.exam.classRank != null ? ` · 班级第 ${latest.exam.classRank} 名` : ''}
              </p>
            </div>
          </article>
          <article className="summary-card card">
            <div className="summary-icon tone-tertiary">
              <Icon name="local_fire_department" size={21} filled />
            </div>
            <div>
              <span>优势学科</span>
              <strong>{strongest ? strongest.name : '待补充'}</strong>
              <p>
                {strongest
                  ? `${strongest.score} 分 · ${percent(strongest.rate, 0)} 得分率`
                  : '补充更多科目数据'}
              </p>
            </div>
          </article>
          <article className="summary-card card">
            <div className="summary-icon tone-surface">
              <Icon name="flag" size={21} />
            </div>
            <div>
              <span>优先提升</span>
              <strong>{weakest ? weakest.name : '暂无明显弱科'}</strong>
              <p>
                {weakest?.deltaAvg != null
                  ? `距年级均分 ${signed(weakest.deltaAvg)} 分`
                  : weakest
                    ? `得分率 ${percent(weakest.rate, 0)}`
                    : `整体得分率 ${percent(overallAverageRate, 0)}`}
              </p>
            </div>
          </article>
        </section>
      ) : null}

      <div className="analysis-charts">
        <article className="card chart-card">
          <div className="card-head">
            <div>
              <span className="card-eyebrow">得分率趋势</span>
              <h3>{focusName} · 最近记录</h3>
            </div>
            <span className="card-note">共 {trend.labels.length} 次记录</span>
          </div>
          <LineChart
            labels={trend.labels}
            series={[
              {
                key: 'my',
                label: '我的得分率',
                color: 'var(--md-sys-color-primary)',
                values: trend.my,
                area: true,
              },
              {
                key: 'avg',
                label: '年级均分',
                color: 'var(--md-sys-color-tertiary)',
                values: trend.average,
                dashed: true,
              },
              {
                key: 'highest',
                label: '年级最高',
                color: 'var(--md-sys-color-outline)',
                values: trend.highest,
                dashed: true,
              },
            ]}
            height={300}
            yDomain={[0, 1]}
            ariaLabel={`${focusName}得分率趋势`}
            emptyTitle={`还没有${focusName}的足够数据`}
            emptyHint="至少记录一次该科目成绩，并补充年级均分，才能进行比较。"
          />
          <p className="chart-caption">
            <Icon name="lightbulb" size={15} />
            得分率 = 得分 ÷ 满分。用它比较不同难度的试卷更公平。
          </p>
        </article>

        <article className="card chart-card">
          <div className="card-head">
            <div>
              <span className="card-eyebrow">位次变化</span>
              <h3>年级与班级排名</h3>
            </div>
            <span className="card-note">数值越小越好</span>
          </div>
          {rankChart.hasAny ? (
            <LineChart
              labels={rankChart.labels}
              series={[
                {
                  key: 'grade',
                  label: '年级排名',
                  color: 'var(--md-sys-color-primary)',
                  values: rankChart.gradeValues,
                },
                {
                  key: 'class',
                  label: '班级排名',
                  color: 'var(--md-sys-color-tertiary)',
                  values: rankChart.classValues,
                  dashed: true,
                },
              ]}
              height={300}
              lowerIsBetter
              formatValue={(value) => `#${Math.round(value)}`}
              formatTooltip={(value) => `第 ${Math.round(value)} 名`}
              ariaLabel="排名变化折线图"
              emptyTitle="还没有排名数据"
              emptyHint="在考试中补充年级排名或班级排名，就能看到位次变化。"
            />
          ) : (
            <div className="chart-empty" style={{ minHeight: 260 }}>
              <div className="chart-empty-icon">
                <Icon name="tag" size={30} />
              </div>
              <strong>还没有排名数据</strong>
              <p>编辑考试并填写年级或班级排名后，这里会显示位次变化。</p>
              <SecondaryButton icon="edit" onClick={() => app.openExamForm(latest?.exam ?? null)}>
                补充排名
              </SecondaryButton>
            </div>
          )}
          <p className="chart-caption">
            <Icon name="info" size={15} />
            排名受考试人数与试卷难度影响，建议结合得分率一起看。
          </p>
        </article>
      </div>

      {latest ? (
        <article className="card diagnosis-card">
          <div className="card-head">
            <div>
              <span className="card-eyebrow">学科诊断</span>
              <h3>{latest.exam.name} · 各科对比</h3>
            </div>
            <button
              type="button"
              className="text-link"
              onClick={() =>
                app.openZomi(
                  `请分析「${latest.exam.name}」各科表现：哪些是优势、哪些需要优先补，并给出本周的具体行动。`,
                )
              }
            >
              让 Zomi 分析
              <Icon name="arrow_forward" size={15} />
            </button>
          </div>
          <div className="diagnosis-table" role="table" aria-label="学科成绩对比">
            <div className="diagnosis-row is-head" role="row">
              <span role="columnheader">学科</span>
              <span role="columnheader">得分</span>
              <span role="columnheader">得分率</span>
              <span role="columnheader">年级均分</span>
              <span role="columnheader">与均分差</span>
              <span role="columnheader">班级排名</span>
              <span role="columnheader">年级排名</span>
              <span role="columnheader">较上次</span>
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
                    <strong>{subject.name}</strong>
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
                      ? '首次'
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
                <span className="diagnosis-bar-label">{subject.name}</span>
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
          eyebrow="全部记录"
          title="考试历史"
          description="点击任意一场考试查看详情与单科趋势。"
          action={
            <SecondaryButton icon="add" onClick={() => app.openExamForm(null)}>
              添加考试
            </SecondaryButton>
          }
        />
        <div className="history-table-wrap">
          <table className="history-table">
            <thead>
              <tr>
                <th>考试</th>
                <th>日期</th>
                <th>总分</th>
                <th>得分率</th>
                {availableSubjects.map((subject) => (
                  <th key={subject.id}>{subject.name}</th>
                ))}
                <th>年级排名</th>
                <th aria-label="操作" />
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
            <span className="section-eyebrow">下一步</span>
            <h3>
              {weakest
                ? `把${weakest.name}的下一次目标定在 ${Math.min(
                    weakest.fullScore,
                    Math.round(weakest.score + weakest.fullScore * 0.03),
                  )} 分`
                : '保持节奏，继续记录'}
            </h3>
            <p>
              {weakest
                ? `${trendLabel(weakest.rateTrend)}。与其一次追求大幅提升，不如先把基础题和中档题的失分收回来。`
                : '趋势和排名都需要连续记录才能看出意义。下一场考试后回来看看。'}
            </p>
          </div>
          <PrimaryButton
            icon="auto_awesome"
            onClick={() =>
              app.openZomi(
                weakest
                  ? `请为我的${weakest.name}制定一个两周提升计划，目标是下次考试提高 3% 的得分率。`
                  : '请总结我目前的成绩趋势，并给出下一步建议。',
              )
            }
          >
            和 Zomi 制定计划
          </PrimaryButton>
        </article>
      ) : null}

      <p className="page-footnote">
        数据保存在本机缓存并同步到你的 MiLearn 后端 · 最后更新于 {formatDate(new Date())}
      </p>
    </div>
  );
}
