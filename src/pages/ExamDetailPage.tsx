import { useMemo, useState } from 'react';
import {
  examStageMeta,
  inferExamStage,
  materialCategoryMeta,
  subjectMeta,
} from '../constants';
import {
  analyzeExam,
  buildLocalInsights,
  sortExams,
} from '../lib/analysis';
import { formatDate, percent, signed } from '../lib/format';
import { useApp } from '../store/AppStore';
import type { SubjectId } from '../types';
import { Icon, GhostButton, PrimaryButton, SecondaryButton } from '../components/Icon';
import { LineChart, CompareBar } from '../components/Charts';
import { EmptyState } from '../components/EmptyState';
import { MenuAnchor, type MenuAction } from '../components/Menu';
import { useTranslation } from '../hooks/useTranslation';
import { t } from '../lib/i18n';
import { trendText } from '../lib/trendText';

type Focus = 'total' | SubjectId;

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

export function ExamDetailPage() {
  const app = useApp();
  const { t } = useTranslation();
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
          title={t('examNotFoundTitle')}
          description={t('examNotFoundDesc')}
          actionLabel={t('examBackHome')}
          onAction={() => app.navigate('home')}
        />
      </div>
    );
  }

  const stageMeta = examStageMeta(inferExamStage(exam));
  const relatedMaterials = app.materials.filter((m) => m.examId === exam.id);
  const insights = buildLocalInsights(analysis);
  const subjectName = (id: string) => t(SUBJECT_I18N_KEYS[id] ?? 'subjectChinese');
  const menuActions: MenuAction[] = [
    { label: t('examMenuEdit'), icon: 'edit', onClick: () => app.openExamForm(exam) },
    {
      label: exam.favorite ? t('examMenuUnfavorite') : t('examMenuFavorite'),
      icon: exam.favorite ? 'star' : 'star_border',
      onClick: () => void app.toggleExamFavorite(exam.id),
    },
    { label: t('examMenuUpload'), icon: 'upload_file', onClick: () => app.openUpload('paper') },
    {
      label: t('examMenuDelete'),
      icon: 'delete',
      danger: true,
      divider: true,
      onClick: () =>
        app.requestConfirm({
          title: t('examMenuDeleteTitle'),
          message: t('examMenuDeleteMessage').replace('{name}', exam.name),
          confirmLabel: t('examMenuDeleteConfirm'),
          danger: true,
          onConfirm: () => app.deleteExam(exam.id),
        }),
    },
  ];

  return (
    <div className="page exam-detail-page">
      <button type="button" className="page-back" onClick={() => app.back('home')}>
        <Icon name="arrow_back" size={18} />
        {t('examBackHome')}
      </button>
      <section className="exam-hero-card">
        <div className="exam-hero-decoration" aria-hidden="true" />
        <div className="exam-hero-copy">
          <span className="hero-eyebrow">
            {formatDate(exam.date)}
            {exam.favorite ? ` · ${t('examFavorable')}` : ''}
          </span>
          <h2>{exam.name}</h2>
          <div className="exam-meta-chips">
            <span className="hero-chip">
              <Icon name="school" size={14} />
              {stageMeta.label} {t('examModeSuffix')}
            </span>
            <span className="hero-chip">
              <Icon name="menu_book" size={14} />
              {analysis.subjects.length} {t('examSubjectsUnit')} · {t('examFullMarks')}{' '}
              {analysis.totalFull}
            </span>
            {exam.gradeRank != null ? (
              <span className="hero-chip">
                <Icon name="military_tech" size={14} />
                {t('examRankPrefixGrade')} {exam.gradeRank}
              </span>
            ) : null}
            {exam.classRank != null ? (
              <span className="hero-chip">
                <Icon name="groups" size={14} />
                {t('examRankPrefixClass')} {exam.classRank}
              </span>
            ) : null}
            {analysis.previous ? (
              <span className="hero-chip">
                <Icon name="history" size={14} />
                {t('examPreviousLabel')}: {analysis.previous.name}
              </span>
            ) : null}
          </div>
          <div className="hero-actions">
            <PrimaryButton icon="edit" onClick={() => app.openExamForm(exam)}>
              {t('examEditScore')}
            </PrimaryButton>
            <SecondaryButton
              icon="auto_awesome"
              onClick={() =>
                app.openZomi(
                  `请深入分析「${exam.name}」：结合各科得分、年级均分与排名，告诉我优势、问题和下一步最具体的行动。`,
                )
              }
            >
              {t('examZomiReview')}
            </SecondaryButton>
            <div className="menu-anchor" data-menu-trigger>
              <button
                type="button"
                className="icon-ghost on-hero"
                aria-label={t('examMoreActions')}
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
              <span>{t('examTotalLabel')}</span>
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
                {analysis.deltaAvgTotal >= 0 ? t('examAboveAverage') : t('examBelowAverage')}{' '}
                {Math.abs(Number(analysis.deltaAvgTotal.toFixed(1)))} {t('scoreUnit')}
              </>
            ) : (
              <>
                <Icon name="percent" size={18} />
                {t('examScoreRate')} {percent(analysis.totalRate, 1)}
              </>
            )}
          </div>
        </div>
      </section>

      <section className="exam-stat-grid">
        <article className="exam-stat card">
          <span className="exam-stat-label">{t('examScoreRate')}</span>
          <strong>{percent(analysis.totalRate, 1)}</strong>
          <span className="exam-stat-foot">
            {analysis.scoreTrend == null
              ? t('examRateFirst')
              : `${analysis.scoreTrend >= 0 ? t('examRateUp') : t('examRateDown')}${(
                  analysis.scoreTrend * 100
                ).toFixed(1)}%`}
          </span>
        </article>
        <article className="exam-stat card">
          <span className="exam-stat-label">{t('examGradeAvgLabel')}</span>
          <strong>
            {analysis.deltaAvgTotal == null
              ? analysis.gradeAverageTotal != null
                ? Number(analysis.gradeAverageTotal.toFixed(1))
                : '—'
              : `${analysis.totalScore - analysis.deltaAvgTotal}`}
          </strong>
          <span className="exam-stat-foot">
            {analysis.deltaAvgTotal == null
              ? t('examGradeAvgFoot')
              : t('examGradeAvgFootSum')}
          </span>
        </article>
        <article className="exam-stat card">
          <span className="exam-stat-label">{t('examStrengthsLabel')}</span>
          <strong className="stat-subject">
            {analysis.strengths[0] ? subjectName(analysis.strengths[0].id) : '—'}
          </strong>
          <span className="exam-stat-foot">
            {analysis.strengths[0]
              ? `${analysis.strengths[0].score} ${t('scoreUnit')} · ${percent(
                  analysis.strengths[0].rate,
                  0,
                )}`
              : t('examStrengthsFoot')}
          </span>
        </article>
        <article className="exam-stat card">
          <span className="exam-stat-label">{t('examImproveLabel')}</span>
          <strong className="stat-subject">
            {analysis.weaknesses[0] ? subjectName(analysis.weaknesses[0].id) : '—'}
          </strong>
          <span className="exam-stat-foot">
            {analysis.weaknesses[0]
              ? `${analysis.weaknesses[0].score} ${t('scoreUnit')}${
                  analysis.weaknesses[0].deltaAvg != null
                    ? ` · ${t('examGapPrefix')} ${signed(analysis.weaknesses[0].deltaAvg)}`
                    : ''
                }`
              : t('examImproveEmpty')}
          </span>
        </article>
      </section>

      <div className="exam-detail-grid">
        <article className="card chart-card">
          <div className="card-head">
            <div>
              <span className="card-eyebrow">{t('examTrendEyebrow')}</span>
              <h3>
                {focus === 'total' ? t('thisTotal') : subjectName(focus)} {t('examTrendTitleSuffix')}
              </h3>
            </div>
          </div>
          <div className="chip-row">
            <button
              type="button"
              className={`chip ${focus === 'total' ? 'is-selected' : ''}`.trim()}
              onClick={() => setFocus('total')}
            >
              {t('thisTotal')}
            </button>
            {analysis.subjects.map((subject) => (
              <button
                key={subject.id}
                type="button"
                className={`chip ${focus === subject.id ? 'is-selected' : ''}`.trim()}
                onClick={() => setFocus(subject.id)}
              >
                {subjectName(subject.id)}
              </button>
            ))}
          </div>
          <LineChart
            labels={trend.labels}
            series={[
              { key: 'my', label: t('analysisSeriesMyRate'), color: 'var(--md-sys-color-primary)', values: trend.my, area: true },
              { key: 'avg', label: t('analysisSeriesGradeAverage'), color: 'var(--md-sys-color-tertiary)', values: trend.avg, dashed: true },
              { key: 'highest', label: t('analysisSeriesGradeHighest'), color: 'var(--md-sys-color-outline)', values: trend.highest, dashed: true },
            ]}
            height={278}
            yDomain={[0, 1]}
            ariaLabel={t('examTrendAria')}
          />
        </article>

        <article className="card exam-insight-card">
          <div className="card-head">
            <div className="zomi-card-title">
              <span className="zomi-mini-orb">
                <Icon name="auto_awesome" size={18} filled />
              </span>
              <div>
                <span className="card-eyebrow">{t('examZomiEyebrow')}</span>
                <h3>{t('examZomiTitle')}</h3>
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
              <span>{t('examRankLabel')}</span>
              <strong>{exam.gradeRank != null ? `#${exam.gradeRank}` : t('notFilled')}</strong>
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
                ? t('noComparison')
                : analysis.rankTrend === 0
                  ? t('flat')
                  : `${Math.abs(analysis.rankTrend)} ${t('places')}`}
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
            {t('examContinueZomi')}
          </GhostButton>
        </article>
      </div>

      <section>
        <div className="section-head">
          <div>
            <span className="section-eyebrow">{t('examSubjectSectionEyebrow')}</span>
            <h2>{t('examSubjectSectionTitle')}</h2>
            <p>{t('examSubjectSectionDesc')}</p>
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
                    <h3>{subjectName(subject.id)}</h3>
                    <span className={`subject-trend ${weak ? 'is-low' : ''}`.trim()}>
                      {trendText(t, subject.rateTrend)}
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
                    <span>{t('examMetricRate')}</span>
                    <strong>{percent(subject.rate, 1)}</strong>
                  </div>
                  <div>
                    <span>{t('examMetricGradeAvg')}</span>
                    <strong>{subject.gradeAverage ?? '—'}</strong>
                  </div>
                  <div>
                    <span>{t('examMetricDiff')}</span>
                    <strong className={weak ? 'is-low' : 'is-high'}>
                      {subject.deltaAvg != null ? signed(subject.deltaAvg) : '—'}
                    </strong>
                  </div>
                  <div>
                    <span>{t('examMetricGradeRank')}</span>
                    <strong>{subject.gradeRank != null ? `#${subject.gradeRank}` : '—'}</strong>
                  </div>
                </div>
                <div className="subject-detail-foot">
                  <span>
                    {subject.highest != null
                      ? `${t('examHighestPrefix')} ${subject.highest} · ${t('examGapPrefix')} ${Math.max(
                          0,
                          Number((subject.highest - subject.score).toFixed(1)),
                        )}`
                      : subject.classRank != null
                        ? `${t('examClassRankLabel')} #${subject.classRank}`
                        : t('examSubjectFootFallback')}
                  </span>
                  <button
                    type="button"
                    className="text-link"
                    onClick={() =>
                      app.openZomi(`请分析我的${subject.name}成绩（${subject.score}/${subject.fullScore}），告诉我最值得优先补的一个点。`)
                    }
                  >
                    {t('examSubjectAskZomi')}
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
              <span className="card-eyebrow">{t('examNotesEyebrow')}</span>
              <h3>{t('examNotesTitle')}</h3>
            </div>
            <button type="button" className="text-link" onClick={() => app.openExamForm(exam)}>
              <Icon name="edit" size={15} />
              {t('examNotesEdit')}
            </button>
          </div>
          {exam.notes ? (
            <p className="exam-notes-text">{exam.notes}</p>
          ) : (
            <div className="mini-empty">
              <Icon name="sticky_note_2" size={26} />
              <p>{t('examNotesEmpty')}</p>
              <SecondaryButton icon="edit_note" onClick={() => app.openExamForm(exam)}>
                {t('examNotesCta')}
              </SecondaryButton>
            </div>
          )}
        </article>

        <article className="card">
          <div className="card-head">
            <div>
              <span className="card-eyebrow">{t('examMaterialsEyebrow')}</span>
              <h3>{t('examMaterialsTitle')}</h3>
            </div>
            <button type="button" className="text-link" onClick={() => app.openUpload('paper')}>
              <Icon name="upload" size={15} />
              {t('examMaterialsUpload')}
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
              <p>{t('examMaterialsEmpty')}</p>
              <SecondaryButton icon="upload_file" onClick={() => app.openUpload('paper')}>
                {t('examMaterialsUploadCta')}
              </SecondaryButton>
            </div>
          )}
        </article>
      </div>

      <p className="page-footnote">{t('examFootnote')}</p>
    </div>
  );
}