import { useEffect, useState } from 'react';
import { useApp } from '../store/AppStore';
import { Icon, IconButton } from './Icon';
import { MenuAnchor, type MenuAction } from './Menu';
import { todayISO } from '../lib/format';
import { useMediaQuery } from '../hooks/useTheme';

export function AppBar() {
  const app = useApp();
  const desktop = useMediaQuery('(min-width: 901px)');
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const actions: MenuAction[] = [
    {
      label: '添加考试',
      icon: 'edit_square',
      onClick: () => app.openExamForm(null),
    },
    ...(app.selectedExam
      ? [
          {
            label: `编辑「${app.selectedExam.name}」`,
            icon: 'edit',
            onClick: () => app.openExamForm(app.selectedExam),
          },
        ]
      : []),
    {
      label: '上传学习资料',
      icon: 'upload_file',
      onClick: () => app.openUpload('study'),
    },
    {
      label: '问问 Zomi',
      icon: 'auto_awesome',
      onClick: () => app.openZomi(),
    },
    {
      label: '导出数据备份',
      icon: 'download',
      onClick: () => app.exportData(),
      divider: true,
    },
    {
      label: '设置',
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
                ? '收起导航'
                : '展开导航'
              : app.drawerOpen
                ? '关闭导航'
                : '打开导航'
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
        {app.selectedExam ? (
          <div className="app-bar-context" title={app.selectedExam.name}>
            <span className="context-dot" />
            <span>{app.selectedExam.name}</span>
          </div>
        ) : null}
      </div>
      <div className="app-bar-right">
        <button
          type="button"
          className="ai-status-chip"
          onClick={() => app.openZomi()}
          title="打开 Zomi 学习助手"
        >
          <Icon name="auto_awesome" size={16} />
          <span>Zomi</span>
          <span className={`status-led ${app.settings.aiEnabled && app.settings.aiApiKey ? 'is-online' : ''}`} />
        </button>
        <div className="menu-anchor" data-menu-trigger>
          <IconButton
            icon="more_vert"
            label="更多操作"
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
  return (
    <div className="brand-footer">
      <span>MiLearn</span>
      <span className="dot">·</span>
      <span>把每一次考试，变成下一步的方向</span>
      <span className="dot">·</span>
      <span>{todayISO()}</span>
    </div>
  );
}
