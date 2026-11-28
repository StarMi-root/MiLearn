export type SubjectId =
  | 'chinese'
  | 'math'
  | 'english'
  | 'physics'
  | 'chemistry'
  | 'biology'
  | 'history'
  | 'geography'
  | 'politics';

export type CoreSubjectId = 'chinese' | 'math' | 'english';

/** 初一 / 初二 / 初三 / 高中四种考试模式 */
export type ExamStage = 'junior1' | 'junior2' | 'junior3' | 'senior';

export interface SubjectScore {
  /** 得分 */
  score: number | null;
  /** 满分 */
  fullScore: number;
  /** 年级均分 */
  gradeAverage?: number | null;
  /** 年级最高分 */
  highest?: number | null;
  /** 班级排名 */
  classRank?: number | null;
  /** 年级排名 */
  gradeRank?: number | null;
}

export interface Exam {
  id: string;
  name: string;
  date: string; // YYYY-MM-DD
  createdAt: string;
  updatedAt: string;
  /** 考试模式；旧数据没有该字段时按科目自动推断 */
  stage?: ExamStage;
  subjects: Partial<Record<SubjectId, SubjectScore>>;
  classRank?: number | null;
  gradeRank?: number | null;
  notes?: string;
  favorite?: boolean;
}

export type MaterialCategory = 'paper' | 'standard' | 'grading' | 'study';

export interface Material {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  category: MaterialCategory;
  examId?: string | null;
  notes?: string;
  createdAt: string;
  favorite?: boolean;
  blob: Blob;
  /** Text extracted locally for search and AI context (text files, PDFs). */
  text?: string;
  extractionStatus?: 'none' | 'ok' | 'failed';
}

export type ChatRole = 'user' | 'assistant';

export interface ChatAttachment {
  materialId: string;
  name: string;
  mimeType: string;
}

export interface ChatMessage {
  id: string;
  role: ChatRole;
  content: string;
  createdAt: string;
  attachments?: ChatAttachment[];
  engine?: 'local' | 'online';
  error?: boolean;
}

export type ThemeMode = 'system' | 'light' | 'dark';

export interface Settings {
  key: 'app';
  themeMode: ThemeMode;
  studentName: string;
  className: string;
  gradeName: string;
  schoolName: string;
  selectedExamId: string | null;
  aiEnabled: boolean;
  aiEndpoint: string;
  aiApiKey: string;
  aiModel: string;
}

export type RouteName =
  | 'home'
  | 'analysis'
  | 'materials'
  | 'favorites'
  | 'search'
  | 'settings'
  | 'exam';

export interface Route {
  name: RouteName;
  id?: string;
}

export interface SubjectComparison {
  id: SubjectId;
  name: string;
  score: number;
  fullScore: number;
  rate: number;
  gradeAverage: number | null;
  highest: number | null;
  deltaAvg: number | null; // in raw points
  deltaAvgRate: number | null; // 0..1
  classRank: number | null;
  gradeRank: number | null;
  previousRate: number | null;
  rateTrend: number | null;
  hasMetrics: boolean;
}

export interface ExamAnalysis {
  exam: Exam;
  totalScore: number;
  totalFull: number;
  totalRate: number;
  gradeAverageTotal: number | null;
  highestTotal: number | null;
  deltaAvgTotal: number | null;
  deltaAvgRateTotal: number | null;
  subjects: SubjectComparison[];
  strengths: SubjectComparison[];
  weaknesses: SubjectComparison[];
  previous: Exam | null;
  scoreTrend: number | null; // rate delta vs previous exam
  rankTrend: number | null; // gradeRank improvement (positive = better)
  classRankTrend: number | null;
}

export interface ZomiAttachmentInput {
  materialId?: string;
  file?: File;
  name: string;
  mimeType: string;
  category?: MaterialCategory;
}
