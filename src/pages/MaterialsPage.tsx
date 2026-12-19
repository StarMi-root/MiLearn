import { useEffect, useMemo, useState } from 'react';
import { MATERIAL_CATEGORIES, materialCategoryMeta } from '../constants';
import { fileIcon, fileTypeLabel, isImageFile } from '../lib/files';
import { formatDate, daysAgo, formatBytes } from '../lib/format';
import { useApp } from '../store/AppStore';
import type { Material, MaterialCategory } from '../types';
import { Icon, IconButton, PrimaryButton } from '../components/Icon';
import { Field } from '../components/Field';
import { EmptyState, PageHeader } from '../components/EmptyState';
import { useTranslation } from '../hooks/useTranslation';

function MaterialThumb({ material }: { material: Material }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!isImageFile(material.mimeType, material.name)) {
      setUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(material.blob);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [material.id, material.blob, material.mimeType, material.name]);

  if (url) {
    return (
      <div className="material-thumb has-image">
        <img src={url} alt="" loading="lazy" />
      </div>
    );
  }
  return (
    <div className="material-thumb">
      <Icon name={fileIcon(material)} size={30} />
      <span>{fileTypeLabel(material)}</span>
    </div>
  );
}

export function MaterialsPage() {
  const app = useApp();
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | MaterialCategory>('all');

  const counts = useMemo(() => {
    const map: Record<string, number> = { all: app.materials.length };
    MATERIAL_CATEGORIES.forEach((item) => {
      map[item.id] = app.materials.filter((m) => m.category === item.id).length;
    });
    return map;
  }, [app.materials]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return app.materials.filter((material) => {
      if (category !== 'all' && material.category !== category) return false;
      if (!q) return true;
      return (
        material.name.toLowerCase().includes(q) ||
        material.notes?.toLowerCase().includes(q) ||
        material.text?.toLowerCase().includes(q)
      );
    });
  }, [app.materials, category, query]);

  return (
    <div className="page materials-page">
      <PageHeader
        eyebrow={t('materialsEyebrow')}
        title={t('materialsTitle')}
        description={t('zomiPageMaterialsDesc')}
        actions={
          <PrimaryButton icon="upload_file" onClick={() => app.openUpload('study')}>
            {t('materialsUpload')}
          </PrimaryButton>
        }
      />

      <div className="materials-toolbar">
        <Field
          label={t('materialsSearchLabel')}
          value={query}
          onChange={setQuery}
          leadingIcon="search"
          placeholder={t('materialsSearchPlaceholder')}
          className="materials-search"
        />
        <div className="chip-row" role="tablist" aria-label={t('materialsCategoryAria')}>
          <button
            type="button"
            className={`chip ${category === 'all' ? 'is-selected' : ''}`.trim()}
            onClick={() => setCategory('all')}
          >
            {t('materialsAll')}
            <span className="chip-count">{counts.all}</span>
          </button>
          {MATERIAL_CATEGORIES.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`chip ${category === item.id ? 'is-selected' : ''}`.trim()}
              onClick={() => setCategory(item.id)}
            >
              <Icon name={item.icon} size={16} />
              {item.short}
              <span className="chip-count">{counts[item.id]}</span>
            </button>
          ))}
        </div>
      </div>

      {!app.materials.length ? (
        <article className="card materials-empty-card">
          <EmptyState
            icon="folder_open"
            title={t('materialsEmptyTitle')}
            description={t('materialsEmptyDesc')}
            actionLabel={t('materialsUpload')}
            onAction={() => app.openUpload('paper')}
            secondaryLabel={t('askZomi')}
            onSecondary={() => app.openZomi()}
          >
            <div className="upload-quick-grid">
              {MATERIAL_CATEGORIES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="upload-quick"
                  onClick={() => app.openUpload(item.id)}
                >
                  <Icon name={item.icon} size={20} />
                  <span>
                    <strong>{item.short}</strong>
                    <small>{item.description}</small>
                  </span>
                </button>
              ))}
            </div>
          </EmptyState>
        </article>
      ) : filtered.length ? (
        <>
          <div className="materials-meta-row">
            <span>
              {category === 'all' ? t('materialsAll') : t('category'+category.charAt(0).toUpperCase()+category.slice(1))} · {filtered.length} {t('materialsCount')}
            </span>
            <span>{t('materialsSorted')}</span>
          </div>
          <div className="materials-grid">
            {filtered.map((material) => {
              const cat = materialCategoryMeta(material.category);
              const relatedExam = app.exams.find((exam) => exam.id === material.examId);
              return (
                <article
                  className="material-card card"
                  key={material.id}
                  onClick={() => app.previewMaterial(material.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      app.previewMaterial(material.id);
                    }
                  }}
                >
                  <MaterialThumb material={material} />
                  <div className="material-card-body">
                    <div className="material-card-top">
                      <span className={`material-category tone-${material.category}`}>
                        <Icon name={cat.icon} size={13} />
                        {cat.short}
                      </span>
                      <div className="material-card-actions" onClick={(event) => event.stopPropagation()}>
                        <IconButton
                          icon="star"
                          filled={material.favorite}
                          size={18}
                          label={material.favorite ? t('materialsUnfavorite') : t('materialsFavorite')}
                          toggled={material.favorite}
                          onClick={() => void app.toggleMaterialFavorite(material.id)}
                          className="compact-icon-button"
                        />
                      </div>
                    </div>
                    <h3 title={material.name}>{material.name}</h3>
                    <div className="material-meta">
                      <span>{fileTypeLabel(material)}</span>
                      <span>{formatBytes(material.size)}</span>
                      <span>{daysAgo(material.createdAt)}</span>
                    </div>
                    {relatedExam ? (
                      <span className="material-exam-tag">
                        <Icon name="history_edu" size={13} />
                        {relatedExam.name}
                      </span>
                    ) : null}
                    {material.notes ? <p className="material-note">{material.notes}</p> : null}
                    <div className="material-card-foot">
                      <span className={material.text ? 'has-text' : ''}>
                        <Icon name={material.text ? 'text_snippet' : 'attach_file'} size={14} />
                        {material.text ? t('materialsHasText') : t('materialsFileOnly')}
                      </span>
                      <span className="material-open">
                        {t('materialsOpen')}
                        <Icon name="arrow_forward" size={14} />
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      ) : (
        <article className="card">
          <EmptyState
            icon="search_off"
            title={t('materialsNoMatchTitle')}
            description={t('materialsNoMatchDesc')}
            compact
          />
          <div className="center-actions">
            <button
              type="button"
              className="text-link"
              onClick={() => {
                setQuery('');
                setCategory('all');
              }}
            >
              {t('materialsClearFilter')}
            </button>
          </div>
        </article>
      )}

      <div className="materials-info card">
        <div className="materials-info-icon">
          <Icon name="shield_lock" size={22} />
        </div>
        <div>
          <strong>{t('materialsLocalTitle')}</strong>
          <p>
            {t('materialsLocalDesc')}

          </p>
        </div>
      </div>

      <p className="page-footnote">{app.materials.length} {t('materialsCount')} · {t('materialsLastUpdate')} {formatDate(new Date())}</p>
    </div>
  );
}
