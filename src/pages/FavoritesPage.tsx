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
            actionLabel={app.exams.length ? '查看成绩分析' : '添加考试'}
            onAction={() =>
              app.exams.length ? app.navigate('analysis') : app.openExamForm(null)
            }
            secondaryLabel={app.materials.length ? '浏览资料库' : '上传资料'}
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
                <span className="section-eyebrow">考试</span>
                <h2>收藏的考试</h2>
              </div>
              <span className="card-note">{favoriteExams.length} 场</span>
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
                          aria-label="取消收藏"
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
                          {exam.gradeRank != null ? <span>年级 #{exam.gradeRank}</span> : null}
                          {exam.classRank != null ? <span>班级 #{exam.classRank}</span> : null}
                          <span>{analysis.subjects.length} 个科目</span>
                        </div>
                      </button>
                      <button
                        type="button"
                        className="favorite-open"
                        onClick={() => void app.selectExam(exam.id, true)}
                      >
                        打开详情
                        <Icon name="arrow_forward" size={15} />
                      </button>
                    </article>
                  );
                })}
              </div>
            ) : (
              <EmptyState
                icon="history_edu"
                title="还没有收藏考试"
                description="收藏考试后可以在这里快速打开。"
                compact
              />
            )}
          </section>

          <section className="favorites-section">
            <div className="section-head">
              <div>
                <span className="section-eyebrow">资料</span>
                <h2>收藏的资料</h2>
              </div>
              <span className="card-note">{favoriteMaterials.length} 份</span>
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
                        aria-label="取消收藏"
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
                title="还没有收藏资料"
                description="常用答题规范、改卷标准可以收藏起来。"
                compact
                actionLabel="去资料库"
                onAction={() => app.navigate('materials')}
              />
            )}
          </section>
        </div>
      )}

      {!isEmpty ? (
        <div className="favorites-cta card">
          <div>
            <span className="section-eyebrow">下一步</span>
            <h3>让 Zomi 结合收藏内容给你建议</h3>
            <p>选择资料附件后，它会基于你真正关心的材料来回答。</p>
          </div>
          <PrimaryButton icon="auto_awesome" onClick={() => app.openZomi()}>
            开始对话
          </PrimaryButton>
        </div>
      ) : null}
    </div>
  );
}
