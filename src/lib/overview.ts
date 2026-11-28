import { SUBJECTS, subjectMeta } from '../constants';
import type { Exam, SubjectId } from '../types';
import { computeTotal, sortExams } from './analysis';
import { ratio } from './format';

export type OverviewScope = 'all' | SubjectId;

export interface OverviewAttempt {
  examId: string;
  examName: string;
  date: string;
  score: number;
  fullScore: number;
  rate: number;
  gradeAverageRate: number | null;
  highestRate: number | null;
  gradeRank: number | null;
  classRank: number | null;
}

export interface SubjectOverview {
  id: SubjectId;
  name: string;
  icon: string;
  color: string;
  attempts: OverviewAttempt[];
  attemptCount: number;
  totalScore: number;
  totalFull: number;
  rate: number;
  lostPoints: number;
  gradeAverageRate: number | null;
  deltaAvgRate: number | null;
  avgGradeRank: number | null;
  avgClassRank: number | null;
  best: OverviewAttempt | null;
  worst: OverviewAttempt | null;
  trend: number | null;
  volatility: number | null;
}

export interface LearningOverview {
  scope: OverviewScope;
  examCount: number;
  subjectCount: number;
  totalScore: number;
  totalFull: number;
  rate: number;
  lostPoints: number;
  timeline: OverviewAttempt[];
  movingAverage: (number | null)[];
  trend: number | null;
  volatility: number | null;
  subjects: SubjectOverview[];
  activeSubject: SubjectOverview | null;
  strongest: SubjectOverview | null;
  weakest: SubjectOverview | null;
}

export const SUBJECT_CHART_COLORS: Record<SubjectId, string> = {
  chinese: 'var(--md-sys-color-primary)',
  geography:
    'color-mix(in srgb, var(--md-sys-color-primary) 52%, var(--md-sys-color-primary-container))',
  english: 'var(--md-sys-color-secondary)',
  history:
    'color-mix(in srgb, var(--md-sys-color-secondary) 50%, var(--md-sys-color-secondary-container))',
  math: 'var(--md-sys-color-tertiary)',
  biology:
    'color-mix(in srgb, var(--md-sys-color-tertiary) 47%, var(--md-sys-color-tertiary-container))',
  physics: 'var(--md-sys-color-error)',
  politics:
    'color-mix(in srgb, var(--md-sys-color-error) 52%, var(--md-sys-color-error-container))',
  chemistry: 'var(--md-sys-color-on-surface-variant)',
};

export function subjectChartColor(id: SubjectId): string {
  return SUBJECT_CHART_COLORS[id];
}

function averageNumber(values: (number | null)[]): number | null {
  const valid = values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
  if (!valid.length) return null;
  return valid.reduce((sum, value) => sum + value, 0) / valid.length;
}

function standardDeviation(values: number[]): number | null {
  if (values.length < 2) return null;
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance =
    values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

function movingAverage(values: number[], window = 3): (number | null)[] {
  return values.map((_, index) => {
    if (index + 1 < window) return null;
    const slice = values.slice(index + 1 - window, index + 1);
    return slice.reduce((sum, value) => sum + value, 0) / slice.length;
  });
}

/** 用线性拟合估算从首场到最近一场的得分率变化。 */
function linearTrendChange(values: number[]): number | null {
  if (values.length < 2) return null;
  const n = values.length;
  const meanX = (n - 1) / 2;
  const meanY = values.reduce((sum, value) => sum + value, 0) / n;
  let numerator = 0;
  let denominator = 0;
  values.forEach((value, index) => {
    numerator += (index - meanX) * (value - meanY);
    denominator += (index - meanX) ** 2;
  });
  if (denominator === 0) return null;
  return (numerator / denominator) * (n - 1);
}

function attemptFromExam(exam: Exam, id: SubjectId): OverviewAttempt | null {
  const data = exam.subjects[id];
  if (!data || data.score === null || data.score === undefined || !Number.isFinite(data.score)) {
    return null;
  }
  const meta = subjectMeta(id);
  const fullScore = data.fullScore || meta.defaultFull;
  return {
    examId: exam.id,
    examName: exam.name,
    date: exam.date,
    score: data.score,
    fullScore,
    rate: ratio(data.score, fullScore),
    gradeAverageRate:
      typeof data.gradeAverage === 'number' ? ratio(data.gradeAverage, fullScore) : null,
    highestRate: typeof data.highest === 'number' ? ratio(data.highest, fullScore) : null,
    gradeRank: typeof data.gradeRank === 'number' ? data.gradeRank : null,
    classRank: typeof data.classRank === 'number' ? data.classRank : null,
  };
}

export function buildSubjectOverviews(exams: Exam[]): SubjectOverview[] {
  const sorted = sortExams(exams);
  return SUBJECTS.flatMap((meta) => {
    const attempts = sorted
      .map((exam) => attemptFromExam(exam, meta.id))
      .filter((attempt): attempt is OverviewAttempt => attempt !== null);
    if (!attempts.length) return [];

    const totalScore = attempts.reduce((sum, attempt) => sum + attempt.score, 0);
    const totalFull = attempts.reduce((sum, attempt) => sum + attempt.fullScore, 0);
    const rate = ratio(totalScore, totalFull);
    const lostPoints = attempts.reduce(
      (sum, attempt) => sum + Math.max(0, attempt.fullScore - attempt.score),
      0,
    );
    const withAverage = attempts.filter((attempt) => attempt.gradeAverageRate !== null);
    const withAverageFull = withAverage.reduce((sum, attempt) => sum + attempt.fullScore, 0);
    const withAverageScore = withAverage.reduce((sum, attempt) => sum + attempt.score, 0);
    const gradeAverageRate = withAverage.length
      ? withAverage.reduce(
          (sum, attempt) => sum + (attempt.gradeAverageRate ?? 0) * attempt.fullScore,
          0,
        ) / withAverageFull
      : null;
    const comparableRate = withAverageFull > 0 ? withAverageScore / withAverageFull : null;
    const sortedByRate = [...attempts].sort((a, b) => b.rate - a.rate);
    const rates = attempts.map((attempt) => attempt.rate);

    return [
      {
        id: meta.id,
        name: meta.name,
        icon: meta.icon,
        color: subjectChartColor(meta.id),
        attempts,
        attemptCount: attempts.length,
        totalScore,
        totalFull,
        rate,
        lostPoints,
        gradeAverageRate,
        deltaAvgRate:
          comparableRate !== null && gradeAverageRate !== null
            ? comparableRate - gradeAverageRate
            : null,
        avgGradeRank: averageNumber(attempts.map((attempt) => attempt.gradeRank)),
        avgClassRank: averageNumber(attempts.map((attempt) => attempt.classRank)),
        best: sortedByRate[0] ?? null,
        worst: sortedByRate[sortedByRate.length - 1] ?? null,
        trend: linearTrendChange(rates),
        volatility: standardDeviation(rates),
      },
    ];
  });
}

export function buildLearningOverview(
  exams: Exam[],
  scope: OverviewScope = 'all',
): LearningOverview {
  const sorted = sortExams(exams);
  const subjects = buildSubjectOverviews(sorted);
  const activeSubject =
    scope === 'all' ? null : subjects.find((subject) => subject.id === scope) ?? null;

  const timeline: OverviewAttempt[] =
    scope === 'all'
      ? sorted.flatMap((exam) => {
          const total = computeTotal(exam);
          if (total.full <= 0) return [];
          return [
            {
              examId: exam.id,
              examName: exam.name,
              date: exam.date,
              score: total.score,
              fullScore: total.full,
              rate: total.rate,
              gradeAverageRate: null,
              highestRate: null,
              gradeRank: null,
              classRank: null,
            },
          ];
        })
      : activeSubject?.attempts ?? [];

  const totalScore = timeline.reduce((sum, point) => sum + point.score, 0);
  const totalFull = timeline.reduce((sum, point) => sum + point.fullScore, 0);
  const rate = ratio(totalScore, totalFull);
  const lostPoints =
    scope === 'all'
      ? subjects.reduce((sum, subject) => sum + subject.lostPoints, 0)
      : activeSubject?.lostPoints ?? 0;
  const rates = timeline.map((point) => point.rate);
  const rankedSubjects = [...subjects].sort((a, b) => b.rate - a.rate);

  return {
    scope,
    examCount: scope === 'all' ? timeline.length : activeSubject?.attemptCount ?? 0,
    subjectCount: scope === 'all' ? subjects.length : activeSubject ? 1 : 0,
    totalScore,
    totalFull,
    rate,
    lostPoints,
    timeline,
    movingAverage: movingAverage(rates, 3),
    trend: linearTrendChange(rates),
    volatility: standardDeviation(rates),
    subjects,
    activeSubject,
    strongest: rankedSubjects[0] ?? null,
    weakest: rankedSubjects[rankedSubjects.length - 1] ?? null,
  };
}
