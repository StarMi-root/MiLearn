import { useEffect, useState } from 'react';
import { useApp } from '../store/AppStore';
import { Icon, IconButton } from './Icon';
import { Field } from './Field';

export function ZomiDock() {
  const app = useApp();
  const [expanded, setExpanded] = useState(false);
  const [draft, setDraft] = useState('');
  const studyMode = app.settings.learningMode === 'study';

  useEffect(() => {
    document.body.classList.toggle('zomi-dock-expanded', expanded);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setExpanded(false);
    };
    if (expanded) window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.classList.remove('zomi-dock-expanded');
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [expanded]);

  const openChat = () => {
    app.openZomi(draft.trim());
    setDraft('');
    setExpanded(false);
  };

  const openFullChat = () => {
    app.openZomi();
    setExpanded(false);
  };

  return (
    <div className={`zomi-dock ${expanded ? 'is-expanded' : ''}`.trim()}>
      {expanded ? (
        <div className="zomi-dock-card">
          <div className="zomi-dock-top">
            <span className="zomi-dock-orb">
              <Icon name="auto_awesome" size={18} filled />
            </span>
            <span className="zomi-dock-title">Zomi</span>
            <span className="zomi-dock-tag">{studyMode ? '学习伙伴' : 'AI 学习助手'}</span>
            <button
              type="button"
              className="zomi-dock-close"
              aria-label="收起 Zomi 输入框"
              onClick={() => setExpanded(false)}
            >
              <Icon name="close" size={17} />
            </button>
          </div>
          <div className="zomi-dock-row">
            <Field
              className="zomi-home-field"
              label="问 Zomi"
              value={draft}
              onChange={setDraft}
              onEnter={openChat}
              placeholder={studyMode ? '问知识点、让 Zomi 出题…' : '问我任何学习问题…'}
              leadingIcon="search"
              autoFocus
            />
            <IconButton
              icon="send"
              label="发送给 Zomi"
              filled
              onClick={openChat}
              className="zomi-dock-send"
            />
          </div>
          <div className="zomi-dock-footer">
            <button type="button" className="zomi-dock-full-link" onClick={openFullChat}>
              打开完整对话
              <Icon name="arrow_outward" size={14} />
            </button>
            <span className="zomi-dock-hint">Enter 发送</span>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="zomi-dock-ball"
          aria-label="打开 Zomi 输入框"
          aria-expanded={false}
          title="问问 Zomi"
          onClick={() => setExpanded(true)}
        >
          <Icon name="auto_awesome" size={25} filled />
          <span className="zomi-dock-ball-dot" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
