import { SUBJECTS, subjectMeta } from '../constants';
import type {
  Exam,
  ExamAnalysis,
  SubjectComparison,
  SubjectId,
  SubjectScore,
} from '../types';
import { ratio, signed } from './format';

export function sortExams(exams: Exam[]): Exam[] {
  return [...exams].sort(
    (a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt),
  );
}

export function getLatestExam(exams: Exam[]): Exam | null {
  const sorted = sortExams(exams);
  return sorted.length ? sorted[sorted.length - 1] : null;
}

export function getExamById(exams: Exam[], id: string | null | undefined): Exam | null {
  if (!id) return null;
  return exams.find((e) => e.id === id) ?? null;
}

export function presentSubjects(exam: Exam): { id: SubjectId; meta: ReturnType<typeof subjectMeta>; data: SubjectScore }[] {
  return SUBJECTS.filter((meta) => {
    const data = exam.subjects[meta.id];
    return data && data.score !== null && data.score !== undefined && Number.isFinite(data.score);
  }).map((meta) => ({ id: meta.id, meta, data: exam.subjects[meta.id]! }));
}

export function computeTotal(exam: Exam): { score: number; full: number; rate: number } {
  const subjects = presentSubjects(exam);
  const score = subjects.reduce((sum, s) => sum + (s.data.score ?? 0), 0);
  const full = subjects.reduce((sum, s) => sum + (s.data.fullScore || s.meta.defaultFull), 0);
  return { score, full, rate: full > 0 ? score / full : 0 };
}

function findPreviousExam(exams: Exam[], exam: Exam): Exam | null {
  const sorted = sortExams(exams);
  const index = sorted.findIndex((e) => e.id === exam.id);
  return index > 0 ? sorted[index - 1] : null;
}

export function analyzeExam(exam: Exam, exams: Exam[]): ExamAnalysis {
  const previous = findPreviousExam(exams, exam);
  const subjects: SubjectComparison[] = presentSubjects(exam).map(({ id, meta, data }) => {
    const fullScore = data.fullScore || meta.defaultFull;
    const score = data.score ?? 0;
    const rate = ratio(score, fullScore);
    const gradeAverage = typeof data.gradeAverage === 'number' ? data.gradeAverage : null;
    const highest = typeof data.highest === 'number' ? data.highest : null;
    const prevScore = previous?.subjects[id]?.score;
    const prevFull = previous?.subjects[id]?.fullScore || meta.defaultFull;
    const previousRate =
      typeof prevScore === 'number' ? ratio(prevScore, prevFull) : null;
    return {
      id,
      name: meta.name,
      score,
      fullScore,
      rate,
      gradeAverage,
      highest,
      deltaAvg: gradeAverage !== null ? score - gradeAverage : null,
      deltaAvgRate: gradeAverage !== null ? rate - ratio(gradeAverage, fullScore) : null,
      classRank: typeof data.classRank === 'number' ? data.classRank : null,
      gradeRank: typeof data.gradeRank === 'number' ? data.gradeRank : null,
      previousRate,
      rateTrend: previousRate !== null ? rate - previousRate : null,
      hasMetrics: gradeAverage !== null || highest !== null,
    };
  });

  const totalScore = subjects.reduce((sum, s) => sum + s.score, 0);
  const totalFull = subjects.reduce((sum, s) => sum + s.fullScore, 0);
  const totalRate = totalFull > 0 ? totalScore / totalFull : 0;

  const allHaveAvg = subjects.length > 0 && subjects.every((s) => s.gradeAverage !== null);
  const allHaveHighest = subjects.length > 0 && subjects.every((s) => s.highest !== null);
  const gradeAverageTotal = allHaveAvg
    ? subjects.reduce((sum, s) => sum + (s.gradeAverage ?? 0), 0)
    : null;
  const highestTotal = allHaveHighest
    ? subjects.reduce((sum, s) => sum + (s.highest ?? 0), 0)
    : null;

  const ranked = [...subjects].sort((a, b) => {
    const aKey = a.deltaAvgRate ?? a.rate;
    const bKey = b.deltaAvgRate ?? b.rate;
    return bKey - aKey;
  });
  const strengths = ranked.slice(0, Math.min(2, ranked.length));
  const weaknesses = ranked
    .slice(Math.max(0, ranked.length - 2))
    .reverse()
    .filter((subject) => !strengths.includes(subject));

  const prevTotal = previous ? computeTotal(previous) : null;
  const scoreTrend = prevTotal ? totalRate - prevTotal.rate : null;
  const rankTrend =
    exam.gradeRank != null && previous?.gradeRank != null
      ? previous.gradeRank - exam.gradeRank
      : null;
  const classRankTrend =
    exam.classRank != null && previous?.classRank != null
      ? previous.classRank - exam.classRank
      : null;

  return {
    exam,
    totalScore,
    totalFull,
    totalRate,
    gradeAverageTotal,
    highestTotal,
    deltaAvgTotal: gradeAverageTotal !== null ? totalScore - gradeAverageTotal : null,
    deltaAvgRateTotal:
      gradeAverageTotal !== null && totalFull > 0
        ? (totalScore - gradeAverageTotal) / totalFull
        : null,
    subjects,
    strengths,
    weaknesses,
    previous,
    scoreTrend,
    rankTrend,
    classRankTrend,
  };
}

export function average(values: (number | null | undefined)[]): number | null {
  const valid = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (!valid.length) return null;
  return valid.reduce((a, b) => a + b, 0) / valid.length;
}

export function latestAnalysis(exams: Exam[], selectedId?: string | null): ExamAnalysis | null {
  const sorted = sortExams(exams);
  if (!sorted.length) return null;
  const selected = getExamById(exams, selectedId);
  const exam = selected ?? sorted[sorted.length - 1];
  return analyzeExam(exam, exams);
}

export interface TrendPoint {
  id: string;
  label: string;
  date: string;
  rate: number;
  score: number;
  fullScore: number;
}

export function subjectTrend(exams: Exam[], subjectId: SubjectId): TrendPoint[] {
  return sortExams(exams)
    .map((exam) => {
      const data = exam.subjects[subjectId];
      if (!data || data.score === null || data.score === undefined) return null;
      const meta = subjectMeta(subjectId);
      const fullScore = data.fullScore || meta.defaultFull;
      return {
        id: exam.id,
        label: exam.name,
        date: exam.date,
        rate: ratio(data.score, fullScore),
        score: data.score,
        fullScore,
      };
    })
    .filter((point): point is TrendPoint => point !== null);
}

export function totalTrend(exams: Exam[]): (TrendPoint & { rate: number })[] {
  return sortExams(exams).map((exam) => {
    const total = computeTotal(exam);
    return {
      id: exam.id,
      label: exam.name,
      date: exam.date,
      rate: total.rate,
      score: total.score,
      fullScore: total.full,
    };
  });
}

export function comparisonLabel(deltaRate: number | null): string {
  if (deltaRate === null) return '暂无年级均分';
  if (deltaRate >= 0.03) return '高于年级均分';
  if (deltaRate > -0.03) return '接近年级均分';
  return '低于年级均分';
}

export function trendLabel(trend: number | null): string {
  if (trend === null) return '首次记录';
  if (trend > 0.02) return '明显进步';
  if (trend > 0.005) return '稳步上升';
  if (trend < -0.02) return '有所回落';
  if (trend < -0.005) return '小幅下滑';
  return '保持稳定';
}

export function buildLocalInsights(analysis: ExamAnalysis): string[] {
  const insights: string[] = [];
  const exam = analysis.exam;
  const name = exam.name || '本次考试';

  if (analysis.deltaAvgRateTotal !== null) {
    if (analysis.deltaAvgRateTotal >= 0.03) {
      insights.push(
        `${name}总分${analysis.totalScore}分，高出年级均分${signed(
          analysis.deltaAvgTotal ?? 0,
        )}分，整体处在年级中上游，继续保持节奏。`,
      );
    } else if (analysis.deltaAvgRateTotal >= -0.03) {
      insights.push(
        `${name}总分${analysis.totalScore}分，与年级均分基本持平（${signed(
          analysis.deltaAvgTotal ?? 0,
        )}分），仍有稳定的提升空间。`,
      );
    } else {
      insights.push(
        `${name}总分${analysis.totalScore}分，低于年级均分${signed(
          -(analysis.deltaAvgTotal ?? 0),
        )}分。先找出失分最集中的学科，逐项拆解。`,
      );
    }
  } else {
    insights.push(
      `${name}总分${analysis.totalScore}分，得分率 ${(analysis.totalRate * 100).toFixed(
        1,
      )}%。补全年级均分后，Zomi 可以给出更精准的位次判断。`,
    );
  }

  if (analysis.scoreTrend !== null) {
    const pct = (analysis.scoreTrend * 100).toFixed(1);
    if (analysis.scoreTrend > 0.005) {
      insights.push(`相比上次考试，总分得分率提升 ${pct} 个百分点，进步趋势清晰。`);
    } else if (analysis.scoreTrend < -0.005) {
      insights.push(`相比上次考试，总分得分率下降 ${Math.abs(Number(pct))} 个百分点，需要关注状态波动。`);
    } else {
      insights.push('相比上次考试，整体得分率保持稳定，可以把目标放到单科突破上。');
    }
  }

  const strength = analysis.strengths[0];
  if (strength) {
    const detail =
      strength.deltaAvg !== null
        ? `高出年级均分 ${signed(strength.deltaAvg)} 分`
        : `得分率 ${(strength.rate * 100).toFixed(0)}%`;
    insights.push(`${strength.name}是当前优势学科，${detail}，保持优势的同时可以尝试挑战更高难度的题型。`);
  }

  const weakness = analysis.weaknesses[0];
  if (weakness) {
    if (weakness.deltaAvg !== null) {
      insights.push(
        `${weakness.name}是最需要关注的学科，比年级均分低 ${Math.abs(
          Number(weakness.deltaAvg.toFixed(1)),
        )} 分，建议优先复盘基础题与中档题的失分。`,
      );
    } else {
      insights.push(
        `${weakness.name}得分率仅 ${(weakness.rate * 100).toFixed(
          0,
        )}%，建议先从基础概念和典型例题入手，建立错题清单。`,
      );
    }
  }

  if (analysis.rankTrend !== null && analysis.rankTrend !== 0) {
    insights.push(
      analysis.rankTrend > 0
        ? `年级排名上升 ${analysis.rankTrend} 位，说明近期的复习策略正在生效。`
        : `年级排名下降 ${Math.abs(analysis.rankTrend)} 位，建议检查时间分配与考试心态。`,
    );
  }

  if (!analysis.subjects.some((s) => s.hasMetrics)) {
    insights.push('补充各科年级均分与最高分后，Zomi 的强弱科判断会更准确。');
  }

  return insights;
}

export function buildWeeklyPlan(analysis: ExamAnalysis): string {
  const weak = analysis.weaknesses.slice(0, 2);
  const strong = analysis.strengths[0];
  const items = weak.map((subject, index) => {
    const focus =
      subject.deltaAvgRate === null
        ? '基础梳理 + 典型题训练'
        : subject.deltaAvgRate < -0.05
          ? '回归课本与基础题，控制难度'
          : '中档题专项突破，限时训练';
    return `- **周${index === 0 ? '一、三、五' : '二、四'}**：${subject.name} ${focus}，每次 45 分钟，结束后整理 3 条错因。`;
  });
  return [
    '### 本周提分计划',
    ...items,
    strong
      ? `- **周末**：${strong.name}保持优势，做一套综合卷并复盘时间分配。`
      : '- **周末**：完成一套综合卷，按考试时间限时训练。',
    '- **每天 20 分钟**：回顾错题本，只重做曾经错过的同类型题。',
    '- **睡前 5 分钟**：写下第二天最重要的一个学习目标。',
    '',
    '> 计划的关键不是排满，而是每天都能完成。先从 45 分钟的小块开始。',
  ].join('\n');
}
