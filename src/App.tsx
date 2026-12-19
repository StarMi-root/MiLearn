import { useEffect } from 'react';
import { useApp } from './store/AppStore';
import { useTranslation } from './hooks/useTranslation';
import { AccountGate } from './components/AccountGate';
import { AppBar } from './components/AppBar';
import { NavRail } from './components/NavRail';
import { ExamRail } from './components/ExamRail';
import { MobileBottomBar } from './components/MobileBottomBar';
import { MobileDrawer } from './components/MobileDrawer';
import { ZomiDock } from './components/ZomiDock';
import { ZomiPanel } from './components/ZomiPanel';
import { ExamFormSheet } from './components/ExamFormSheet';
import { MaterialUploadSheet } from './components/MaterialUploadSheet';
import { MaterialPreviewSheet } from './components/MaterialPreviewSheet';
import { ConfirmDialog } from './components/ConfirmDialog';
import { Toast } from './components/Toast';
import { TonalFab } from './components/Icon';
import { HomePage } from './pages/HomePage';
import { StudyHomePage } from './pages/StudyHomePage';
import { AnalysisPage } from './pages/AnalysisPage';
import { ExamDetailPage } from './pages/ExamDetailPage';
import { KnowledgePage } from './pages/KnowledgePage';
import { ReviewPage } from './pages/ReviewPage';
import { MistakesPage } from './pages/MistakesPage';
import { MaterialsPage } from './pages/MaterialsPage';
import { FavoritesPage } from './pages/FavoritesPage';
import { SearchPage } from './pages/SearchPage';
import { SettingsPage } from './pages/SettingsPage';
import { KnowledgeEditorSheet } from './components/KnowledgeEditorSheet';
import { StudyCaptureSheet } from './components/StudyCaptureSheet';
import { Icon } from './components/Icon';

function BootScreen() {
  const { t } = useTranslation();
  return (
    <div className="boot-screen">
      <div className="boot-orb">
        <Icon name="auto_stories" size={34} filled />
      </div>
      <h1>MiLearn</h1>
      <p>{t('bootConnecting')}</p>
      <div className="boot-loader">
        <span />
      </div>
    </div>
  );
}

export default function App() {
  const app = useApp();
  const { t, lang } = useTranslation();

  useEffect(() => {
    if (!app.ready) return;
    document.title =
      app.settings.learningMode === 'study'
        ? t('titleStudy')
        : t('titleExam');
  }, [app.ready, app.settings.learningMode, t, lang]);

  if (!app.ready) return <BootScreen />;

  // MiLearn is account-gated: no learning data is rendered before the backend
  // session is confirmed and the initial cloud/local reconciliation finishes.
  if (
    !app.account.user ||
    app.account.checking ||
    app.account.cloudState === 'checking'
  ) {
    return <AccountGate />;
  }

  const studyMode = app.settings.learningMode === 'study';
  let page = studyMode ? <StudyHomePage /> : <HomePage />;
  if (studyMode) {
    if (app.route.name === 'knowledge') page = <KnowledgePage />;
    else if (app.route.name === 'review') page = <ReviewPage />;
    else if (app.route.name === 'mistakes') page = <MistakesPage />;
    else if (app.route.name === 'materials') page = <MaterialsPage />;
    else if (app.route.name === 'settings') page = <SettingsPage />;
    else page = <StudyHomePage />;
  } else if (app.route.name === 'analysis') page = <AnalysisPage />;
  else if (app.route.name === 'exam') page = <ExamDetailPage />;
  else if (app.route.name === 'materials') page = <MaterialsPage />;
  else if (app.route.name === 'favorites') page = <FavoritesPage />;
  else if (app.route.name === 'search') page = <SearchPage />;
  else if (app.route.name === 'settings') page = <SettingsPage />;

  const examForFab =
    !studyMode && app.route.name === 'exam'
      ? app.exams.find((exam) => exam.id === app.route.id) ?? null
      : null;

  let fab: { icon: string; label: string; onClick: () => void } | null = null;
  if (studyMode) {
    if (app.route.name === 'home' || app.route.name === 'knowledge') {
      fab = {
        icon: 'note_add',
        label: t('fabNewKnowledge'),
        onClick: () => app.openKnowledgeEditor(null),
      };
    } else if (app.route.name === 'review' || app.route.name === 'mistakes') {
      fab = {
        icon: app.route.name === 'review' ? 'photo_camera' : 'quiz',
        label: app.route.name === 'review' ? t('fabPhotoQuestion') : t('fabReview'),
        onClick: () =>
          app.route.name === 'review'
            ? app.openStudyCapture('question')
            : app.navigate('review'),
      };
    } else if (app.route.name === 'materials') {
      fab = { icon: 'upload_file', label: t('fabUpload'), onClick: () => app.openUpload('study') };
    }
  } else if (app.route.name === 'home' || app.route.name === 'analysis') {
    fab = { icon: 'edit', label: t('fabAddExam'), onClick: () => app.openExamForm(null) };
  } else if (app.route.name === 'exam' && examForFab) {
    fab = { icon: 'edit', label: t('fabEditExam'), onClick: () => app.openExamForm(examForFab) };
  } else if (app.route.name === 'materials') {
    fab = { icon: 'upload_file', label: t('fabUpload'), onClick: () => app.openUpload('study') };
  }

  return (
    <div className={`app-shell ${app.navExpanded ? 'nav-expanded' : ''}`.trim()}>
      <a className="skip-link" href="#main-content">
        {t('skipToMain')}
      </a>
      <div className="desktop-rails">
        <NavRail />
        {!studyMode ? <ExamRail /> : null}
      </div>
      <div className="main-column">
        <AppBar />
        {app.loadError ? (
          <div className="storage-warning" role="alert">
            <Icon name="warning" size={18} filled />
            {app.loadError}
          </div>
        ) : null}
        <main id="main-content" className="main-content">
          <div
            key={app.routeKey}
            className={`page-transition is-${app.direction}`.trim()}
          >
            {page}
          </div>
        </main>
      </div>

      <MobileBottomBar />
      {app.route.name === 'home' ? <ZomiDock /> : null}
      {fab ? (
        <TonalFab
          icon={fab.icon}
          label={fab.label}
          onClick={fab.onClick}
          className={`context-fab ${app.route.name === 'home' ? 'on-home' : ''}`.trim()}
        />
      ) : null}

      <MobileDrawer />
      <ZomiPanel />
      <KnowledgeEditorSheet />
      <StudyCaptureSheet />
      <ExamFormSheet />
      <MaterialUploadSheet />
      <MaterialPreviewSheet />
      <ConfirmDialog />
      <Toast />
    </div>
  );
}
