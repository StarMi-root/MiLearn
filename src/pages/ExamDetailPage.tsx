import { useMemo, useState } from 'react';
import {
  SUBJECTS,
  examStageMeta,
  inferExamStage,
  materialCategoryMeta,
  subjectMeta,
} from '../constants';
import {
  analyzeExam,
  buildLocalInsights,
  sortExams,
  trendLabel,
} from '../lib/analysis';
import { formatDate, percent, signed } from '../lib/format';
import { useApp } from '../store/AppStore';
import type { SubjectId } from '../types';
import { Icon, GhostButton, PrimaryButton, SecondaryButton } from '../components/Icon';
import { LineChart, CompareBar } from '../components/Charts';
import { EmptyState } from '../components/EmptyState';
import { MenuAnchor, type MenuAction } from '../components/Menu';

type Focus = 'total' | SubjectId;

export function ExamDetailPage() {
  const app = useApp();
  const exam = useMemo(
    () => app.exams.find((e) => e.id === app.route.id) ?? null,
    [app.exams, app.route.id],
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const [focus, setFocus] = useState<Focus>('total');

  const analysis = useMemo(
    () => (exam ? analyzeExam(exam, app.exams) : null),
    [exam, app.exams],
  );

  const trend = useMemo(() => {
    if (!exam) return { labels: [] as string[], my: [] as (number | null)[], avg: [] as (number | null)[], highest: [] as (number | null)[] };
    const list = sortExams(app.exams);
    if (focus === 'total') {
      return {
        labels: list.map((e) => e.name),
        my: list.map((e) => {
          const a = analyzeExam(e, app.exams);
          return a.totalRate;
        }),
        avg: list.map((e) => {
          const a = analyzeExam(e, app.exams);
          return a.gradeAverageTotal != null ? a.gradeAverageTotal / a.totalFull : null;
        }),
        highest: list.map((e) => {
          const a = analyzeExam(e, app.exams);
          return a.highestTotal != null ? a.highestTotal / a.totalFull : null;
        }),
      };
    }
    const points = list
      .map((e) => {
        const data = e.subjects[focus];
        if (!data || data.score === null) return null;
        const meta = subjectMeta(focus);
        const full = data.fullScore || meta.defaultFull;
        return {
          label: e.name,
          my: data.score / full,
          avg: data.gradeAverage != null ? data.gradeAverage / full : null,
          highest: data.highest != null ? data.highest / full : null,
        };
      })
      .filter((p): p is NonNullable<typeof p> => p !== null);
    return {
      labels: points.map((p) => p.label),
      my: points.map((p) => p.my),
      avg: points.map((p) => p.avg),
      highest: points.map((p) => p.highest),
    };
  }, [app.exams, focus, exam]);

  if (!exam || !analysis) {
    return (
      <div className="page">
        <EmptyState
          icon="search_off"
          title="找不到这场考试"
          description="它可能已经被删除，或链接不完整。回到首页查看现有考试。"
          actionLabel="返回首页"
          onAction={() => app.navigate('home')}
        />
      </div>
    );
  }

  const stageMeta = examStageMeta(inferExamStage(exam));
  const relatedMaterials = app.materials.filter((m) => m.examId === exam.id);
  const insights = buildLocalInsights(analysis);
  const menuActions: MenuAction[] = [
    { label: '编辑这场考试', icon: 'edit', onClick: () => app.openExamForm(exam) },
    {
      label: exam.favorite ? '取消收藏' : '收藏这场考试',
      icon: exam.favorite ? 'star' : 'star_border',
      onClick: () => void app.toggleExamFavorite(exam.id),
    },
    { label: '上传关联资料', icon: 'upload_file', onClick: () => app.openUpload('paper') },
    {
      label: '删除这场考试',
      icon: 'delete',
      danger: true,
      divider: true,
      onClick: () =>
        app.requestConfirm({
          title: '删除这场考试？',
          message: `「${exam.name}」的成绩与分析将永久删除，关联资料会保留但取消关联。`,
          confirmLabel: '删除',
          danger: true,
          onConfirm: () => app.deleteExam(exam.id),
        }),
    },
  ];

  return (
    <div className="page exam-detail-page">
      <button type="button" className="page-back" onClick={() => app.back('home')}>
        <Icon name="arrow_back" size={18} />
        返回
      </button>
      <section className="exam-hero-card">
        <div className="exam-hero-decoration" aria-hidden="true" />
        <div className="exam-hero-copy">
          <span className="hero-eyebrow">
            {formatDate(exam.date)}
            {exam.favorite ? ' · 已收藏' : ''}
          </span>
          <h2>{exam.name}</h2>
          <div className="exam-meta-chips">
            <span className="hero-chip">
              <Icon name="school" size={14} />
              {stageMeta.label}模式
            </span>
            <span className="hero-chip">
              <Icon name="menu_book" size={14} />
              {analysis.subjects.length} 个科目 · 满分 {analysis.totalFull}
            </span>
            {exam.gradeRank != null ? (
              <span className="hero-chip">
                <Icon name="military_tech" size={14} />
                年级第 {exam.gradeRank} 名
              </span>
            ) : null}
            {exam.classRank != null ? (
              <span className="hero-chip">
                <Icon name="groups" size={14} />
                班级第 {exam.classRank} 名
              </span>
            ) : null}
            {analysis.previous ? (
              <span className="hero-chip">
                <Icon name="history" size={14} />
                上次：{analysis.previous.name}
              </span>
            ) : null}
          </div>
          <div className="hero-actions">
            <PrimaryButton icon="edit" onClick={() => app.openExamForm(exam)}>
              编辑成绩
            </PrimaryButton>
            <SecondaryButton
              icon="auto_awesome"
              onClick={() =>
                app.openZomi(
                  `请深入分析「${exam.name}」：结合各科得分、年级均分与排名，告诉我优势、问题和下一步最具体的行动。`,
                )
              }
            >
              Zomi 复盘
            </SecondaryButton>
            <div className="menu-anchor" data-menu-trigger>
              <button
                type="button"
                className="icon-ghost on-hero"
                aria-label="更多考试操作"
                onClick={() => setMenuOpen((v) => !v)}
              >
                <Icon name="more_vert" size={22} />
              </button>
              <MenuAnchor
                open={menuOpen}
                onClose={() => setMenuOpen(false)}
                actions={menuActions}
              />
            </div>
          </div>
        </div>
        <div className="exam-hero-score">
          <div
            className="hero-ring is-large"
            style={{ ['--progress' as string]: `${Math.round(analysis.totalRate * 360)}deg` }}
          >
            <div className="hero-ring-inner">
              <span>总分</span>
              <strong>{analysis.totalScore}</strong>
              <small>/ {analysis.totalFull}</small>
            </div>
          </div>
          <div className="exam-hero-delta">
            {analysis.deltaAvgTotal != null ? (
              <>
                <Icon
                  name={analysis.deltaAvgTotal >= 0 ? 'trending_up' : 'trending_down'}
                  size={18}
                />
                {analysis.deltaAvgTotal >= 0 ? '高于' : '低于'}年级均分{' '}
                {Math.abs(Number(analysis.deltaAvgTotal.toFixed(1)))} 分
              </>
            ) : (
              <>
                <Icon name="percent" size={18} />
                得分率 {percent(analysis.totalRate, 1)}
              </>
            )}
          </div>
        </div>
      </section>

      <section className="exam-stat-grid">
        <article className="exam-stat card">
          <span className="exam-stat-label">得分率</span>
          <strong>{percent(analysis.totalRate, 1)}</strong>
          <span className="exam-stat-foot">
            {analysis.scoreTrend == null
              ? '首次记录'
              : `${analysis.scoreTrend >= 0 ? '较上次 +' : '较上次 '}${(analysis.scoreTrend * 100).toFixed(1)}%`}
          </span>
        </article>
        <article className="exam-stat card">
          <span className="exam-stat-label">年级均分</span>
          <strong>
            {analysis.deltaAvgTotal == null
              ? analysis.gradeAverageTotal != null
                ? Number(analysis.gradeAverageTotal.toFixed(1))
                : '—'
              : analysis.deltaAvgTotal >= 0
                ? `${analysis.totalScore - analysis.deltaAvgTotal}`
                : `${analysis.totalScore - analysis.deltaAvgTotal}`}
          </strong>
          <span className="exam-stat-foot">
            {analysis.deltaAvgTotal == null ? '补充各科均分后显示' : '各科年级均分之和'}
          </span>
        </article>
        <article className="exam-stat card">
          <span className="exam-stat-label">优势学科</span>
          <strong className="stat-subject">{analysis.strengths[0]?.name ?? '—'}</strong>
          <span className="exam-stat-foot">
            {analysis.strengths[0] ? `${analysis.strengths[0].score} 分 · ${percent(analysis.strengths[0].rate, 0)}` : '补充更多成绩'}
          </span>
        </article>
        <article className="exam-stat card">
          <span className="exam-stat-label">优先提升</span>
          <strong className="stat-subject">{analysis.weaknesses[0]?.name ?? '—'}</strong>
          <span className="exam-stat-foot">
            {analysis.weaknesses[0]
              ? `${analysis.weaknesses[0].score} 分${
                  analysis.weaknesses[0].deltaAvg != null
                    ? ` · 距均分 ${signed(analysis.weaknesses[0].deltaAvg)}`
                    : ''
                }`
              : '暂无明显薄弱学科'}
          </span>
        </article>
      </section>

      <div className="exam-detail-grid">
        <article className="card chart-card">
          <div className="card-head">
            <div>
              <span className="card-eyebrow">趋势对照</span>
              <h3>{focus === 'total' ? '总分' : subjectMeta(focus).name}成绩变化</h3>
            </div>
          </div>
          <div className="chip-row">
            <button
              type="button"
              className={`chip ${focus === 'total' ? 'is-selected' : ''}`.trim()}
              onClick={() => setFocus('total')}
            >
              总分
            </button>
            {analysis.subjects.map((subject) => (
              <button
                key={subject.id}
                type="button"
                className={`chip ${focus === subject.id ? 'is-selected' : ''}`.trim()}
                onClick={() => setFocus(subject.id)}
              >
                {subject.name}
              </button>
            ))}
          </div>
          <LineChart
            labels={trend.labels}
            series={[
              { key: 'my', label: '我的得分率', color: 'var(--md-sys-color-primary)', values: trend.my, area: true },
              { key: 'avg', label: '年级均分', color: 'var(--md-sys-color-tertiary)', values: trend.avg, dashed: true },
              { key: 'highest', label: '年级最高', color: 'var(--md-sys-color-outline)', values: trend.highest, dashed: true },
            ]}
            height={278}
            yDomain={[0, 1]}
            ariaLabel="单科成绩趋势"
          />
        </article>

        <article className="card exam-insight-card">
          <div className="card-head">
            <div className="zomi-card-title">
              <span className="zomi-mini-orb">
                <Icon name="auto_awesome" size={18} filled />
              </span>
              <div>
                <span className="card-eyebrow">ZOMI 观察</span>
                <h3>这场考试的关键点</h3>
              </div>
            </div>
          </div>
          <ul className="insight-list is-compact">
            {insights.slice(0, 4).map((insight, index) => (
              <li key={index}>
                <span className="insight-index">{String(index + 1).padStart(2, '0')}</span>
                <p>{insight}</p>
              </li>
            ))}
          </ul>
          <div className="rank-trend-block">
            <div>
              <span>年级排名</span>
              <strong>{exam.gradeRank != null ? `#${exam.gradeRank}` : '未填写'}</strong>
            </div>
            <span className={`rank-trend-pill ${analysis.rankTrend != null && analysis.rankTrend < 0 ? 'is-down' : ''}`.trim()}>
              <Icon
                name={
                  analysis.rankTrend == null
                    ? 'remove'
                    : analysis.rankTrend > 0
                      ? 'arrow_upward'
                      : analysis.rankTrend < 0
                        ? 'arrow_downward'
                        : 'drag_handle'
                }
                size={15}
              />
              {analysis.rankTrend == null
                ? '暂无对比'
                : analysis.rankTrend === 0
                  ? '持平'
                  : `${Math.abs(analysis.rankTrend)} 位`}
            </span>
          </div>
          <GhostButton
            icon="chat_bubble"
            onClick={() =>
              app.openZomi(
                analysis.weaknesses[0]
                  ? `请针对「${exam.name}」里的${analysis.weaknesses[0].name}，分析可能原因并给出下一次考试前的训练清单。`
                  : `请分析「${exam.name}」的成绩，给我三条下一步建议。`,
              )
            }
          >
            继续问 Zomi
          </GhostButton>
        </article>
      </div>

      <section>
        <div className="section-head">
          <div>
            <span className="section-eyebrow">单科详情</span>
            <h2>每一科的得分结构</h2>
            <p>竖线表示年级均分，虚线位置越高，说明该科整体表现越强。</p>
          </div>
        </div>
        <div className="subject-detail-grid">
          {analysis.subjects.map((subject) => {
            const meta = subjectMeta(subject.id);
            const weak = subject.deltaAvgRate != null && subject.deltaAvgRate < -0.02;
            return (
              <article className="subject-detail card" key={subject.id}>
                <div className="subject-detail-head">
                  <span className="subject-icon-tonal">
                    <Icon name={meta.icon} size={20} />
                  </span>
                  <div>
                    <h3>{subject.name}</h3>
                    <span className={`subject-trend ${weak ? 'is-low' : ''}`.trim()}>
                      {trendLabel(subject.rateTrend)}
                    </span>
                  </div>
                  <strong className="subject-detail-score">
                    {subject.score}
                    <small>/{subject.fullScore}</small>
                  </strong>
                </div>
                <CompareBar
                  rate={subject.rate}
                  averageRate={
                    subject.gradeAverage != null ? subject.gradeAverage / subject.fullScore : null
                  }
                  tone={weak ? 'error' : 'primary'}
                />
                <div className="subject-metric-grid">
                  <div>
                    <span>得分率</span>
                    <strong>{percent(subject.rate, 1)}</strong>
                  </div>
                  <div>
                    <span>年级均分</span>
                    <strong>{subject.gradeAverage ?? '—'}</strong>
                  </div>
                  <div>
                    <span>与均分差</span>
                    <strong className={weak ? 'is-low' : 'is-high'}>
                      {subject.deltaAvg != null ? signed(subject.deltaAvg) : '—'}
                    </strong>
                  </div>
                  <div>
                    <span>年级排名</span>
                    <strong>{subject.gradeRank != null ? `#${subject.gradeRank}` : '—'}</strong>
                  </div>
                </div>
                <div className="subject-detail-foot">
                  <span>
                    {subject.highest != null
                      ? `年级最高 ${subject.highest} · 差距 ${Math.max(0, Number((subject.highest - subject.score).toFixed(1)))}`
                      : subject.classRank != null
                        ? `班级排名 #${subject.classRank}`
                        : '补充最高分与排名'}
                  </span>
                  <button
                    type="button"
                    className="text-link"
                    onClick={() =>
                      app.openZomi(`请分析我的${subject.name}成绩（${subject.score}/${subject.fullScore}），告诉我最值得优先补的一个点。`)
                    }
                  >
                    问 Zomi
                    <Icon name="arrow_outward" size={14} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <div className="exam-bottom-grid">
        <article className="card">
          <div className="card-head">
            <div>
              <span className="card-eyebrow">考试备注</span>
              <h3>当时的想法</h3>
            </div>
            <button type="button" className="text-link" onClick={() => app.openExamForm(exam)}>
              <Icon name="edit" size={15} />
              编辑
            </button>
          </div>
          {exam.notes ? (
            <p className="exam-notes-text">{exam.notes}</p>
          ) : (
            <div className="mini-empty">
              <Icon name="sticky_note_2" size={26} />
              <p>还没有备注。记录考试状态、失误原因或目标，下次复盘时更有线索。</p>
              <SecondaryButton icon="edit_note" onClick={() => app.openExamForm(exam)}>
                写一条备注
              </SecondaryButton>
            </div>
          )}
        </article>

        <article className="card">
          <div className="card-head">
            <div>
              <span className="card-eyebrow">关联资料</span>
              <h3>这场考试的试卷与笔记</h3>
            </div>
            <button type="button" className="text-link" onClick={() => app.openUpload('paper')}>
              <Icon name="upload" size={15} />
              上传
            </button>
          </div>
          {relatedMaterials.length ? (
            <div className="mini-material-list">
              {relatedMaterials.map((material) => {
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
              <Icon name="attach_file" size={26} />
              <p>上传这次考试的试卷或答题卡，Zomi 可以结合题目给出更具体的复盘。</p>
              <SecondaryButton icon="upload_file" onClick={() => app.openUpload('paper')}>
                上传试卷
              </SecondaryButton>
            </div>
          )}
        </article>
      </div>

      <p className="page-footnote">
        成绩与资料保存在本机缓存并同步到你的 MiLearn 后端 · 你可以随时编辑或删除这场考试
      </p>
    </div>
  );
}
