import { useMemo, useState } from 'react';
import { SUBJECTS, subjectMeta } from '../constants';
import { useApp } from '../store/AppStore';
import { formatDate } from '../lib/format';
import { plainMarkdown, subjectCounts } from '../lib/study';
import { BrandFooter } from '../components/AppBar';
import { Icon, PrimaryButton, SecondaryButton } from '../components/Icon';
import { ThemeHomeBand } from '../components/VisualThemeArt';

export function StudyHomePage() {
  const app = useApp();
  const [flashIndex, setFlashIndex] = useState(0);
  const counts = useMemo(() => subjectCounts(app.knowledge), [app.knowledge]);
  const pending = app.mistakes.filter((mistake) => !mistake.resolved);
  const covered = SUBJECTS.filter((subject) => (counts[subject.id] ?? 0) > 0);
  const maxCount = Math.max(1, ...SUBJECTS.map((subject) => counts[subject.id] ?? 0));
  const recentKnowledge = app.knowledge.slice(0, 4);
  const recentMistakes = pending.slice(0, 3);
  const flashcardIndex = app.knowledge.length
    ? ((flashIndex % app.knowledge.length) + app.knowledge.length) % app.knowledge.length
    : 0;
  const flashcard = app.knowledge.length ? app.knowledge[flashcardIndex] : null;

  const moveFlashcard = (direction: number) => {
    if (!app.knowledge.length) return;
    setFlashIndex((previous) => {
      const next = previous + direction;
      return ((next % app.knowledge.length) + app.knowledge.length) % app.knowledge.length;
    });
  };

  const actions = [
    {
      icon: 'note_add',
      tone: 'primary',
      title: '录入知识点',
      copy: '手动输入或粘贴要背的内容，保存为 Markdown。',
      onClick: () => app.openKnowledgeEditor(null),
    },
    {
      icon: 'document_scanner',
      tone: 'tertiary',
      title: '拍照整理',
      copy: '拍下课本、板书或笔记，让 Zomi 提炼必背要点。',
      onClick: () => app.openStudyCapture('knowledge'),
    },
    {
      icon: 'quiz',
      tone: 'secondary',
      title: '抽问复习',
      copy: '根据知识点生成问题，用回忆检验是否真的记住。',
      onClick: () => app.navigate('review'),
    },
    {
      icon: 'photo_camera',
      tone: 'surface',
      title: '拍照解题',
      copy: '识别题目照片，给出分步解析并保存到错题簿。',
      onClick: () => app.openStudyCapture('question'),
    },
  ];

  return (
    <div className="page home-page study-home-page">
      <section className="home-hero study-hero">
        <div className="hero-decoration hero-decoration-a" aria-hidden="true" />
        <div className="hero-decoration hero-decoration-b" aria-hidden="true" />
        <div className="hero-copy">
          <span className="hero-eyebrow">
            <Icon name={app.settings.visualTheme === 'default' ? 'school' : 'bolt'} size={15} filled={app.settings.visualTheme !== 'default'} />
            辅助学习 · STUDY MODE
          </span>
          <h2>知识闪卡</h2>
          <p>
            {flashcard
              ? '一张一张过，先把零散的小知识点看熟，再让 Zomi 抽问检验。'
              : '从一页笔记开始：手动录入，或拍照交给 Zomi 整理。整理好第一条，就会出现在闪卡里。'}
          </p>
          {flashcard ? (
            <div className="study-flashcard-wrap">
              <article className="study-flashcard" key={flashcard.id}>
                <div className="study-flashcard-top">
                  <span className="study-flashcard-subject">
                    <Icon name={subjectMeta(flashcard.subjectId).icon} size={14} />
                    {subjectMeta(flashcard.subjectId).name}
                  </span>
                  <span className="study-flashcard-progress">
                    {flashcardIndex + 1} / {app.knowledge.length}
                  </span>
                </div>
                <strong>{flashcard.title}</strong>
                <p>{plainMarkdown(flashcard.content, 180)}</p>
                <div className="study-flashcard-actions">
                  <button
                    type="button"
                    className="study-flashcard-nav"
                    aria-label="上一张知识点闪卡"
                    onClick={() => moveFlashcard(-1)}
                  >
                    <Icon name="chevron_left" size={18} />
                  </button>
                  <button
                    type="button"
                    className="text-link"
                    onClick={() => app.openKnowledgeEditor(flashcard)}
                  >
                    打开这条
                  </button>
                  <button
                    type="button"
                    className="study-flashcard-nav"
                    aria-label="下一张知识点闪卡"
                    onClick={() => moveFlashcard(1)}
                  >
                    <Icon name="chevron_right" size={18} />
                  </button>
                </div>
              </article>
              <p className="study-flashcard-hint">点击左右切换闪卡，每次只过一条小知识点。</p>
            </div>
          ) : (
            <div className="study-flashcard-empty">
              <span className="study-flashcard-empty-icon">
                <Icon name="auto_awesome" size={20} filled />
              </span>
              <span>
                <strong>闪卡还是空的</strong>
                先录入或拍照整理一条知识点，就能一张张复习。
              </span>
            </div>
          )}
          <div className="hero-actions">
            <PrimaryButton icon="note_add" onClick={() => app.openKnowledgeEditor(null)}>
              录入知识点
            </PrimaryButton>
            <SecondaryButton icon="document_scanner" onClick={() => app.openStudyCapture('knowledge')}>
              拍照整理
            </SecondaryButton>
          </div>
        </div>
        <div className="hero-visual study-hero-visual">
          <div
            className="study-count-orb"
            style={{
              ['--study-progress' as string]: `${Math.min(360, Math.round((app.knowledge.length / 24) * 360))}deg`,
            }}
          >
            <div className="study-count-orb-inner">
              <span>知识点</span>
              <strong>{app.knowledge.length}</strong>
              <small>{covered.length ? `覆盖 ${covered.length} 个学科` : '从第一条开始'}</small>
            </div>
          </div>
          <div className="hero-chip-row">
            <span className="hero-chip">
              <Icon name="quiz" size={14} />
              {pending.length} 条待复习
            </span>
            <span className="hero-chip">
              <Icon name="menu_book" size={14} />
              {app.mistakes.length} 条错题
            </span>
          </div>
        </div>
      </section>

      {app.settings.visualTheme !== 'default' ? (
        <ThemeHomeBand
          theme={app.settings.visualTheme}
          onOpenThemes={() => app.navigate('themes')}
        />
      ) : null}

      <section className="study-metrics" aria-label="学习概览">
        <div className="study-metric">
          <span className="study-metric-icon tone-primary">
            <Icon name="menu_book" size={20} />
          </span>
          <div>
            <strong>{app.knowledge.length}</strong>
            <span>条知识点</span>
          </div>
        </div>
        <div className="study-metric">
          <span className="study-metric-icon tone-error">
            <Icon name="error_med" size={20} />
          </span>
          <div>
            <strong>{pending.length}</strong>
            <span>条待复习错题</span>
          </div>
        </div>
        <div className="study-metric">
          <span className="study-metric-icon tone-tertiary">
            <Icon name="school" size={20} />
          </span>
          <div>
            <strong>{covered.length}</strong>
            <span>个学科已建立知识库</span>
          </div>
        </div>
      </section>

      <section className="study-action-grid" aria-label="辅助学习快捷入口">
        {actions.map((action) => (
          <button
            key={action.title}
            type="button"
            className="study-action-card"
            onClick={action.onClick}
          >
            <span className={`study-action-icon tone-${action.tone}`}>
              <Icon name={action.icon} size={21} />
            </span>
            <strong>{action.title}</strong>
            <span>{action.copy}</span>
            <Icon name="arrow_forward" size={17} className="study-action-arrow" />
          </button>
        ))}
      </section>

      <section className="card study-subject-panel">
        <div className="section-head">
          <div>
            <h2 className="section-title">知识库分布</h2>
            <p className="section-subtitle">按学科看看哪一科最需要补内容。</p>
          </div>
          <button type="button" className="text-link" onClick={() => app.navigate('knowledge')}>
            打开知识库
            <Icon name="arrow_forward" size={15} />
          </button>
        </div>
        <div className="study-subject-grid">
          {SUBJECTS.map((subject) => {
            const count = counts[subject.id] ?? 0;
            return (
              <button
                key={subject.id}
                type="button"
                className={`study-subject-chip ${count ? 'has-content' : ''}`.trim()}
                onClick={() => app.navigate('knowledge', subject.id)}
              >
                <span className="study-subject-name">
                  <Icon name={subject.icon} size={17} />
                  {subject.name}
                </span>
                <span className="study-subject-count">{count}</span>
                <span className="study-subject-bar" aria-hidden="true">
                  <i style={{ width: `${Math.round((count / maxCount) * 100)}%` }} />
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <div className="study-home-grid">
        <section className="card study-recent-panel">
          <div className="section-head">
            <div>
              <h2 className="section-title">最近整理</h2>
              <p className="section-subtitle">继续完善最近录入的知识点。</p>
            </div>
            {app.knowledge.length ? (
              <button type="button" className="text-link" onClick={() => app.navigate('knowledge')}>
                全部
              </button>
            ) : null}
          </div>
          {recentKnowledge.length ? (
            <div className="study-recent-list">
              {recentKnowledge.map((point) => (
                <button
                  key={point.id}
                  type="button"
                  className="study-recent-item"
                  onClick={() => app.openKnowledgeEditor(point)}
                >
                  <span className="study-recent-icon">
                    <Icon name={point.source === 'photo' ? 'document_scanner' : point.source === 'import' ? 'upload_file' : point.source === 'library' ? 'public' : 'edit_note'} size={19} />
                  </span>
                  <span className="study-recent-copy">
                    <strong>{point.title}</strong>
                    <span>
                      {subjectMeta(point.subjectId).name} · {formatDate(point.updatedAt, false)} · {plainMarkdown(point.content, 54)}
                    </span>
                  </span>
                  <Icon name="chevron_right" size={18} />
                </button>
              ))}
            </div>
          ) : (
            <div className="study-inline-empty">
              <Icon name="note_add" size={30} />
              <p>还没有知识点。先录入一条今天要背的内容。</p>
              <PrimaryButton icon="add" onClick={() => app.openKnowledgeEditor(null)}>
                新建第一条
              </PrimaryButton>
            </div>
          )}
        </section>

        <section className="card study-mistake-preview">
          <div className="section-head">
            <div>
              <h2 className="section-title">今日待复习</h2>
              <p className="section-subtitle">没答出来的内容，优先回炉。</p>
            </div>
            <button type="button" className="text-link" onClick={() => app.navigate('mistakes')}>
              错题簿
            </button>
          </div>
          {recentMistakes.length ? (
            <div className="study-mistake-list">
              {recentMistakes.map((mistake) => (
                <button
                  key={mistake.id}
                  type="button"
                  className="study-mistake-item"
                  onClick={() => app.navigate('mistakes')}
                >
                  <span className="study-mistake-dot" />
                  <span>
                    <strong>{subjectMeta(mistake.subjectId).name}</strong>
                    <p>{plainMarkdown(mistake.question, 72)}</p>
                  </span>
                </button>
              ))}
              <button
                type="button"
                className="study-review-cta"
                onClick={() => app.navigate('review')}
              >
                <Icon name="quiz" size={18} />
                开始一组抽问
                <Icon name="arrow_forward" size={16} />
              </button>
            </div>
          ) : (
            <div className="study-inline-empty">
              <Icon name="task_alt" size={30} />
              <p>{app.knowledge.length ? '错题簿是空的。去抽问一组，看看哪里还没记牢。' : '整理知识点后，就可以开始抽问了。'}</p>
              <SecondaryButton
                icon="quiz"
                onClick={() => app.navigate(app.knowledge.length ? 'review' : 'knowledge')}
              >
                {app.knowledge.length ? '开始抽问' : '去知识库'}
              </SecondaryButton>
            </div>
          )}
        </section>
      </div>

      <BrandFooter />
    </div>
  );
}
