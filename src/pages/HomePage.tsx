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
} from '../lib/format';
import { useApp } from '../store/AppStore';
import type { SubjectId } from '../types';
import { Icon, PrimaryButton, SecondaryButton } from '../components/Icon';
import { LineChart, Sparkline } from '../components/Charts';
import { EmptyState } from '../components/EmptyState';
import { BrandFooter } from '../components/AppBar';
import { ThemeHomeBand } from '../components/VisualThemeArt';
import { materialCategoryMeta } from '../constants';

type TrendFocus = 'total' | SubjectId;

function rateDeltaLabel(delta: number | null, suffix = '个百分点'): string {
  if (delta === null) return '首次记录';
  const value = Number((delta * 100).toFixed(1));
  if (value === 0) return '持平';
  return `${value > 0 ? '↑' : '↓'} ${Math.abs(value)} ${suffix}`;
}

export function HomePage() {
  const app = useApp();
  const analysis = latestAnalysis(app.exams, app.settings.selectedExamId);
  const ordered = sortExams(app.exams);
  const [trendFocus, setTrendFocus] = useState<TrendFocus>('total');

  const subjectOptions = useMemo(() => {
    const ids = new Set<SubjectId>();
    app.exams.forEach((exam) => {
      SUBJECTS.forEach((subject) => {
        if (exam.subjects[subject.id]?.score != null) ids.add(subject.id);
      });
    });
    return [
      { id: 'total' as const, name: '总分' },
      ...SUBJECTS.filter((s) => ids.has(s.id)).map((s) => ({ id: s.id, name: s.name })),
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
                app.settings.visualTheme === 'cyberpunk'
                  ? 'bolt'
                  : app.settings.visualTheme === 'steampunk'
                    ? 'settings'
                    : 'waving_hand'
              }
              size={15}
              filled={app.settings.visualTheme !== 'default'}
            />
            {greetingForNow()} · {new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' }).format(new Date())}
          </span>
          <h2>
            {app.settings.studentName
              ? `${app.settings.studentName}，今天也一起进步`
              : '把每一次考试，变成下一步的方向'}
          </h2>
          <p>
            {analysis ? (
              <>
                最近记录是「{analysis.exam.name}」，总分 <strong>{analysis.totalScore}</strong> 分。
                {analysis.weaknesses[0]
                  ? `这次先把${analysis.weaknesses[0].name}往前推一点。`
                  : '继续保持现在的学习节奏。'}
              </>
            ) : (
              '记录考试、看清趋势、找到强弱学科。Zomi 会结合你的真实数据，给出下一步建议。'
            )}
          </p>
          <div className="hero-actions">
            {analysis ? (
              <>
                <PrimaryButton
                  icon="monitoring"
                  onClick={() => app.navigate('exam', analysis.exam.id)}
                >
                  查看这场考试
                </PrimaryButton>
                <SecondaryButton
                  icon="auto_awesome"
                  onClick={() =>
                    app.openZomi(
                      `请总结「${analysis.exam.name}」的表现，指出最值得优先提升的地方，并给出三条具体建议。`,
                    )
                  }
                >
                  和 Zomi 聊聊
                </SecondaryButton>
              </>
            ) : (
              <>
                <PrimaryButton icon="add" onClick={() => app.openExamForm(null)}>
                  添加考试
                </PrimaryButton>
                <SecondaryButton icon="upload_file" onClick={() => app.openUpload('paper')}>
                  上传试卷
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
                <span>总得分率</span>
                <strong>{percent(analysis.totalRate, 1)}</strong>
                <small>
                  {analysis.exam.gradeRank != null
                    ? `年级排名 ${analysis.exam.gradeRank}`
                    : analysis.exam.classRank != null
                      ? `班级排名 ${analysis.exam.classRank}`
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
                {analysis.subjects.length} 个科目
              </span>
            </div>
          </div>
        ) : (
          <div className="hero-visual hero-illustration" aria-hidden="true">
            <div className="hero-float-card">
              <Icon name="show_chart" size={26} />
              <span>趋势一眼看清</span>
            </div>
            <div className="hero-float-card is-second">
              <Icon name="auto_awesome" size={26} filled />
              <span>Zomi 陪你复盘</span>
            </div>
            <div className="hero-big-symbol">
              <Icon name="school" size={92} />
            </div>
          </div>
        )}
      </section>

      {app.settings.visualTheme !== 'default' ? (
        <ThemeHomeBand
          theme={app.settings.visualTheme}
          onOpenThemes={() => app.navigate('themes')}
        />
      ) : null}

      {!analysis ? (
        <>
          <section className="onboarding card">
            <div className="onboarding-main">
              <EmptyState
                icon="insights"
                title="还没有考试记录"
                description="从第一场考试开始：填上语文、数学、英语成绩，再补充年级均分和排名，趋势与强弱科分析会立刻出现在这里。"
                actionLabel="添加考试"
                onAction={() => app.openExamForm(null)}
                secondaryLabel="先上传资料"
                onSecondary={() => app.openUpload('paper')}
              />
            </div>
            <div className="onboarding-steps">
              <div className="onboarding-step">
                <span className="step-number">1</span>
                <div>
                  <strong>记录考试</strong>
                  <p>语数英必填，选考科目与排名按需补充。</p>
                </div>
              </div>
              <div className="onboarding-step">
                <span className="step-number">2</span>
                <div>
                  <strong>查看趋势</strong>
                  <p>折线图对比年级均分、最高分和自己的变化。</p>
                </div>
              </div>
              <div className="onboarding-step">
                <span className="step-number">3</span>
                <div>
                  <strong>和 Zomi 复盘</strong>
                  <p>上传试卷、答题规范，让建议落到具体题目。</p>
                </div>
              </div>
            </div>
          </section>
          <div className="home-empty-grid">
            <article className="card feature-card">
              <div className="feature-icon tone-tertiary">
                <Icon name="folder_open" size={24} />
              </div>
              <h3>资料库</h3>
              <p>试卷、答题卡、答题规范、改卷标准与日常笔记，集中管理，随时让 Zomi 参考。</p>
              <button type="button" className="text-link" onClick={() => app.navigate('materials')}>
                打开资料库
                <Icon name="arrow_forward" size={15} />
              </button>
            </article>
            <article className="card feature-card">
              <div className="feature-icon tone-primary">
                <Icon name="auto_awesome" size={24} filled />
              </div>
              <h3>Zomi 学习助手</h3>
              <p>结合真实成绩回答“薄弱学科怎么补”，也可以识别试卷图片、逐题复盘。</p>
              <button type="button" className="text-link" onClick={() => app.openZomi()}>
                开始对话
                <Icon name="arrow_forward" size={15} />
              </button>
            </article>
          </div>
        </>
      ) : (
        <>
          <section className="kpi-grid" aria-label="本次考试关键指标">
            <article className="kpi-card tone-primary">
              <div className="kpi-top">
                <span className="kpi-icon">
                  <Icon name="trophy" size={20} filled />
                </span>
                <span className="kpi-delta">
                  {analysis.scoreTrend === null
                    ? '首次记录'
                    : rateDeltaLabel(analysis.scoreTrend).replace('个百分点', '得分率')}
                </span>
              </div>
              <strong className="kpi-value">
                {analysis.totalScore}
                <small> / {analysis.totalFull}</small>
              </strong>
              <span className="kpi-label">本次总分</span>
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
                      ? '暂无对比'
                      : '未填写'
                    : analysis.rankTrend === 0
                      ? '持平'
                      : `${analysis.rankTrend > 0 ? '↑' : '↓'} ${Math.abs(analysis.rankTrend)} 位`}
                </span>
              </div>
              <strong className="kpi-value">
                {analysis.exam.gradeRank != null ? `#${analysis.exam.gradeRank}` : '—'}
              </strong>
              <span className="kpi-label">年级排名</span>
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
                      ? '暂无对比'
                      : '未填写'
                    : analysis.classRankTrend === 0
                      ? '持平'
                      : `${analysis.classRankTrend > 0 ? '↑' : '↓'} ${Math.abs(analysis.classRankTrend)} 位`}
                </span>
              </div>
              <strong className="kpi-value">
                {analysis.exam.classRank != null ? `#${analysis.exam.classRank}` : '—'}
              </strong>
              <span className="kpi-label">班级排名</span>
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
                    ? '补充年级均分'
                    : analysis.deltaAvgRateTotal >= 0
                      ? '高于年级均分'
                      : '低于年级均分'}
                </span>
              </div>
              <strong className="kpi-value">
                {analysis.deltaAvgTotal !== null
                  ? `${signed(analysis.deltaAvgTotal)}`
                  : percent(analysis.totalRate, 0)}
                <small>{analysis.deltaAvgTotal !== null ? ' 分' : ' 得分率'}</small>
              </strong>
              <span className="kpi-label">与年级均分的差距</span>
              <div className="kpi-spark">
                <Sparkline values={deltaRates} color="var(--md-sys-color-primary)" width={96} />
              </div>
            </article>
          </section>

          <div className="home-grid">
            <article className="card trend-card">
              <div className="card-head">
                <div>
                  <span className="card-eyebrow">趋势</span>
                  <h3>成绩走势</h3>
                </div>
                <button type="button" className="text-link" onClick={() => app.navigate('analysis')}>
                  完整分析
                  <Icon name="arrow_forward" size={15} />
                </button>
              </div>
              <div className="chip-row trend-chip-row" role="tablist" aria-label="选择趋势科目">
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
                  { key: 'my', label: '我的得分率', color: 'var(--md-sys-color-primary)', values: trend.my, area: true },
                  { key: 'avg', label: '年级均分', color: 'var(--md-sys-color-tertiary)', values: trend.average, dashed: true },
                  { key: 'highest', label: '年级最高', color: 'var(--md-sys-color-outline)', values: trend.highest, dashed: true },
                ]}
                height={272}
                yDomain={[0, 1]}
                ariaLabel={`${trendFocus === 'total' ? '总分' : SUBJECTS.find((s) => s.id === trendFocus)?.name}得分率趋势`}
                emptyHint="记录两次以上考试，趋势会更有参考价值。"
              />
              <div className="trend-footnote">
                <Icon name="info" size={15} />
                <span>
                  折线展示得分率，避免不同试卷难度和满分差异造成的误判。悬停查看每次考试的具体数据。
                </span>
              </div>
            </article>

            <article className="card zomi-insight-card">
              <div className="card-head">
                <div className="zomi-card-title">
                  <span className="zomi-mini-orb">
                    <Icon name="auto_awesome" size={18} filled />
                  </span>
                  <div>
                    <span className="card-eyebrow">ZOMI 解读</span>
                    <h3>这次考试说明了什么</h3>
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
                和 Zomi 深入聊
              </PrimaryButton>
            </article>

            <article className="card strengths-card">
              <div className="card-head">
                <div>
                  <span className="card-eyebrow">强弱学科</span>
                  <h3>把时间花在刀刃上</h3>
                </div>
                <button type="button" className="text-link" onClick={() => app.navigate('analysis')}>
                  详情
                  <Icon name="arrow_forward" size={15} />
                </button>
              </div>
              <div className="strength-groups">
                <div>
                  <div className="strength-label is-positive">
                    <Icon name="trending_up" size={17} />
                    优势学科
                  </div>
                  {analysis.strengths.length ? (
                    analysis.strengths.map((subject) => (
                      <div className="strength-row" key={subject.id}>
                        <span className="strength-badge tone-primary">{subject.name.slice(0, 1)}</span>
                        <div className="strength-text">
                          <strong>{subject.name}</strong>
                          <span>
                            {subject.score} / {subject.fullScore}
                            {subject.deltaAvg !== null ? ` · 高出均分 ${signed(subject.deltaAvg)}` : ''}
                          </span>
                        </div>
                        <span className="strength-rate">{percent(subject.rate, 0)}</span>
                      </div>
                    ))
                  ) : (
                    <p className="muted-copy">补充成绩后可识别优势。</p>
                  )}
                </div>
                <div>
                  <div className="strength-label is-negative">
                    <Icon name="trending_down" size={17} />
                    待提升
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
                              ? ` · 低于均分 ${signed(Math.abs(subject.deltaAvg))}`
                              : ''}
                          </span>
                        </div>
                        <span className="strength-rate is-low">{percent(subject.rate, 0)}</span>
                      </div>
                    ))
                  ) : (
                    <p className="muted-copy">暂无明显薄弱学科。</p>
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
                  让 Zomi 制定{analysis.weaknesses[0].name}提升计划
                  <Icon name="arrow_forward" size={16} />
                </button>
              ) : null}
            </article>

            <article className="card subjects-card">
              <div className="card-head">
                <div>
                  <span className="card-eyebrow">单科表现</span>
                  <h3>各科得分率</h3>
                </div>
                <span className="card-note">竖线为年级均分</span>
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
                  <span className="card-eyebrow">考试档案</span>
                  <h3>最近记录</h3>
                </div>
                <button type="button" className="text-link" onClick={() => app.openExamForm(null)}>
                  <Icon name="add" size={16} />
                  添加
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
                          {exam.gradeRank != null ? `年排 ${exam.gradeRank}` : '未填排名'}
                          {exam.classRank != null ? ` · 班排 ${exam.classRank}` : ''}
                        </span>
                      </span>
                      <span className="recent-score">
                        {total.score}
                        <small>/{total.full}</small>
                      </span>
                      <span className={`recent-delta ${delta !== null && delta < 0 ? 'is-down' : ''}`.trim()}>
                        {delta === null ? '首次' : `${delta >= 0 ? '+' : ''}${(delta * 100).toFixed(1)}%`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </article>

            <article className="card materials-mini-card">
              <div className="card-head">
                <div>
                  <span className="card-eyebrow">资料库</span>
                  <h3>最近上传</h3>
                </div>
                <button type="button" className="text-link" onClick={() => app.openUpload('study')}>
                  <Icon name="upload" size={16} />
                  上传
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
                  <p>把试卷、答题卡或笔记放进来，Zomi 可以结合资料给建议。</p>
                  <SecondaryButton icon="upload_file" onClick={() => app.openUpload('paper')}>
                    上传第一份资料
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
          问问 Zomi：MiLearn 怎么用？
        </button>
      ) : null}
    </div>
  );
}
