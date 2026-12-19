import { sortExams, computeTotal } from '../lib/analysis';
import { useApp } from '../store/AppStore';
import { Icon } from './Icon';
import { useTranslation } from '../hooks/useTranslation';

export function ExamRail() {
  const app = useApp();
  const { t } = useTranslation();
  const ordered = [...sortExams(app.exams)].reverse();

  return (
    <aside className="exam-rail" aria-label={t('examSwitchAria')}>
      <div className="exam-rail-head">
        <span>{t('navExam')}</span>
        <span className="exam-count">{app.exams.length}</span>
      </div>
      <div className="exam-rail-list">
        {ordered.map((exam) => {
          const total = computeTotal(exam);
          const active = app.selectedExam?.id === exam.id;
          return (
            <button
              key={exam.id}
              type="button"
              className={`exam-chip ${active ? 'is-active' : ''}`.trim()}
              onClick={() => void app.selectExam(exam.id, true)}
              title={`${exam.name} · ${t('thisTotal')} ${total.score}/${total.full}`}
              aria-current={active ? 'true' : undefined}
            >
              <span className="exam-chip-icon">
                <Icon name="history_edu" size={22} filled={active} />
                {exam.favorite ? <Icon name="star" size={11} filled className="exam-fav-dot" /> : null}
              </span>
              <span className="exam-chip-label">{exam.name}</span>
            </button>
          );
        })}
        <button
          type="button"
          className="exam-chip exam-add-chip"
          onClick={() => app.openExamForm(null)}
          title={t('addExam')}
        >
          <span className="exam-chip-add-icon">
            <Icon name="add" size={24} />
          </span>
          <span className="exam-chip-label">{t('addExam')}</span>
        </button>
      </div>
      {!app.exams.length ? (
        <p className="exam-rail-empty">{t('noExamsYet')}</p>
      ) : null}
    </aside>
  );
}
