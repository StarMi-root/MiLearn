import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  DEFAULT_AI_CONFIG,
  DEFAULT_SETTINGS,
  normalizeLearningMode,
  normalizeVisualTheme,
  shouldAdoptDefaultAi,
} from '../constants';
import type {
  ChatMessage,
  Exam,
  KnowledgeDraft,
  KnowledgePoint,
  LearningMode,
  Material,
  MaterialCategory,
  Route,
  RouteName,
  Settings,
  StudyCaptureKind,
  StudyMistake,
} from '../types';
import {
  clearAllData,
  loadExams,
  loadKnowledge,
  loadMaterials,
  loadMessages,
  loadMistakes,
  loadSettings,
  removeExam,
  removeKnowledgePoint,
  removeMaterial,
  removeMistake,
  replaceBackup,
  saveExam,
  saveKnowledgePoint,
  saveMaterial,
  saveMessage,
  saveMistake,
  saveSettings,
  clearMessages,
} from '../lib/db';
import { getExamById, getLatestExam, sortExams } from '../lib/analysis';
import { downloadBlob } from '../lib/files';
import { todayISO } from '../lib/format';
import { useHashRoute } from '../hooks/useHashRoute';
import { useTheme } from '../hooks/useTheme';

interface ToastState {
  id: number;
  message: string;
  tone: 'default' | 'error' | 'success';
}

interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void | Promise<void>;
}

interface ConfirmState extends ConfirmOptions {
  open: boolean;
}

interface ExamFormState {
  open: boolean;
  exam: Exam | null;
}

interface UploadState {
  open: boolean;
  category: MaterialCategory;
  attachToZomi: boolean;
}

interface KnowledgeEditorState {
  open: boolean;
  point: KnowledgePoint | null;
  draft: KnowledgeDraft | null;
}

interface StudyCaptureState {
  open: boolean;
  kind: StudyCaptureKind;
}

interface AppStore {
  ready: boolean;
  loadError: string | null;
  exams: Exam[];
  materials: Material[];
  messages: ChatMessage[];
  knowledge: KnowledgePoint[];
  mistakes: StudyMistake[];
  settings: Settings;
  route: Route;
  direction: 'forward' | 'back';
  routeKey: number;
  selectedExam: Exam | null;
  navExpanded: boolean;
  drawerOpen: boolean;
  zomiOpen: boolean;
  zomiPrefill: string;
  zomiAttachmentIds: string[];
  examForm: ExamFormState;
  upload: UploadState;
  knowledgeEditor: KnowledgeEditorState;
  studyCapture: StudyCaptureState;
  previewMaterialId: string | null;
  confirm: ConfirmState | null;
  toast: ToastState | null;
  navigate: (name: RouteName, id?: string) => void;
  back: (fallback?: RouteName) => void;
  toggleNav: () => void;
  setNavExpanded: (value: boolean) => void;
  setDrawerOpen: (value: boolean) => void;
  selectExam: (id: string, openDetail?: boolean) => Promise<void>;
  addExam: (exam: Exam) => Promise<void>;
  updateExam: (exam: Exam) => Promise<void>;
  deleteExam: (id: string) => Promise<void>;
  toggleExamFavorite: (id: string) => Promise<void>;
  addMaterial: (material: Material) => Promise<void>;
  updateMaterial: (material: Material) => Promise<void>;
  deleteMaterial: (id: string) => Promise<void>;
  toggleMaterialFavorite: (id: string) => Promise<void>;
  addKnowledge: (point: KnowledgePoint) => Promise<void>;
  updateKnowledge: (point: KnowledgePoint) => Promise<void>;
  deleteKnowledge: (id: string) => Promise<void>;
  addMistake: (mistake: StudyMistake) => Promise<void>;
  updateMistake: (mistake: StudyMistake) => Promise<void>;
  deleteMistake: (id: string) => Promise<void>;
  appendMessage: (message: ChatMessage) => Promise<void>;
  clearChat: () => Promise<void>;
  updateSettings: (patch: Partial<Settings>) => Promise<void>;
  switchMode: (mode: LearningMode) => Promise<void>;
  openExamForm: (exam?: Exam | null) => void;
  closeExamForm: () => void;
  openKnowledgeEditor: (point?: KnowledgePoint | null, draft?: KnowledgeDraft | null) => void;
  closeKnowledgeEditor: () => void;
  openStudyCapture: (kind: StudyCaptureKind) => void;
  closeStudyCapture: () => void;
  openZomi: (prefill?: string, attachmentIds?: string[]) => void;
  closeZomi: () => void;
  setZomiAttachmentIds: (ids: string[]) => void;
  openUpload: (category?: MaterialCategory, attachToZomi?: boolean) => void;
  closeUpload: () => void;
  previewMaterial: (id: string) => void;
  closePreview: () => void;
  requestConfirm: (options: ConfirmOptions) => void;
  closeConfirm: () => void;
  notify: (message: string, tone?: ToastState['tone']) => void;
  dismissToast: () => void;
  exportData: () => void;
  importData: (file: File) => Promise<void>;
  resetAll: () => Promise<void>;
}

const AppContext = createContext<AppStore | null>(null);

const THEME_KEY = 'mileen-theme';
const VISUAL_THEME_KEY = 'mileen-visual-theme';

export function AppProvider({ children }: { children: ReactNode }) {
  const { route, direction, key: routeKey, navigate, back } = useHashRoute();
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [exams, setExams] = useState<Exam[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [knowledge, setKnowledge] = useState<KnowledgePoint[]>([]);
  const [mistakes, setMistakes] = useState<StudyMistake[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  useTheme(settings.themeMode, settings.visualTheme, ready);

  const [navExpanded, setNavExpanded] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [zomiOpen, setZomiOpen] = useState(false);
  const [zomiPrefill, setZomiPrefill] = useState('');
  const [zomiAttachmentIds, setZomiAttachmentIdsState] = useState<string[]>([]);
  const [examForm, setExamForm] = useState<ExamFormState>({ open: false, exam: null });
  const [knowledgeEditor, setKnowledgeEditor] = useState<KnowledgeEditorState>({
    open: false,
    point: null,
    draft: null,
  });
  const [studyCapture, setStudyCapture] = useState<StudyCaptureState>({
    open: false,
    kind: 'knowledge',
  });
  const [upload, setUpload] = useState<UploadState>({
    open: false,
    category: 'study',
    attachToZomi: false,
  });
  const [previewMaterialId, setPreviewMaterialId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimer = useRef<number | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const notify = (message: string, tone: ToastState['tone'] = 'default') => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    const next = { id: Date.now(), message, tone };
    setToast(next);
    toastTimer.current = window.setTimeout(() => setToast(null), 4200);
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [
          loadedExams,
          loadedMaterials,
          loadedMessages,
          loadedSettings,
          loadedKnowledge,
          loadedMistakes,
        ] = await Promise.all([
          loadExams(),
          loadMaterials(),
          loadMessages(),
          loadSettings(),
          loadKnowledge(),
          loadMistakes(),
        ]);
        if (cancelled) return;
        setExams(loadedExams);
        setMaterials(loadedMaterials);
        setMessages(loadedMessages);
        setKnowledge(loadedKnowledge);
        setMistakes(loadedMistakes);
        const adoptDefaultAi = loadedSettings ? shouldAdoptDefaultAi(loadedSettings) : false;
        const merged: Settings = {
          ...DEFAULT_SETTINGS,
          ...(loadedSettings ?? {}),
          ...(adoptDefaultAi
            ? {
                aiEnabled: true,
                aiEndpoint: DEFAULT_AI_CONFIG.endpoint,
                aiApiKey: DEFAULT_AI_CONFIG.apiKey,
                aiModel: DEFAULT_AI_CONFIG.model,
              }
            : {}),
          visualTheme: normalizeVisualTheme(loadedSettings?.visualTheme),
          learningMode: normalizeLearningMode(loadedSettings?.learningMode),
        };
        if (!getExamById(loadedExams, merged.selectedExamId)) {
          merged.selectedExamId = getLatestExam(loadedExams)?.id ?? null;
        }
        setSettings(merged);
        if (
          !loadedSettings ||
          adoptDefaultAi ||
          normalizeVisualTheme(loadedSettings.visualTheme) !== loadedSettings.visualTheme ||
          normalizeLearningMode(loadedSettings.learningMode) !== loadedSettings.learningMode
        ) {
          await saveSettings(merged);
        }
      } catch (error) {
        console.error(error);
        if (!cancelled) setLoadError('无法读取本地数据库，你的浏览器可能禁用了 IndexedDB。');
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (route.name === 'exam' && route.id) {
      if (settings.selectedExamId !== route.id) {
        const next = { ...settings, selectedExamId: route.id };
        setSettings(next);
        void saveSettings(next);
      }
    }
    setDrawerOpen(false);
    setZomiOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.name, route.id, ready]);

  useEffect(() => {
    if (!ready) return;
    if (settings.learningMode === 'study') {
      if (['analysis', 'exam', 'favorites', 'search'].includes(route.name)) {
        navigate('home');
      }
    } else if (['knowledge', 'review', 'mistakes'].includes(route.name)) {
      navigate('home');
    }
    // The route guard only runs when the mode, route, or readiness changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, settings.learningMode, route.name]);

  const overlayOpen =
    drawerOpen ||
    zomiOpen ||
    examForm.open ||
    upload.open ||
    knowledgeEditor.open ||
    studyCapture.open ||
    previewMaterialId !== null ||
    confirm?.open === true;

  useEffect(() => {
    if (!overlayOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [overlayOpen]);

  const selectedExam = useMemo(
    () =>
      getExamById(exams, settings.selectedExamId) ??
      getLatestExam(exams) ??
      null,
    [exams, settings.selectedExamId],
  );

  const updateSettings = async (patch: Partial<Settings>) => {
    const next = { ...settingsRef.current, ...patch, key: 'app' as const };
    settingsRef.current = next;
    setSettings(next);
    try {
      await saveSettings(next);
    } catch (error) {
      console.error(error);
      notify('设置保存失败，请检查浏览器存储空间。', 'error');
    }
  };

  const switchMode = async (mode: LearningMode) => {
    if (settingsRef.current.learningMode === mode) return;
    await updateSettings({ learningMode: mode });
    setDrawerOpen(false);
    setZomiOpen(false);
    setKnowledgeEditor({ open: false, point: null, draft: null });
    setStudyCapture({ open: false, kind: 'knowledge' });
    navigate('home');
    notify(mode === 'study' ? '已切换到辅助学习模式' : '已切换到考试分析模式');
  };

  const selectExam = async (id: string, openDetail = true) => {
    if (!getExamById(exams, id)) return;
    await updateSettings({ selectedExamId: id });
    if (openDetail) navigate('exam', id);
  };

  const addExam = async (exam: Exam) => {
    await saveExam(exam);
    setExams((prev) => sortExams([...prev.filter((e) => e.id !== exam.id), exam]));
    await updateSettings({ selectedExamId: exam.id });
    notify('考试已保存', 'success');
  };

  const updateExam = async (exam: Exam) => {
    await saveExam(exam);
    setExams((prev) => sortExams([...prev.filter((e) => e.id !== exam.id), exam]));
    notify('考试信息已更新', 'success');
  };

  const deleteExam = async (id: string) => {
    await removeExam(id);
    const remaining = exams.filter((e) => e.id !== id);
    setExams(remaining);
    setMaterials((prev) =>
      prev.map((material) =>
        material.examId === id ? { ...material, examId: null } : material,
      ),
    );
    if (settings.selectedExamId === id) {
      await updateSettings({ selectedExamId: getLatestExam(remaining)?.id ?? null });
    }
    notify('考试已删除');
    if (route.name === 'exam') navigate('home');
  };

  const toggleExamFavorite = async (id: string) => {
    const exam = exams.find((e) => e.id === id);
    if (!exam) return;
    const next = { ...exam, favorite: !exam.favorite };
    await saveExam(next);
    setExams((prev) => prev.map((e) => (e.id === id ? next : e)));
  };

  const addMaterial = async (material: Material) => {
    await saveMaterial(material);
    setMaterials((prev) => [material, ...prev.filter((m) => m.id !== material.id)]);
    notify('资料已保存到资料库', 'success');
  };

  const updateMaterial = async (material: Material) => {
    await saveMaterial(material);
    setMaterials((prev) =>
      prev.map((m) => (m.id === material.id ? material : m)).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      ),
    );
  };

  const deleteMaterial = async (id: string) => {
    await removeMaterial(id);
    setMaterials((prev) => prev.filter((m) => m.id !== id));
    setZomiAttachmentIdsState((prev) => prev.filter((x) => x !== id));
    notify('资料已删除');
  };

  const toggleMaterialFavorite = async (id: string) => {
    const material = materials.find((m) => m.id === id);
    if (!material) return;
    const next = { ...material, favorite: !material.favorite };
    await saveMaterial(next);
    setMaterials((prev) => prev.map((m) => (m.id === id ? next : m)));
  };

  const addKnowledge = async (point: KnowledgePoint) => {
    await saveKnowledgePoint(point);
    setKnowledge((prev) =>
      [point, ...prev.filter((item) => item.id !== point.id)].sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt),
      ),
    );
    notify('知识点已保存', 'success');
  };

  const updateKnowledge = async (point: KnowledgePoint) => {
    await saveKnowledgePoint(point);
    setKnowledge((prev) =>
      prev
        .map((item) => (item.id === point.id ? point : item))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    );
    notify('知识点已更新', 'success');
  };

  const deleteKnowledge = async (id: string) => {
    await removeKnowledgePoint(id);
    setKnowledge((prev) => prev.filter((item) => item.id !== id));
    notify('知识点已删除');
  };

  const addMistake = async (mistake: StudyMistake) => {
    await saveMistake(mistake);
    setMistakes((prev) =>
      [mistake, ...prev.filter((item) => item.id !== mistake.id)].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      ),
    );
    notify('已加入错题簿', 'success');
  };

  const updateMistake = async (mistake: StudyMistake) => {
    await saveMistake(mistake);
    setMistakes((prev) =>
      prev
        .map((item) => (item.id === mistake.id ? mistake : item))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    );
  };

  const deleteMistake = async (id: string) => {
    await removeMistake(id);
    setMistakes((prev) => prev.filter((item) => item.id !== id));
    notify('错题已删除');
  };

  const appendMessage = async (message: ChatMessage) => {
    setMessages((prev) => [...prev, message]);
    try {
      await saveMessage(message);
    } catch (error) {
      console.error(error);
      notify('对话记录保存失败', 'error');
    }
  };

  const clearChat = async () => {
    await clearMessages();
    setMessages([]);
    notify('对话已清空');
  };

  const openExamForm = (exam?: Exam | null) => {
    setExamForm({ open: true, exam: exam ?? null });
  };

  const closeExamForm = () => setExamForm({ open: false, exam: null });

  const openKnowledgeEditor = (
    point?: KnowledgePoint | null,
    draft?: KnowledgeDraft | null,
  ) => {
    setKnowledgeEditor({ open: true, point: point ?? null, draft: draft ?? null });
  };

  const closeKnowledgeEditor = () =>
    setKnowledgeEditor({ open: false, point: null, draft: null });

  const openStudyCapture = (kind: StudyCaptureKind) => {
    setZomiOpen(false);
    setKnowledgeEditor({ open: false, point: null, draft: null });
    setStudyCapture({ open: true, kind });
  };

  const closeStudyCapture = () => setStudyCapture((prev) => ({ ...prev, open: false }));

  const openZomi = (prefill = '', attachmentIds: string[] = []) => {
    setZomiPrefill(prefill);
    setZomiAttachmentIdsState(attachmentIds);
    setZomiOpen(true);
  };

  const closeZomi = () => {
    setZomiOpen(false);
    setZomiPrefill('');
    setZomiAttachmentIdsState([]);
  };

  const setZomiAttachmentIds = (ids: string[]) => setZomiAttachmentIdsState(ids);

  const openUpload = (category: MaterialCategory = 'study', attachToZomi = false) => {
    setUpload({ open: true, category, attachToZomi });
  };

  const closeUpload = () => setUpload((prev) => ({ ...prev, open: false }));

  const previewMaterial = (id: string) => setPreviewMaterialId(id);
  const closePreview = () => setPreviewMaterialId(null);

  const requestConfirm = (options: ConfirmOptions) => setConfirm({ ...options, open: true });
  const closeConfirm = () => setConfirm(null);

  const exportData = () => {
    const payload = {
      app: 'MiLearn',
      version: 2,
      exportedAt: new Date().toISOString(),
      settings: { ...settings, aiApiKey: '' },
      exams,
      messages,
      knowledge,
      mistakes,
      note: '资料库中的文件本体不会包含在 JSON 备份中；考试、知识点、错题簿、对话与设置会保留。',
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    void downloadBlob(blob, `MiLearn-backup-${todayISO()}.json`).then((saved) => {
      notify(saved ? '备份已导出（不含资料文件）' : '备份导出失败', saved ? 'success' : 'error');
    });
  };

  const importData = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        app?: string;
        exams?: unknown;
        messages?: unknown;
        settings?: unknown;
        knowledge?: unknown;
        mistakes?: unknown;
      };
      if (parsed.app !== 'MiLearn') {
        throw new Error('这不是有效的 MiLearn 备份文件');
      }
      if (!Array.isArray(parsed.exams) && !Array.isArray(parsed.knowledge)) {
        throw new Error('备份中没有考试或知识点记录');
      }
      const importedExams = Array.isArray(parsed.exams)
        ? parsed.exams
            .filter((e): e is Exam => Boolean(e && typeof e === 'object' && 'id' in e && 'name' in e))
            .map((exam) => ({
              ...exam,
              subjects: exam.subjects ?? {},
              date: exam.date || todayISO(),
              createdAt: exam.createdAt || new Date().toISOString(),
              updatedAt: exam.updatedAt || new Date().toISOString(),
            }))
        : [];
      const importedKnowledge = Array.isArray(parsed.knowledge)
        ? (parsed.knowledge.filter(
            (point): point is KnowledgePoint =>
              Boolean(
                point &&
                  typeof point === 'object' &&
                  'id' in point &&
                  'title' in point &&
                  'content' in point &&
                  'subjectId' in point,
              ),
          ) as KnowledgePoint[]).map((point): KnowledgePoint => ({
            ...point,
            title: String(point.title || '未命名知识点'),
            content: String(point.content || ''),
            source:
              point.source === 'photo' || point.source === 'import' ? point.source : 'manual',
            createdAt: point.createdAt || new Date().toISOString(),
            updatedAt: point.updatedAt || point.createdAt || new Date().toISOString(),
          }))
        : [];
      const importedMistakes = Array.isArray(parsed.mistakes)
        ? (parsed.mistakes.filter(
            (mistake): mistake is StudyMistake =>
              Boolean(
                mistake &&
                  typeof mistake === 'object' &&
                  'id' in mistake &&
                  'question' in mistake &&
                  'answer' in mistake &&
                  'subjectId' in mistake,
              ),
          ) as StudyMistake[]).map((mistake): StudyMistake => ({
            ...mistake,
            question: String(mistake.question || ''),
            answer: String(mistake.answer || ''),
            source: mistake.source === 'photo' ? 'photo' : 'quiz',
            resolved: Boolean(mistake.resolved),
            createdAt: mistake.createdAt || new Date().toISOString(),
            updatedAt: mistake.updatedAt || mistake.createdAt || new Date().toISOString(),
          }))
        : [];
      if (!importedExams.length && !importedKnowledge.length) {
        throw new Error('备份中没有可导入的记录');
      }
      const importedMessages = Array.isArray(parsed.messages)
        ? (parsed.messages.filter(
            (m): m is ChatMessage =>
              Boolean(m && typeof m === 'object' && 'role' in m && 'content' in m),
          ) as ChatMessage[])
        : [];
      const importedSettings = {
        ...DEFAULT_SETTINGS,
        ...(parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {}),
        key: 'app' as const,
        aiApiKey: settings.aiApiKey,
      };
      const merged = {
        ...importedSettings,
        themeMode: ['system', 'light', 'dark'].includes(importedSettings.themeMode)
          ? importedSettings.themeMode
          : 'system',
        visualTheme: normalizeVisualTheme(importedSettings.visualTheme),
        learningMode: normalizeLearningMode(importedSettings.learningMode),
      } as Settings;
      if (!getExamById(importedExams, merged.selectedExamId)) {
        merged.selectedExamId = getLatestExam(importedExams)?.id ?? null;
      }
      requestConfirm({
        title: '导入备份？',
        message: `将用备份中的 ${importedExams.length} 场考试、${importedKnowledge.length} 条知识点、${importedMistakes.length} 条错题和 ${importedMessages.length} 条对话覆盖现有记录。资料库文件会保留，API Key 不会被备份覆盖。`,
        confirmLabel: '导入',
        danger: true,
        onConfirm: async () => {
          await replaceBackup(importedExams, importedMessages, merged, importedKnowledge, importedMistakes);
          setExams(sortExams(importedExams));
          setMessages(importedMessages.sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
          setKnowledge(
            [...importedKnowledge].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
          );
          setMistakes(
            [...importedMistakes].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
          );
          setSettings(merged);
          setMaterials((prev) =>
            prev.map((m) => {
              const stillThere = getExamById(importedExams, m.examId ?? '');
              return stillThere ? m : { ...m, examId: null };
            }),
          );
          notify('备份导入成功', 'success');
          navigate('home');
        },
      });
    } catch (error) {
      notify(error instanceof Error ? error.message : '导入失败，请检查文件格式', 'error');
    }
  };

  const resetAll = async () => {
    await clearAllData();
    setExams([]);
    setMaterials([]);
    setMessages([]);
    setKnowledge([]);
    setMistakes([]);
    const fresh = { ...DEFAULT_SETTINGS };
    setSettings(fresh);
    try {
      localStorage.setItem(THEME_KEY, fresh.themeMode);
      localStorage.setItem(VISUAL_THEME_KEY, fresh.visualTheme);
    } catch {
      // ignore
    }
    notify('所有数据已清除');
    navigate('home');
  };

  const store: AppStore = {
    ready,
    loadError,
    exams,
    materials,
    messages,
    knowledge,
    mistakes,
    settings,
    route,
    direction,
    routeKey,
    selectedExam,
    navExpanded,
    drawerOpen,
    zomiOpen,
    zomiPrefill,
    zomiAttachmentIds,
    examForm,
    upload,
    knowledgeEditor,
    studyCapture,
    previewMaterialId,
    confirm,
    toast,
    navigate,
    back,
    toggleNav: () => setNavExpanded((v) => !v),
    setNavExpanded,
    setDrawerOpen,
    selectExam,
    addExam,
    updateExam,
    deleteExam,
    toggleExamFavorite,
    addMaterial,
    updateMaterial,
    deleteMaterial,
    toggleMaterialFavorite,
    addKnowledge,
    updateKnowledge,
    deleteKnowledge,
    addMistake,
    updateMistake,
    deleteMistake,
    appendMessage,
    clearChat,
    updateSettings,
    switchMode,
    openExamForm,
    closeExamForm,
    openKnowledgeEditor,
    closeKnowledgeEditor,
    openStudyCapture,
    closeStudyCapture,
    openZomi,
    closeZomi,
    setZomiAttachmentIds,
    openUpload,
    closeUpload,
    previewMaterial,
    closePreview,
    requestConfirm,
    closeConfirm,
    notify,
    dismissToast: () => setToast(null),
    exportData,
    importData,
    resetAll,
  };

  return <AppContext.Provider value={store}>{children}</AppContext.Provider>;
}

export function useApp(): AppStore {
  const value = useContext(AppContext);
  if (!value) throw new Error('useApp must be used within AppProvider');
  return value;
}
