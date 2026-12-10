import { useApp } from '../store/AppStore';
import { Icon } from './Icon';

export function ModePill() {
  const app = useApp();
  const study = app.settings.learningMode === 'study';
  const nextLabel = study ? '考试分析' : '辅助学习';

  return (
    <button
      type="button"
      className={`mode-pill ${study ? 'is-study' : 'is-exam'}`.trim()}
      onClick={() => void app.switchMode(study ? 'exam' : 'study')}
      aria-label={`当前为${study ? '辅助学习' : '考试分析'}模式，切换到${nextLabel}模式`}
      title={`切换到${nextLabel}模式`}
    >
      <Icon name={study ? 'school' : 'monitoring'} size={17} filled />
      <span>{study ? '辅助学习' : '考试分析'}</span>
      <Icon name="swap_horiz" size={15} className="mode-pill-swap" />
    </button>
  );
}

export function ModeSwitch() {
  const app = useApp();
  const mode = app.settings.learningMode;
  return (
    <div className="mode-switch" role="group" aria-label="学习模式">
      <button
        type="button"
        className={`mode-switch-option ${mode === 'exam' ? 'is-selected' : ''}`.trim()}
        onClick={() => void app.switchMode('exam')}
        aria-pressed={mode === 'exam'}
      >
        <Icon name="monitoring" size={18} filled={mode === 'exam'} />
        <span>考试分析</span>
      </button>
      <button
        type="button"
        className={`mode-switch-option ${mode === 'study' ? 'is-selected' : ''}`.trim()}
        onClick={() => void app.switchMode('study')}
        aria-pressed={mode === 'study'}
      >
        <Icon name="school" size={18} filled={mode === 'study'} />
        <span>辅助学习</span>
      </button>
    </div>
  );
}
