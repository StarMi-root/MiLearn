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
  loadLocalOwner,
  loadMaterials,
  loadMessages,
  loadMistakes,
  loadSettings,
  removeExam,
  removeKnowledgePoint,
  removeMaterial,
  removeMistake,
  replaceBackup,
  replaceCloudData,
  saveExam,
  saveKnowledgePoint,
  saveLocalOwner,
  saveMaterial,
  saveMessage,
  saveMistake,
  saveSettings,
  clearMessages,
} from '../lib/db';
import { getExamById, getLatestExam, sortExams } from '../lib/analysis';
import { downloadBlob } from '../lib/files';
import { todayISO } from '../lib/format';
import {
  ApiError,
  authApi,
  cloudApi,
  type AuthUser,
  type EmailCodePurpose,
  type EmailCodeResponse,
} from '../lib/api';
import {
  buildCloudSnapshot,
  hasLocalData,
  parseBackupPayload,
  snapshotKey,
  type CloudMaterial,
} from '../lib/backup';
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

type CloudState = 'idle' | 'checking' | 'ready' | 'conflict' | 'error' | 'unavailable';

interface AccountStore {
  user: AuthUser | null;
  checking: boolean;
  busy: boolean;
  backendAvailable: boolean | null;
  cloudState: CloudState;
  cloudUpdatedAt: string | null;
  cloudRevision: number;
  cloudError: string | null;
  syncing: boolean;
  login: (email: string, password: string) => Promise<void>;
  requestEmailCode: (email: string, purpose: EmailCodePurpose) => Promise<EmailCodeResponse>;
  register: (email: string, password: string, displayName: string, code: string) => Promise<void>;
  resetPassword: (email: string, code: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  backupNow: () => Promise<void>;
  restoreFromCloud: () => Promise<void>;
  uploadLocalToCloud: () => Promise<void>;
  retrySync: () => Promise<void>;
  retryBackend: () => Promise<void>;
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
  account: AccountStore;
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

  const [user, setUser] = useState<AuthUser | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [authBusy, setAuthBusy] = useState(false);
  const [backendAvailable, setBackendAvailable] = useState<boolean | null>(null);
  const [cloudState, setCloudState] = useState<CloudState>('idle');
  const [cloudUpdatedAt, setCloudUpdatedAt] = useState<string | null>(null);
  const [cloudRevision, setCloudRevision] = useState(0);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [cloudSyncing, setCloudSyncing] = useState(false);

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
  const dataRef = useRef({ exams, materials, messages, knowledge, mistakes, settings });
  dataRef.current = { exams, materials, messages, knowledge, mistakes, settings };
  const userRef = useRef<AuthUser | null>(user);
  userRef.current = user;
  const cloudStateRef = useRef<CloudState>(cloudState);
  cloudStateRef.current = cloudState;
  const lastUploadedSnapshotRef = useRef('');
  const fileIndexRef = useRef<Map<string, number> | null>(null);
  const syncInFlightRef = useRef(false);
  const syncPendingRef = useRef(false);
  const autoSyncTimerRef = useRef<number | null>(null);
  const authStartedRef = useRef(false);

  const notify = (message: string, tone: ToastState['tone'] = 'default') => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    const next = { id: Date.now(), message, tone };
    setToast(next);
    toastTimer.current = window.setTimeout(() => setToast(null), 4200);
  };

  const resetCloudRefs = () => {
    lastUploadedSnapshotRef.current = '';
    fileIndexRef.current = null;
    syncPendingRef.current = false;
    if (autoSyncTimerRef.current) {
      window.clearTimeout(autoSyncTimerRef.current);
      autoSyncTimerRef.current = null;
    }
  };

  const resetTransientUi = () => {
    if (toastTimer.current) {
      window.clearTimeout(toastTimer.current);
      toastTimer.current = null;
    }
    setToast(null);
    setDrawerOpen(false);
    setZomiOpen(false);
    setZomiPrefill('');
    setZomiAttachmentIdsState([]);
    setExamForm({ open: false, exam: null });
    setKnowledgeEditor({ open: false, point: null, draft: null });
    setStudyCapture({ open: false, kind: 'knowledge' });
    setUpload({ open: false, category: 'study', attachToZomi: false });
    setPreviewMaterialId(null);
    setConfirm(null);
  };

  const resetLocalViewData = () => {
    setExams([]);
    setMaterials([]);
    setMessages([]);
    setKnowledge([]);
    setMistakes([]);
    const fresh = { ...DEFAULT_SETTINGS };
    setSettings(fresh);
    settingsRef.current = fresh;
    dataRef.current = {
      exams: [],
      materials: [],
      messages: [],
      knowledge: [],
      mistakes: [],
      settings: fresh,
    };
    resetCloudRefs();
  };

  /**
   * Keep a local cache for the same account, but never let a different
   * account inherit data left on this device. A missing owner means this is
   * the first login after upgrading from the anonymous local-first version.
   */
  const prepareLocalDataForUser = async (userId: string) => {
    const owner = await loadLocalOwner();
    if (owner && owner !== userId) {
      await clearAllData();
      resetLocalViewData();
      resetTransientUi();
      navigate('home');
    }
    await saveLocalOwner(userId);
  };

  const cloudErrorMessage = (error: unknown) =>
    error instanceof Error ? error.message : '云端同步失败，请稍后重试';

  const handleCloudFailure = (error: unknown, silent = false) => {
    const message = cloudErrorMessage(error);
    if (error instanceof ApiError && error.status === 401) {
      setUser(null);
      userRef.current = null;
      setCloudState('idle');
      cloudStateRef.current = 'idle';
      setCloudError('登录已过期，请重新登录');
      resetTransientUi();
      if (!silent) notify('登录已过期，请重新登录', 'error');
      return;
    }
    setCloudState('error');
    cloudStateRef.current = 'error';
    setCloudError(message);
    if (!silent) notify(message, 'error');
  };

  const downloadCloudMaterials = async (metadata: CloudMaterial[]): Promise<Material[]> => {
    const materials: Material[] = [];
    let missing = 0;
    for (const item of metadata) {
      try {
        const blob = await cloudApi.downloadFile(item.id, item.mimeType);
        materials.push({ ...item, blob });
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          missing += 1;
          continue;
        }
        throw error;
      }
    }
    if (missing > 0) {
      notify(`云端有 ${missing} 份资料文件缺失，已跳过这些文件`, 'error');
    }
    return materials;
  };

  const seedCloudFileIndex = async () => {
    try {
      const files = await cloudApi.listFiles();
      fileIndexRef.current = new Map(files.map((file) => [file.id, file.size]));
    } catch (error) {
      fileIndexRef.current = null;
      throw error;
    }
  };

  const syncCloudFiles = async (sourceMaterials: Material[], force = false) => {
    if (!fileIndexRef.current) await seedCloudFileIndex();
    const index = fileIndexRef.current ?? new Map<string, number>();
    const wantedIds = new Set(sourceMaterials.map((material) => material.id));
    for (const id of [...index.keys()]) {
      if (!wantedIds.has(id)) index.delete(id);
    }
    for (const material of sourceMaterials) {
      if (!force && index.get(material.id) === material.size) continue;
      const uploaded = await cloudApi.uploadFile(material.id, material.blob);
      index.set(material.id, uploaded.size);
    }
    fileIndexRef.current = index;
  };

  const applyCloudSnapshot = async (snapshot: unknown, revision: number, updatedAt: string | null) => {
    const parsed = parseBackupPayload(snapshot, settingsRef.current);
    const downloadedMaterials = await downloadCloudMaterials(parsed.materials);
    const sortedExams = sortExams(parsed.exams);
    const sortedMaterials = [...downloadedMaterials].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    );
    const sortedMessages = [...parsed.messages].sort((a, b) =>
      a.createdAt.localeCompare(b.createdAt),
    );
    const sortedKnowledge = [...parsed.knowledge].sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt),
    );
    const sortedMistakes = [...parsed.mistakes].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    );

    await replaceCloudData(
      sortedExams,
      sortedMaterials,
      sortedMessages,
      parsed.settings,
      sortedKnowledge,
      sortedMistakes,
    );

    const nextData = {
      exams: sortedExams,
      materials: sortedMaterials,
      messages: sortedMessages,
      knowledge: sortedKnowledge,
      mistakes: sortedMistakes,
      settings: parsed.settings,
    };
    setExams(sortedExams);
    setMaterials(sortedMaterials);
    setMessages(sortedMessages);
    setKnowledge(sortedKnowledge);
    setMistakes(sortedMistakes);
    setSettings(parsed.settings);
    settingsRef.current = parsed.settings;
    dataRef.current = nextData;
    lastUploadedSnapshotRef.current = snapshotKey(buildCloudSnapshot(nextData));
    fileIndexRef.current = new Map(
      sortedMaterials.map((material) => [material.id, material.size]),
    );
    setCloudRevision(revision);
    setCloudUpdatedAt(updatedAt || new Date().toISOString());
    setCloudError(null);
    setCloudState('ready');
    cloudStateRef.current = 'ready';
    setCloudSyncing(false);
    notify('已从云端恢复数据', 'success');
  };

  const uploadOnce = async (silent = true, forceFiles = false): Promise<boolean> => {
    if (!userRef.current) return false;
    const source = dataRef.current;
    const payload = buildCloudSnapshot(source);
    const currentSnapshotKey = snapshotKey(payload);
    const filesReady =
      fileIndexRef.current !== null &&
      source.materials.every((material) => fileIndexRef.current?.get(material.id) === material.size);
    if (!forceFiles && currentSnapshotKey === lastUploadedSnapshotRef.current && filesReady) {
      return false;
    }

    setCloudSyncing(true);
    setCloudError(null);
    try {
      const result = await cloudApi.write(payload);
      await syncCloudFiles(source.materials, forceFiles);
      lastUploadedSnapshotRef.current = currentSnapshotKey;
      setCloudRevision(result.revision);
      setCloudUpdatedAt(result.updatedAt);
      setCloudState('ready');
      cloudStateRef.current = 'ready';
      return true;
    } catch (error) {
      handleCloudFailure(error, silent);
      throw error;
    } finally {
      setCloudSyncing(false);
    }
  };

  const syncLatest = async (silent = true, forceFiles = false): Promise<boolean> => {
    if (!userRef.current) return false;
    if (syncInFlightRef.current) {
      syncPendingRef.current = true;
      return false;
    }
    syncInFlightRef.current = true;
    let uploadedAny = false;
    try {
      do {
        syncPendingRef.current = false;
        const uploaded = await uploadOnce(silent, forceFiles);
        uploadedAny = uploadedAny || uploaded;
        forceFiles = false;
      } while (
        syncPendingRef.current &&
        Boolean(userRef.current) &&
        cloudStateRef.current === 'ready'
      );
      return uploadedAny;
    } catch {
      return false;
    } finally {
      syncInFlightRef.current = false;
    }
  };

  const connectCloud = async () => {
    setCloudState('checking');
    cloudStateRef.current = 'checking';
    setCloudError(null);
    try {
      const cloud = await cloudApi.read();
      setCloudRevision(cloud.revision);
      setCloudUpdatedAt(cloud.updatedAt);
      const localEmpty = !hasLocalData(dataRef.current);

      if (!cloud.snapshot) {
        setCloudState('ready');
        cloudStateRef.current = 'ready';
        if (!localEmpty) await syncLatest(true);
        return;
      }

      if (localEmpty) {
        await applyCloudSnapshot(cloud.snapshot, cloud.revision, cloud.updatedAt);
        return;
      }

      const localKey = snapshotKey(buildCloudSnapshot(dataRef.current));
      if (snapshotKey(cloud.snapshot) === localKey) {
        lastUploadedSnapshotRef.current = localKey;
        await seedCloudFileIndex();
        setCloudState('ready');
        cloudStateRef.current = 'ready';
        // Repair missing files without overwriting any newer local changes.
        if (
          dataRef.current.materials.some(
            (material) => fileIndexRef.current?.get(material.id) !== material.size,
          )
        ) {
          await syncLatest(true);
        }
        return;
      }

      setCloudState('conflict');
      cloudStateRef.current = 'conflict';
    } catch (error) {
      handleCloudFailure(error, true);
    }
  };

  const bootstrapAccount = async () => {
    setAuthChecking(true);
    try {
      const me = await authApi.me();
      setBackendAvailable(true);
      if (!me) {
        setCloudState('idle');
        cloudStateRef.current = 'idle';
        setCloudError(null);
        return;
      }
      await prepareLocalDataForUser(me.id);
      resetTransientUi();
      setUser(me);
      userRef.current = me;
      resetCloudRefs();
      await connectCloud();
    } catch (error) {
      setBackendAvailable(false);
      setCloudState('unavailable');
      cloudStateRef.current = 'unavailable';
      setCloudError(cloudErrorMessage(error) || '当前页面没有连接 MiLearn 后端');
    } finally {
      setAuthChecking(false);
    }
  };

  const login = async (email: string, password: string) => {
    setAuthBusy(true);
    setCloudError(null);
    try {
      const nextUser = await authApi.login(email.trim(), password);
      setBackendAvailable(true);
      await prepareLocalDataForUser(nextUser.id);
      resetTransientUi();
      navigate('home');
      setUser(nextUser);
      userRef.current = nextUser;
      resetCloudRefs();
      await connectCloud();
    } finally {
      setAuthBusy(false);
    }
  };

  const requestEmailCode = (email: string, purpose: EmailCodePurpose) => {
    return authApi.sendEmailCode(email.trim(), purpose);
  };

  const register = async (
    email: string,
    password: string,
    displayName: string,
    code: string,
  ) => {
    setAuthBusy(true);
    setCloudError(null);
    try {
      const nextUser = await authApi.register(
        email.trim(),
        password,
        displayName.trim(),
        code.trim(),
      );
      setBackendAvailable(true);
      await prepareLocalDataForUser(nextUser.id);
      resetTransientUi();
      navigate('home');
      setUser(nextUser);
      userRef.current = nextUser;
      resetCloudRefs();
      await connectCloud();
    } finally {
      setAuthBusy(false);
    }
  };

  const resetPassword = async (email: string, code: string, password: string) => {
    setAuthBusy(true);
    setCloudError(null);
    try {
      const nextUser = await authApi.resetPassword(email.trim(), code.trim(), password);
      setBackendAvailable(true);
      await prepareLocalDataForUser(nextUser.id);
      resetTransientUi();
      navigate('home');
      setUser(nextUser);
      userRef.current = nextUser;
      resetCloudRefs();
      await connectCloud();
    } finally {
      setAuthBusy(false);
    }
  };

  const logout = async () => {
    setAuthBusy(true);
    try {
      await authApi.logout();
    } catch (error) {
      notify(cloudErrorMessage(error), 'error');
      setAuthBusy(false);
      return;
    }
    resetCloudRefs();
    resetTransientUi();
    navigate('home');
    setUser(null);
    userRef.current = null;
    setCloudState('idle');
    cloudStateRef.current = 'idle';
    setCloudUpdatedAt(null);
    setCloudRevision(0);
    setCloudError(null);
    setCloudSyncing(false);
    setAuthBusy(false);
  };

  const backupNow = async () => {
    if (!userRef.current) {
      notify('请先登录账号', 'error');
      return;
    }
    if (syncInFlightRef.current) {
      notify('正在同步，请稍候');
      return;
    }
    setCloudState('ready');
    cloudStateRef.current = 'ready';
    await syncLatest(false);
    if (cloudStateRef.current === 'ready') notify('已同步到云端', 'success');
  };

  const uploadLocalToCloud = async () => {
    if (!userRef.current) {
      notify('请先登录账号', 'error');
      return;
    }
    if (syncInFlightRef.current) {
      notify('正在同步，请稍候');
      return;
    }
    fileIndexRef.current = null;
    lastUploadedSnapshotRef.current = '';
    setCloudState('ready');
    cloudStateRef.current = 'ready';
    await syncLatest(false, true);
    if (cloudStateRef.current === 'ready') notify('本机数据已覆盖云端', 'success');
  };

  const restoreFromCloud = async () => {
    if (!userRef.current) {
      notify('请先登录账号', 'error');
      return;
    }
    if (syncInFlightRef.current) {
      notify('正在同步，请稍候');
      return;
    }
    setCloudSyncing(true);
    setCloudError(null);
    try {
      const cloud = await cloudApi.read();
      if (!cloud.snapshot) {
        notify('云端还没有备份数据', 'error');
        setCloudState('ready');
        cloudStateRef.current = 'ready';
        return;
      }
      await applyCloudSnapshot(cloud.snapshot, cloud.revision, cloud.updatedAt);
    } catch (error) {
      handleCloudFailure(error, false);
    } finally {
      setCloudSyncing(false);
    }
  };

  const retrySync = async () => {
    if (!userRef.current) {
      notify('请先登录账号', 'error');
      return;
    }
    setCloudState('ready');
    cloudStateRef.current = 'ready';
    await syncLatest(false);
    if (cloudStateRef.current === 'ready') notify('云端同步已恢复', 'success');
  };

  const retryBackend = async () => {
    if (authChecking) return;
    await bootstrapAccount();
  };

  useEffect(() => {
    if (!ready || authStartedRef.current) return;
    authStartedRef.current = true;
    void bootstrapAccount();
    // Account bootstrapping is intentionally a one-shot after local IndexedDB loads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  useEffect(() => {
    if (!ready || !user || cloudState !== 'ready') return;
    if (syncInFlightRef.current) {
      syncPendingRef.current = true;
      return;
    }
    if (autoSyncTimerRef.current) window.clearTimeout(autoSyncTimerRef.current);
    autoSyncTimerRef.current = window.setTimeout(() => {
      autoSyncTimerRef.current = null;
      void syncLatest(true);
    }, 1400);
    return () => {
      if (autoSyncTimerRef.current) {
        window.clearTimeout(autoSyncTimerRef.current);
        autoSyncTimerRef.current = null;
      }
    };
    // Local data references change whenever anything the user owns is edited.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, user, cloudState, exams, materials, messages, knowledge, mistakes, settings]);

  const account: AccountStore = {
    user,
    checking: authChecking,
    busy: authBusy,
    backendAvailable,
    cloudState,
    cloudUpdatedAt,
    cloudRevision,
    cloudError,
    syncing: cloudSyncing,
    login,
    requestEmailCode,
    register,
    resetPassword,
    logout,
    backupNow,
    restoreFromCloud,
    uploadLocalToCloud,
    retrySync,
    retryBackend,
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
      const parsed: unknown = JSON.parse(text);
      const imported = parseBackupPayload(parsed, settingsRef.current);
      if (!imported.exams.length && !imported.knowledge.length) {
        throw new Error('备份中没有可导入的记录');
      }
      const importedExams = imported.exams;
      const importedKnowledge = imported.knowledge;
      const importedMistakes = imported.mistakes;
      const importedMessages = imported.messages;
      const merged = imported.settings;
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
    account,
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
