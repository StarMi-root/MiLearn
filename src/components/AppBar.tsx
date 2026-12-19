import { useEffect, useState } from 'react';
import { useApp } from '../store/AppStore';
import { Icon, IconButton } from './Icon';
import { MenuAnchor, type MenuAction } from './Menu';
import { ModePill } from './ModePill';
import { isOnlineAiReady } from '../lib/ai';
import { todayISO } from '../lib/format';
import { useTranslation } from '../hooks/useTranslation';
import { useMediaQuery } from '../hooks/useTheme';

export function AppBar() {
  const app = useApp();
  const { t, lang, changeLanguage } = useTranslation();
  const desktop = useMediaQuery('(min-width: 901px)');
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const studyMode = app.settings.learningMode === 'study';
  const actions: MenuAction[] = studyMode
    ? [
        {
          label: t('newKnowledge'),
          icon: 'note_add',
          onClick: () => app.openKnowledgeEditor(null),
        },
        {
          label: t('photoKnowledge'),
          icon: 'document_scanner',
          onClick: () => app.openStudyCapture('knowledge'),
        },
        {
          label: t('photoQuestion'),
          icon: 'photo_camera',
          onClick: () => app.openStudyCapture('question'),
        },
        {
          label: t('uploadStudy'),
          icon: 'upload_file',
          onClick: () => app.openUpload('study'),
        },
        {
          label: t('askZomi'),
          icon: 'auto_awesome',
          onClick: () => app.openZomi(),
        },
        {
          label: t('exportBackup'),
          icon: 'download',
          onClick: () => app.exportData(),
          divider: true,
        },

        {
          label: t('settings'),
          icon: 'settings',
          onClick: () => app.navigate('settings'),
        },
      ]
    : [
        {
          label: t('addExam'),
          icon: 'edit_square',
          onClick: () => app.openExamForm(null),
        },
        ...(app.selectedExam
          ? [
              {
                label: `${t('edit')}「${app.selectedExam.name}」`,
                icon: 'edit',
                onClick: () => app.openExamForm(app.selectedExam),
              },
            ]
          : []),
        {
          label: t('uploadStudy'),
          icon: 'upload_file',
          onClick: () => app.openUpload('study'),
        },
        {
          label: t('askZomi'),
          icon: 'auto_awesome',
          onClick: () => app.openZomi(),
        },
        {
          label: t('exportBackup'),
          icon: 'download',
          onClick: () => app.exportData(),
          divider: true,
        },

        {
          label: t('settings'),
          icon: 'settings',
          onClick: () => app.navigate('settings'),
        },
      ];

  return (
    <header className={`app-bar ${scrolled ? 'is-scrolled' : ''}`.trim()}>
      <div className="app-bar-left">
        <IconButton
          icon={!desktop && app.drawerOpen ? 'close' : 'menu'}
          label={
            desktop
              ? app.navExpanded
                ? t('collapseNav')
                : t('expandNav')
              : app.drawerOpen
                ? t('closeNav')
                : t('openNav')
          }
          onClick={() => {
            if (desktop) app.toggleNav();
            else app.setDrawerOpen(!app.drawerOpen);
          }}
          className="menu-button"
        />
        <div className="brand-lockup">
          <div className="brand-mark" aria-hidden="true">
            <Icon name="auto_stories" size={20} filled />
          </div>
          <h1>MiLearn</h1>
        </div>
        <ModePill />
        {!studyMode && app.selectedExam ? (
          <div className="app-bar-context" title={app.selectedExam.name}>
            <span className="context-dot" />
            <span>{app.selectedExam.name}</span>
          </div>
        ) : null}
      </div>
      <div className="app-bar-right">
        <IconButton
          icon={lang === 'zh' ? 'translate' : 'language'}
          label={t('language')}
          onClick={() => changeLanguage(lang === 'zh' ? 'en' : 'zh')}
          className="menu-button language-toggle"
        />
        <button
          type="button"
          className="ai-status-chip"
          onClick={() => app.openZomi()}
          title={t('openZomi')}
        >
          <Icon name="auto_awesome" size={16} />
          <span>Zomi</span>
          <span
            className={`status-led ${
              isOnlineAiReady(app.settings, Boolean(app.account.user)) ? 'is-online' : ''
            }`}
          />
        </button>
        <div className="menu-anchor" data-menu-trigger>
          <IconButton
            icon="more_vert"
            label={t('moreOperations')}
            onClick={() => setMenuOpen((v) => !v)}
            className="menu-button"
          />
          <MenuAnchor
            open={menuOpen}
            onClose={() => setMenuOpen(false)}
            actions={actions}
          />
        </div>
      </div>
    </header>
  );
}

export function BrandFooter() {
  const app = useApp();
  const { t } = useTranslation();
  const study = app.settings.learningMode === 'study';
  return (
    <div className="brand-footer">
      <span>MiLearn</span>
      <span className="dot">·</span>
      <span>{study ? t('brandFooterStudy') : t('brandFooterExam')}</span>
      <span className="dot">·</span>
      <span>{todayISO()}</span>
    </div>
  );
}
