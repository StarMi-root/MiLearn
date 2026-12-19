import { useMemo } from 'react';
import { materialCategoryMeta } from '../constants';
import { analyzeExam } from '../lib/analysis';
import { formatDate, formatBytes, percent } from '../lib/format';
import { useApp } from '../store/AppStore';
import { Icon, PrimaryButton } from '../components/Icon';
import { EmptyState, PageHeader } from '../components/EmptyState';
import { useTranslation } from '../hooks/useTranslation';

export function FavoritesPage() {
  const app = useApp();
  const { t } = useTranslation();
  const favoriteExams = useMemo(() => app.exams.filter((exam) => exam.favorite), [app.exams]);
  const favoriteMaterials = useMemo(
    () => app.materials.filter((material) => material.favorite),
    [app.materials],
  );
  const isEmpty = !favoriteExams.length && !favoriteMaterials.length;

  return (
    <div className="page favorites-page">
      <PageHeader
        eyebrow={t('favoritesEyebrow')}
        title={t('favoritesTitle')}
        description={t('favoritesDesc')}
      />

      {isEmpty ? (
        <article className="card favorites-empty">
          <EmptyState
            icon="star"
            title={t('favoritesEmptyTitle')}
            description={t('favoritesEmptyDesc')}
            actionLabel={app.exams.length ? t('favoritesViewAnalysis') : t('addExam')}
            onAction={() =>
              app.exams.length ? app.navigate('analysis') : app.openExamForm(null)
            }
            secondaryLabel={app.materials.length ? t('favoritesBrowseMaterials') : t('materialsUpload')}
            onSecondary={() =>
              app.materials.length ? app.navigate('materials') : app.openUpload('study')
            }
          />
        </article>
      ) : (
        <div className="favorites-layout">
          <section className="favorites-section">
            <div className="section-head">
              <div>
                <span className="section-eyebrow">{t('favoritesExamsSection')}</span>
                <h2>{t('favoritesExamsTitle')}</h2>
              </div>
              <span className="card-note">{favoriteExams.length} {t("exams")}</span>
            </div>
            {favoriteExams.length ? (
              <div className="favorite-exam-grid">
                {[...favoriteExams].reverse().map((exam) => {
                  const analysis = analyzeExam(exam, app.exams);
                  return (
                    <article className="favorite-exam card" key={exam.id}>
                      <div className="favorite-exam-top">
                        <span className="favorite-date">{formatDate(exam.date)}</span>
                        <button
                          type="button"
                          className="icon-ghost is-favorite"
                          aria-label={t('favoritesUnfavoriteAria')}
                          onClick={() => void app.toggleExamFavorite(exam.id)}
                        >
                          <Icon name="star" size={20} filled />
                        </button>
                      </div>
                      <button
                        type="button"
                        className="favorite-exam-main"
                        onClick={() => void app.selectExam(exam.id, true)}
                      >
                        <h3>{exam.name}</h3>
                        <div className="favorite-score-row">
                          <strong>
                            {analysis.totalScore}
                            <small>/{analysis.totalFull}</small>
                          </strong>
                          <span>{percent(analysis.totalRate, 1)}</span>
                        </div>
                        <div className="favorite-exam-meta">
                          {exam.gradeRank != null ? <span>{t('gradeRankShort')} #{exam.gradeRank}</span> : null}
                          {exam.classRank != null ? <span>{t('classRankShort')} #{exam.classRank}</span> : null}
                          <span>{analysis.subjects.length} {t('subjectsCount')}</span>
                        </div>
                      </button>
                      <button
                        type="button"
                        className="favorite-open"
                        onClick={() => void app.selectExam(exam.id, true)}
                      >
                        {t('favoritesOpenDetail')}
                        <Icon name="arrow_forward" size={15} />
                      </button>
                    </article>
                  );
                })}
              </div>
            ) : (
              <EmptyState
                icon="history_edu"
                title={t('favoritesNoExamsTitle')}
                description={t('favoritesNoExamsDesc')}
                compact
              />
            )}
          </section>

          <section className="favorites-section">
            <div className="section-head">
              <div>
                <span className="section-eyebrow">{t('favoritesMaterialsSection')}</span>
                <h2>{t('favoritesMaterialsTitle')}</h2>
              </div>
              <span className="card-note">{favoriteMaterials.length} {t("materialsCount")}</span>
            </div>
            {favoriteMaterials.length ? (
              <div className="favorite-material-list">
                {favoriteMaterials.map((material) => {
                  const cat = materialCategoryMeta(material.category);
                  return (
                    <article className="favorite-material card" key={material.id}>
                      <button
                        type="button"
                        className="favorite-material-main"
                        onClick={() => app.previewMaterial(material.id)}
                      >
                        <span className="favorite-material-icon">
                          <Icon name={cat.icon} size={22} />
                        </span>
                        <span>
                          <strong>{material.name}</strong>
                          <small>
                            {cat.label} · {formatBytes(material.size)} · {formatDate(material.createdAt, false)}
                          </small>
                        </span>
                      </button>
                      <button
                        type="button"
                        className="icon-ghost is-favorite"
                        aria-label={t("favoritesUnfavoriteAria")}
                        onClick={() => void app.toggleMaterialFavorite(material.id)}
                      >
                        <Icon name="star" size={20} filled />
                      </button>
                    </article>
                  );
                })}
              </div>
            ) : (
              <EmptyState
                icon="folder_open"
                title={t('favoritesNoMaterialsTitle')}
                description={t('favoritesNoMaterialsDesc')}
                compact
                actionLabel={t('favoritesGoMaterials')}
                onAction={() => app.navigate('materials')}
              />
            )}
          </section>
        </div>
      )}

      {!isEmpty ? (
        <div className="favorites-cta card">
          <div>
            <span className="section-eyebrow">{t('favoritesNextEyebrow')}</span>
            <h3>{t('favoritesNextTitle')}</h3>
            <p>{t('favoritesNextDesc')}</p>
          </div>
          <PrimaryButton icon="auto_awesome" onClick={() => app.openZomi()}>
            {t('favoritesStartChat')}
          </PrimaryButton>
        </div>
      ) : null}
    </div>
  );
}
