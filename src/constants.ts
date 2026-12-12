import type {
  Exam,
  ExamStage,
  LearningMode,
  MaterialCategory,
  RouteName,
  Settings,
  SubjectId,
  VisualTheme,
} from './types';

export interface SubjectMeta {
  id: SubjectId;
  name: string;
  short: string;
  icon: string;
  defaultFull: number;
  core: boolean;
}

export const SUBJECTS: SubjectMeta[] = [
  { id: 'chinese', name: '语文', short: '语', icon: 'menu_book', defaultFull: 150, core: true },
  { id: 'math', name: '数学', short: '数', icon: 'calculate', defaultFull: 150, core: true },
  { id: 'english', name: '英语', short: '英', icon: 'translate', defaultFull: 150, core: true },
  { id: 'physics', name: '物理', short: '物', icon: 'science', defaultFull: 100, core: false },
  { id: 'chemistry', name: '化学', short: '化', icon: 'experiment', defaultFull: 100, core: false },
  { id: 'biology', name: '生物', short: '生', icon: 'genetics', defaultFull: 100, core: false },
  { id: 'history', name: '历史', short: '史', icon: 'history_edu', defaultFull: 100, core: false },
  { id: 'geography', name: '地理', short: '地', icon: 'public', defaultFull: 100, core: false },
  { id: 'politics', name: '政治', short: '政', icon: 'account_balance', defaultFull: 100, core: false },
];

export const CORE_SUBJECTS = SUBJECTS.filter((s) => s.core);
export const OPTIONAL_SUBJECTS = SUBJECTS.filter((s) => !s.core);

export function subjectMeta(id: SubjectId): SubjectMeta {
  return SUBJECTS.find((s) => s.id === id) ?? SUBJECTS[0];
}

export interface ExamStageMeta {
  id: ExamStage;
  label: string;
  short: string;
  hint: string;
  description: string;
  /** 该模式下各科默认满分 */
  fullScores: Partial<Record<SubjectId, number>>;
  subjectIds: SubjectId[];
}

const JUNIOR_FULLS: Partial<Record<SubjectId, number>> = {
  chinese: 100,
  math: 100,
  english: 100,
  biology: 90,
  history: 100,
  geography: 100,
  politics: 100,
};

const JUNIOR2_FULLS: Partial<Record<SubjectId, number>> = {
  ...JUNIOR_FULLS,
  physics: 90,
};

const JUNIOR3_FULLS: Partial<Record<SubjectId, number>> = {
  ...JUNIOR2_FULLS,
  chemistry: 90,
};

const SENIOR_FULLS: Record<SubjectId, number> = {
  chinese: 150,
  math: 150,
  english: 150,
  physics: 100,
  chemistry: 100,
  biology: 100,
  history: 100,
  geography: 100,
  politics: 100,
};

function stageMeta(
  id: ExamStage,
  label: string,
  short: string,
  hint: string,
  description: string,
  fullScores: Partial<Record<SubjectId, number>>,
): ExamStageMeta {
  return {
    id,
    label,
    short,
    hint,
    description,
    fullScores,
    subjectIds: SUBJECTS.filter((subject) => fullScores[subject.id] != null).map(
      (subject) => subject.id,
    ),
  };
}

export const EXAM_STAGES: ExamStageMeta[] = [
  stageMeta(
    'junior1',
    '初一',
    '初1',
    '7 科 · 语数英 100',
    '语文、数学、英语、地理、历史、政治各 100 分；生物 90 分。',
    JUNIOR_FULLS,
  ),
  stageMeta(
    'junior2',
    '初二',
    '初2',
    '8 科 · 增加物理',
    '在初一基础上增加物理 90 分；其他科目分值不变。',
    JUNIOR2_FULLS,
  ),
  stageMeta(
    'junior3',
    '初三',
    '初3',
    '9 科 · 增加化学',
    '在初二基础上增加化学 90 分；其他科目分值不变。',
    JUNIOR3_FULLS,
  ),
  stageMeta(
    'senior',
    '高中',
    '高',
    '9 科 · 语数英 150',
    '语文、数学、英语各 150 分；物理、化学、生物、历史、地理、政治各 100 分，未选科目可移除。',
    SENIOR_FULLS,
  ),
];

export const DEFAULT_EXAM_STAGE: ExamStage = 'junior1';

export function examStageMeta(id: ExamStage | null | undefined): ExamStageMeta {
  return EXAM_STAGES.find((stage) => stage.id === id) ?? EXAM_STAGES[0];
}

export function isExamStage(value: unknown): value is ExamStage {
  return EXAM_STAGES.some((stage) => stage.id === value);
}

export function stageFullScore(stage: ExamStage | null | undefined, subjectId: SubjectId): number {
  return examStageMeta(stage).fullScores[subjectId] ?? subjectMeta(subjectId).defaultFull;
}

export function stageSubjectIds(stage: ExamStage | null | undefined): SubjectId[] {
  return examStageMeta(stage).subjectIds;
}

/** 根据年级名称推断默认模式，例如「初二」「高二」。 */
export function stageFromGradeName(gradeName: string): ExamStage {
  const value = gradeName.trim();
  if (/高一|高二|高三|高中/.test(value)) return 'senior';
  if (/初三|九年级/.test(value)) return 'junior3';
  if (/初二|八年级/.test(value)) return 'junior2';
  if (/初一|七年级/.test(value)) return 'junior1';
  return DEFAULT_EXAM_STAGE;
}

/** 兼容没有 stage 字段的旧考试。 */
export function inferExamStage(exam: Pick<Exam, 'stage' | 'subjects'> | null | undefined): ExamStage {
  if (!exam) return DEFAULT_EXAM_STAGE;
  if (isExamStage(exam.stage)) return exam.stage;

  const chineseFull = exam.subjects.chinese?.fullScore ?? 0;
  if (chineseFull >= 120) return 'senior';
  if (exam.subjects.chemistry) return 'junior3';
  if (exam.subjects.physics) return 'junior2';
  return 'junior1';
}

export function examStageFullTotal(stage: ExamStage | null | undefined): number {
  const meta = examStageMeta(stage);
  return meta.subjectIds.reduce((sum, id) => sum + (meta.fullScores[id] ?? 0), 0);
}

export const MATERIAL_CATEGORIES: {
  id: MaterialCategory;
  label: string;
  short: string;
  icon: string;
  description: string;
}[] = [
  {
    id: 'paper',
    label: '试卷 / 答题卡',
    short: '试卷',
    icon: 'description',
    description: '上传试卷或答题卡照片，让 Zomi 帮你逐题复盘',
  },
  {
    id: 'standard',
    label: '答题规范',
    short: '规范',
    icon: 'fact_check',
    description: '整理答题格式与书写要求，考试时少丢冤枉分',
  },
  {
    id: 'grading',
    label: '改卷标准',
    short: '改卷',
    icon: 'grading',
    description: '研究评分细则，明确得分点与失分点',
  },
  {
    id: 'study',
    label: '日常学习资料',
    short: '资料',
    icon: 'menu_book',
    description: '笔记、错题本、知识清单都可以放在这里',
  },
];

export function materialCategoryMeta(id: MaterialCategory) {
  return MATERIAL_CATEGORIES.find((c) => c.id === id) ?? MATERIAL_CATEGORIES[3];
}

export const NAV_ITEMS: {
  id: RouteName;
  label: string;
  icon: string;
  activeIcon: string;
}[] = [
  { id: 'home', label: '首页', icon: 'home', activeIcon: 'home' },
  { id: 'analysis', label: '成绩分析', icon: 'monitoring', activeIcon: 'monitoring' },
  { id: 'materials', label: '资料库', icon: 'folder_open', activeIcon: 'folder_open' },
  { id: 'favorites', label: '收藏', icon: 'star', activeIcon: 'star' },
  { id: 'search', label: '搜索', icon: 'search', activeIcon: 'search' },
  { id: 'themes', label: '主题', icon: 'palette', activeIcon: 'palette' },
  { id: 'settings', label: '设置', icon: 'settings', activeIcon: 'settings' },
];

export const STUDY_NAV_ITEMS: typeof NAV_ITEMS = [
  { id: 'home', label: '学习', icon: 'school', activeIcon: 'school' },
  { id: 'knowledge', label: '知识库', icon: 'menu_book', activeIcon: 'menu_book' },
  { id: 'review', label: '抽问复习', icon: 'quiz', activeIcon: 'quiz' },
  { id: 'mistakes', label: '错题簿', icon: 'error_med', activeIcon: 'error_med' },
  { id: 'materials', label: '资料库', icon: 'folder_open', activeIcon: 'folder_open' },
  { id: 'themes', label: '主题', icon: 'palette', activeIcon: 'palette' },
  { id: 'settings', label: '设置', icon: 'settings', activeIcon: 'settings' },
];

export function navItemsFor(mode: LearningMode) {
  return mode === 'study' ? STUDY_NAV_ITEMS : NAV_ITEMS;
}

export const VISUAL_THEME_IDS: VisualTheme[] = ['default', 'cyberpunk', 'steampunk'];

export function normalizeVisualTheme(value: unknown): VisualTheme {
  return value === 'cyberpunk' || value === 'steampunk' ? value : 'default';
}

export function normalizeLearningMode(value: unknown): LearningMode {
  return value === 'study' ? 'study' : 'exam';
}

export const DEFAULT_AI_CONFIG = {
  endpoint: '/api/ai/chat',
  // 默认 AI 的鉴权由后端完成，浏览器不需要也不应该保存服务端密钥。
  apiKey: '',
  model: 'agnes-3.0-flash',
} as const;

/** 判断接口是否走 MiLearn 自己的后端代理。 */
export function isBackendAiEndpoint(endpoint: string): boolean {
  const value = String(endpoint || '').trim().replace(/\/+$/, '');
  return value === '/api/ai/chat' || value === '/api/ai/chat/completions';
}

export const DEFAULT_SETTINGS: Settings = {
  key: 'app',
  themeMode: 'system',
  visualTheme: 'default',
  learningMode: 'exam',
  studentName: '',
  className: '',
  gradeName: '',
  schoolName: '',
  selectedExamId: null,
  aiEnabled: true,
  aiEndpoint: DEFAULT_AI_CONFIG.endpoint,
  aiApiKey: DEFAULT_AI_CONFIG.apiKey,
  aiModel: DEFAULT_AI_CONFIG.model,
};

const LEGACY_AI_ENDPOINT = 'https://api.openai.com/v1/chat/completions';
const LEGACY_AI_MODEL = 'gpt-4o-mini';
const LEGACY_PROJECT_ENDPOINT = 'https://project-ai.cc.cd';
const LEGACY_PLACEHOLDER_KEY = 'sk-20120602';

export function shouldAdoptDefaultAi(settings: Partial<Settings>): boolean {
  const endpoint = typeof settings.aiEndpoint === 'string' ? settings.aiEndpoint.trim() : '';
  const model = typeof settings.aiModel === 'string' ? settings.aiModel.trim() : '';
  const apiKey = typeof settings.aiApiKey === 'string' ? settings.aiApiKey.trim() : '';

  // The old built-in preset used the Cloudflare endpoint directly. Move it to
  // the backend even if the old public placeholder key is still present.
  if (endpoint === LEGACY_PROJECT_ENDPOINT) return true;
  if (endpoint === DEFAULT_AI_CONFIG.endpoint) return false;
  if (apiKey && apiKey !== LEGACY_PLACEHOLDER_KEY) return false;
  return (
    (!endpoint || endpoint === LEGACY_AI_ENDPOINT) &&
    (!model || model === LEGACY_AI_MODEL)
  );
}

export interface AiPreset {
  id: 'default' | 'openai' | 'deepseek' | 'custom';
  label: string;
  endpoint: string;
  model: string;
  apiKey?: string;
}

export const AI_PRESETS: AiPreset[] = [
  {
    id: 'default',
    label: '默认',
    endpoint: DEFAULT_AI_CONFIG.endpoint,
    apiKey: DEFAULT_AI_CONFIG.apiKey,
    model: DEFAULT_AI_CONFIG.model,
  },
  {
    id: 'openai',
    label: 'OpenAI',
    endpoint: 'https://api.openai.com/v1/chat/completions',
    model: 'gpt-4o-mini',
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    endpoint: 'https://api.deepseek.com/chat/completions',
    model: 'deepseek-chat',
  },
  {
    id: 'custom',
    label: '自定义',
    endpoint: '',
    model: '',
  },
];

export const SUBJECT_CHART_VARS = [
  'var(--md-sys-color-primary)',
  'var(--md-sys-color-tertiary)',
  'var(--md-sys-color-secondary)',
];

export const MAX_FILE_BYTES = 30 * 1024 * 1024;
export const MAX_TEXT_CHARS = 120_000;
