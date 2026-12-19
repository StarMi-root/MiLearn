import { navItemsFor } from '../constants';
import { useApp } from '../store/AppStore';
import { useTranslation } from '../hooks/useTranslation';
import { Icon } from './Icon';

export function NavRail() {
  const app = useApp();
  const { t } = useTranslation();
  const active = app.route.name === 'exam' ? null : app.route.name;
  const items = navItemsFor(app.settings.learningMode);

  return (
    <aside
      className={`nav-rail ${app.navExpanded ? 'is-expanded' : ''}`.trim()}
      aria-label={t('mainNavLabel')}
    >
      <div className="nav-rail-brand">
        <div className="nav-rail-logo">
          <Icon name="auto_stories" size={24} filled />
        </div>
        <div className="nav-rail-wordmark">
          <strong>MiLearn</strong>
          <span>{t('workspaceLabel')}</span>
        </div>
      </div>
      <nav className="nav-rail-items">
        {items.map((item) => {
          const isActive = active === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`rail-item ${isActive ? 'is-active' : ''}`.trim()}
              onClick={() => app.navigate(item.id)}
              aria-current={isActive ? 'page' : undefined}
              title={
                item.id === 'home'
                  ? t(app.settings.learningMode === 'study' ? 'navStudy' : 'navHome')
                  : item.id === 'analysis' ? t('navAnalysis')
                  : item.id === 'materials' ? t('navMaterials')
                  : item.id === 'favorites' ? t('navFavorites')
                  : item.id === 'search' ? t('navSearch')
                  : item.id === 'knowledge' ? t('navKnowledge')
                  : item.id === 'review' ? t('navReview')
                  : item.id === 'mistakes' ? t('navMistakes')
                  : t('navSettings')
              }
            >
              <span className="rail-item-icon">
                <Icon name={isActive ? item.activeIcon : item.icon} filled={isActive} />
              </span>
              <span className="rail-item-label">
                {item.id === 'home'
                  ? t(app.settings.learningMode === 'study' ? 'navStudy' : 'navHome')
                  : item.id === 'analysis' ? t('navAnalysis')
                  : item.id === 'materials' ? t('navMaterials')
                  : item.id === 'favorites' ? t('navFavorites')
                  : item.id === 'search' ? t('navSearch')
                  : item.id === 'knowledge' ? t('navKnowledge')
                  : item.id === 'review' ? t('navReview')
                  : item.id === 'mistakes' ? t('navMistakes')
                  : t('navSettings')}
              </span>
            </button>
          );
        })}
      </nav>
      <div className="nav-rail-footer">
        <button type="button" className="rail-zomi" onClick={() => app.openZomi()} title={t('askZomi')}>
          <span className="rail-zomi-orb">
            <Icon name="auto_awesome" size={20} filled />
          </span>
          <span className="rail-item-label">Zomi</span>
        </button>
      </div>
    </aside>
  );
}
