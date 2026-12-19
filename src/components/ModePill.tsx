import { useApp } from '../store/AppStore';
import { useTranslation } from '../hooks/useTranslation';
import { Icon } from './Icon';

export function ModePill() {
  const app = useApp();
  const { t } = useTranslation();
  const study = app.settings.learningMode === 'study';
  const nextLabel = study ? t('examAnalysis') : t('assistedStudy');

  return (
    <button
      type="button"
      className={`mode-pill ${study ? 'is-study' : 'is-exam'}`.trim()}
      onClick={() => void app.switchMode(study ? 'exam' : 'study')}
      aria-label={`${t('currentMode')}: ${study ? t('modeStudy') : t('modeExam')}. ${study ? t('switchToExam') : t('switchToStudy')}`}
      title={study ? t('switchToExam') : t('switchToStudy')}
    >
      <Icon name={study ? 'school' : 'monitoring'} size={17} filled />
      <span>{study ? t('assistedStudy') : t('examAnalysis')}</span>
      <Icon name="swap_horiz" size={15} className="mode-pill-swap" />
    </button>
  );
}

export function ModeSwitch() {
  const app = useApp();
  const { t } = useTranslation();
  const mode = app.settings.learningMode;
  return (
    <div className="mode-switch" role="group" aria-label={t('learningMode')}>
      <button
        type="button"
        className={`mode-switch-option ${mode === 'exam' ? 'is-selected' : ''}`.trim()}
        onClick={() => void app.switchMode('exam')}
        aria-pressed={mode === 'exam'}
      >
        <Icon name="monitoring" size={18} filled={mode === 'exam'} />
        <span>{t('examAnalysis')}</span>
      </button>
      <button
        type="button"
        className={`mode-switch-option ${mode === 'study' ? 'is-selected' : ''}`.trim()}
        onClick={() => void app.switchMode('study')}
        aria-pressed={mode === 'study'}
      >
        <Icon name="school" size={18} filled={mode === 'study'} />
        <span>{t('assistedStudy')}</span>
      </button>
    </div>
  );
}
