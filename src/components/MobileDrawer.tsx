import { useEffect } from 'react';
import { navItemsFor } from '../constants';
import { sortExams, computeTotal } from '../lib/analysis';
import { useApp } from '../store/AppStore';
import { Icon } from './Icon';
import { ModeSwitch } from './ModePill';
import { useTranslation } from '../hooks/useTranslation';

export function MobileDrawer() {
  const app = useApp();
  const { t } = useTranslation();
  const studyMode = app.settings.learningMode === 'study';
  const items = navItemsFor(app.settings.learningMode);

  useEffect(() => {
    if (!app.drawerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') app.setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [app.drawerOpen, app.setDrawerOpen]);

  if (!app.drawerOpen) return null;

  const ordered = [...sortExams(app.exams)].reverse();

  return (
    <div className="drawer-layer">
      <div className="drawer-scrim" onClick={() => app.setDrawerOpen(false)} />
      <aside className="app-drawer" role="dialog" aria-label={t('navMenuAria')} aria-modal="true">
        <div className="drawer-head">
          <div className="brand-lockup">
            <div className="brand-mark">
              <Icon name="auto_stories" size={20} filled />
            </div>
            <div>
              <h2>MiLearn</h2>
              <p>{app.settings.studentName || t('myWorkspace')}</p>
            </div>
          </div>
          <button
            type="button"
            className="icon-ghost"
            aria-label={t('closeNavAria')}
            onClick={() => app.setDrawerOpen(false)}
          >
            <Icon name="close" size={22} />
          </button>
        </div>
        <div className="drawer-mode-block">
          <div className="drawer-mode-copy">
            <span className="drawer-mode-kicker">{t('drawerLearningMode')}</span>
            <p>
              {studyMode
                ? t('studyDrawerDesc')
                : t('examDrawerDesc')}
            </p>
          </div>
          <ModeSwitch />
        </div>
        <nav className="drawer-nav">
          {items.map((item) => {
            const active = app.route.name === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`drawer-nav-item ${active ? 'is-active' : ''}`.trim()}
                onClick={() => {
                  app.setDrawerOpen(false);
                  app.navigate(item.id);
                }}
              >
                <span className="drawer-nav-icon">
                  <Icon name={item.icon} size={22} filled={active} />
                </span>
                {item.label}
              </button>
            );
          })}
        </nav>
        {studyMode ? (
          <div className="drawer-section">
            <div className="drawer-section-head">
              <span>{t('assistedStudySection')}</span>
              <button
                type="button"
                className="text-link"
                onClick={() => {
                  app.setDrawerOpen(false);
                  app.navigate('knowledge');
                }}
              >
                {t('knowledgeTitle')}
              </button>
            </div>
            <div className="drawer-study-stats">
              <span>
                <strong>{app.knowledge.length}</strong>
                <small>{t('knowledgePointLabel')}</small>
              </span>
              <span>
                <strong>{app.mistakes.filter((mistake) => !mistake.resolved).length}</strong>
                <small>{t('pendingMistakesLabel')}</small>
              </span>
            </div>
            <div className="drawer-study-actions">
              <button
                type="button"
                onClick={() => {
                  app.setDrawerOpen(false);
                  app.openKnowledgeEditor(null);
                }}
              >
                <Icon name="note_add" size={19} />
                {t('newKnowledgeLabel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  app.setDrawerOpen(false);
                  app.openStudyCapture('question');
                }}
              >
                <Icon name="photo_camera" size={19} />
                {t('photoSolveLabel')}
              </button>
            </div>
          </div>
        ) : (
          <div className="drawer-section" data-menu-trigger>
            <div className="drawer-section-head">
              <span>{t('myExamsSection')}</span>
              <button
                type="button"
                className="text-link"
                onClick={() => {
                  app.setDrawerOpen(false);
                  app.openExamForm(null);
                }}
              >
                {t('addLabel')}
              </button>
            </div>
            <div className="drawer-exams">
              {ordered.length ? (
                ordered.map((exam) => {
                  const total = computeTotal(exam);
                  return (
                    <button
                      key={exam.id}
                      type="button"
                      className={`drawer-exam ${app.selectedExam?.id === exam.id ? 'is-active' : ''}`.trim()}
                      onClick={() => {
                        app.setDrawerOpen(false);
                        void app.selectExam(exam.id, true);
                      }}
                    >
                      <span className="drawer-exam-icon">
                        <Icon name="history_edu" size={19} />
                      </span>
                      <span className="drawer-exam-text">
                        <strong>{exam.name}</strong>
                        <span>
                          {total.score} / {total.full} {t("pointsUnit")}
                        </span>
                      </span>
                      {exam.gradeRank != null ? (
                        <span className="drawer-rank">{t('gradeRankShortLabel')} {exam.gradeRank}</span>
                      ) : null}
                    </button>
                  );
                })
              ) : (
                <p className="drawer-empty">{t('noExamDrawer')}</p>
              )}
            </div>
          </div>
        )}
        <button
          type="button"
          className="drawer-zomi"
          onClick={() => {
            app.setDrawerOpen(false);
            app.openZomi();
          }}
        >
          <span className="drawer-zomi-orb">
            <Icon name="auto_awesome" size={22} filled />
          </span>
          <span>
            <strong>{t("askZomi")}</strong>
            <span>{studyMode ? t('zomiStudyDrawerDesc') : t('zomiExamDrawerDesc')}</span>
          </span>
          <Icon name="chevron_right" size={20} />
        </button>
      </aside>
    </div>
  );
}
