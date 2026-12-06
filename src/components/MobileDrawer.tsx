import { useEffect } from 'react';
import { navItemsFor } from '../constants';
import { sortExams, computeTotal } from '../lib/analysis';
import { useApp } from '../store/AppStore';
import { Icon } from './Icon';
import { ModeSwitch } from './ModePill';

export function MobileDrawer() {
  const app = useApp();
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
      <aside className="app-drawer" role="dialog" aria-label="导航菜单" aria-modal="true">
        <div className="drawer-head">
          <div className="brand-lockup">
            <div className="brand-mark">
              <Icon name="auto_stories" size={20} filled />
            </div>
            <div>
              <h2>MiLearn</h2>
              <p>{app.settings.studentName || '我的学习空间'}</p>
            </div>
          </div>
          <button
            type="button"
            className="icon-ghost"
            aria-label="关闭导航"
            onClick={() => app.setDrawerOpen(false)}
          >
            <Icon name="close" size={22} />
          </button>
        </div>
        <div className="drawer-mode-block">
          <div className="drawer-mode-copy">
            <span className="drawer-mode-kicker">学习模式</span>
            <p>
              {studyMode
                ? '整理知识点、抽问复习、拍照解析，不分析考试成绩。'
                : '记录考试、分析成绩和趋势，复盘每一次考试。'}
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
              <span>辅助学习</span>
              <button
                type="button"
                className="text-link"
                onClick={() => {
                  app.setDrawerOpen(false);
                  app.navigate('knowledge');
                }}
              >
                知识库
              </button>
            </div>
            <div className="drawer-study-stats">
              <span>
                <strong>{app.knowledge.length}</strong>
                <small>知识点</small>
              </span>
              <span>
                <strong>{app.mistakes.filter((mistake) => !mistake.resolved).length}</strong>
                <small>待复习错题</small>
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
                新建知识点
              </button>
              <button
                type="button"
                onClick={() => {
                  app.setDrawerOpen(false);
                  app.openStudyCapture('question');
                }}
              >
                <Icon name="photo_camera" size={19} />
                拍照解题
              </button>
            </div>
          </div>
        ) : (
          <div className="drawer-section" data-menu-trigger>
            <div className="drawer-section-head">
              <span>我的考试</span>
              <button
                type="button"
                className="text-link"
                onClick={() => {
                  app.setDrawerOpen(false);
                  app.openExamForm(null);
                }}
              >
                添加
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
                          {total.score} / {total.full} 分
                        </span>
                      </span>
                      {exam.gradeRank != null ? (
                        <span className="drawer-rank">年排 {exam.gradeRank}</span>
                      ) : null}
                    </button>
                  );
                })
              ) : (
                <p className="drawer-empty">还没有考试，添加第一场开始记录。</p>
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
            <strong>问问 Zomi</strong>
            <span>{studyMode ? '整理知识点、出题与答疑' : 'AI 学习助手随时在线'}</span>
          </span>
          <Icon name="chevron_right" size={20} />
        </button>
      </aside>
    </div>
  );
}
