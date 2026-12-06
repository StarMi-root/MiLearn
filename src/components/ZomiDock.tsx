import { useState } from 'react';
import { useApp } from '../store/AppStore';
import { Icon, IconButton } from './Icon';
import { Field } from './Field';

export function ZomiDock() {
  const app = useApp();
  const [draft, setDraft] = useState('');
  const studyMode = app.settings.learningMode === 'study';

  const openChat = () => {
    app.openZomi(draft.trim());
    setDraft('');
  };

  return (
    <div className="zomi-dock">
      <div className="zomi-dock-card">
        <div className="zomi-dock-top">
          <span className="zomi-dock-orb">
            <Icon name="auto_awesome" size={18} filled />
          </span>
          <span className="zomi-dock-title">Zomi</span>
          <span className="zomi-dock-tag">{studyMode ? '学习伙伴' : 'AI 学习助手'}</span>
          <button type="button" className="zomi-open-link" onClick={() => app.openZomi()}>
            打开对话
            <Icon name="arrow_outward" size={14} />
          </button>
        </div>
        <div className="zomi-dock-row">
          <Field
            className="zomi-home-field"
            label="Zomi"
            value={draft}
            onChange={setDraft}
            onEnter={openChat}
            placeholder={studyMode ? '问知识点、让 Zomi 出题…' : '问我任何学习问题…'}
            leadingIcon="search"
          />
          <IconButton
            icon="send"
            label="发送给 Zomi"
            filled
            onClick={openChat}
            className="zomi-dock-send"
          />
        </div>
        <p className="zomi-dock-hint">
          {studyMode
            ? '整理知识点、抽问与答疑 · 按 Enter 开始对话'
            : '结合你的考试与资料分析 · 按 Enter 开始对话'}
        </p>
      </div>
    </div>
  );
}
