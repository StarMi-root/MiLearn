import { sortExams } from '../lib/analysis';
import { useApp } from '../store/AppStore';
import { Icon } from './Icon';
import { useTranslation } from '../hooks/useTranslation';

export function MobileBottomBar() {
  const app = useApp();
  const { t } = useTranslation();
  const studyMode = app.settings.learningMode === 'study';
  const recent = [...sortExams(app.exams)].reverse().slice(0, 4);

  if (studyMode) {
    const studyItems = [
      { id: 'knowledge' as const, label: t('navKnowledge'), icon: 'menu_book' },
      { id: 'review' as const, label: t('navReview'), icon: 'quiz' },
      { id: 'mistakes' as const, label: t('navMistakes'), icon: 'error_med' },
    ];
    return (
      <nav className="mobile-bottom-bar study-bottom-bar" aria-label={t('studyQuickActions')}>
        {studyItems.map((item) => {
          const active = app.route.name === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`bottom-item ${active ? 'is-active' : ''}`.trim()}
              onClick={() => app.navigate(item.id)}
              aria-current={active ? 'page' : undefined}
            >
              <span className="bottom-pill">
                <Icon name={item.icon} size={22} filled={active} />
              </span>
              <span className="bottom-label">{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          className="bottom-item bottom-add"
          onClick={() => app.openStudyCapture('question')}
        >
          <span className="bottom-pill">
            <Icon name="photo_camera" size={22} />
          </span>
          <span className="bottom-label">{t('photoSolve')}</span>
        </button>
      </nav>
    );
  }

  return (
    <nav className="mobile-bottom-bar" aria-label={t('examSwitchAria')}>
      {recent.map((exam) => {
        const active = app.selectedExam?.id === exam.id;
        return (
          <button
            key={exam.id}
            type="button"
            className={`bottom-item ${active ? 'is-active' : ''}`.trim()}
            onClick={() => void app.selectExam(exam.id, true)}
            aria-current={active ? 'page' : undefined}
          >
            <span className="bottom-pill">
              <Icon name="history_edu" size={22} filled={active} />
            </span>
            <span className="bottom-label">{exam.name}</span>
          </button>
        );
      })}
      <button
        type="button"
        className="bottom-item bottom-add"
        onClick={() => app.openExamForm(null)}
      >
        <span className="bottom-pill">
          <Icon name="add" size={22} />
        </span>
        <span className="bottom-label">{t('addExam')}</span>
      </button>
    </nav>
  );
}
