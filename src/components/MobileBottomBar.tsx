import { sortExams } from '../lib/analysis';
import { useApp } from '../store/AppStore';
import { Icon } from './Icon';

export function MobileBottomBar() {
  const app = useApp();
  const recent = [...sortExams(app.exams)].reverse().slice(0, 4);

  return (
    <nav className="mobile-bottom-bar" aria-label="考试切换">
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
        <span className="bottom-label">添加考试</span>
      </button>
    </nav>
  );
}
