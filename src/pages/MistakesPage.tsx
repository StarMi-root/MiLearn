import { useMemo, useState } from 'react';
import { SUBJECTS, subjectMeta } from '../constants';
import { useApp } from '../store/AppStore';
import type { StudyMistake, SubjectId } from '../types';
import { formatDate } from '../lib/format';
import { plainMarkdown } from '../lib/study';
import { EmptyState, PageHeader } from '../components/EmptyState';
import { Icon, PrimaryButton, SecondaryButton } from '../components/Icon';
import { RichText } from '../components/RichText';

type StatusFilter = 'pending' | 'resolved' | 'all';

export function MistakesPage() {
  const app = useApp();
  const [subject, setSubject] = useState<SubjectId | 'all'>('all');
  const [status, setStatus] = useState<StatusFilter>('pending');
  const [openId, setOpenId] = useState<string | null>(null);

  const counts = useMemo(() => {
    const map = new Map<SubjectId, number>();
    for (const mistake of app.mistakes) {
      map.set(mistake.subjectId, (map.get(mistake.subjectId) ?? 0) + 1);
    }
    return map;
  }, [app.mistakes]);

  const pendingCount = app.mistakes.filter((mistake) => !mistake.resolved).length;
  const resolvedCount = app.mistakes.length - pendingCount;
  const filtered = useMemo(
    () =>
      app.mistakes.filter((mistake) => {
        if (subject !== 'all' && mistake.subjectId !== subject) return false;
        if (status === 'pending' && mistake.resolved) return false;
        if (status === 'resolved' && !mistake.resolved) return false;
        return true;
      }),
    [app.mistakes, status, subject],
  );

  const toggleResolved = async (mistake: StudyMistake) => {
    const next = {
      ...mistake,
      resolved: !mistake.resolved,
      updatedAt: new Date().toISOString(),
    };
    await app.updateMistake(next);
    app.notify(next.resolved ? '已标记为掌握' : '已放回待复习', 'success');
  };

  return (
    <div className="page mistakes-page">
      <PageHeader
        eyebrow="辅助学习"
        title="错题簿"
        description="抽问时没答出来的问题、拍照解析后保存的题目，都会留在这里。先看题目口述答案，再展开核对。"
        actions={
          <PrimaryButton icon="quiz" onClick={() => app.navigate('review')}>
            去抽问
          </PrimaryButton>
        }
      />

      <section className="mistake-stats">
        <div className="mistake-stat">
          <span className="tone-surface">
            <Icon name="menu_book" size={20} />
          </span>
          <div>
            <strong>{app.mistakes.length}</strong>
            <small>全部错题</small>
          </div>
        </div>
        <div className="mistake-stat">
          <span className="tone-error">
            <Icon name="error_med" size={20} />
          </span>
          <div>
            <strong>{pendingCount}</strong>
            <small>待复习</small>
          </div>
        </div>
        <div className="mistake-stat">
          <span className="tone-primary">
            <Icon name="task_alt" size={20} />
          </span>
          <div>
            <strong>{resolvedCount}</strong>
            <small>已掌握</small>
          </div>
        </div>
        <div className="mistake-stat">
          <span className="tone-tertiary">
            <Icon name="school" size={20} />
          </span>
          <div>
            <strong>{counts.size}</strong>
            <small>涉及学科</small>
          </div>
        </div>
      </section>

      <div className="mistake-toolbar">
        <div className="mistake-subject-filter" role="group" aria-label="按学科筛选错题">
          <button
            type="button"
            className={`knowledge-filter ${subject === 'all' ? 'is-active' : ''}`.trim()}
            onClick={() => setSubject('all')}
          >
            全部
            <span>{app.mistakes.length}</span>
          </button>
          {SUBJECTS.filter((item) => counts.get(item.id)).map((item) => (
            <button
              key={item.id}
              type="button"
              className={`knowledge-filter ${subject === item.id ? 'is-active' : ''}`.trim()}
              onClick={() => setSubject(item.id)}
            >
              <Icon name={item.icon} size={16} />
              {item.name}
              <span>{counts.get(item.id) ?? 0}</span>
            </button>
          ))}
        </div>
        <div className="mistake-status-filter" role="group" aria-label="按掌握状态筛选">
          {(
            [
              ['pending', '待复习'],
              ['resolved', '已掌握'],
              ['all', '全部'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={status === value ? 'is-active' : ''}
              onClick={() => setStatus(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length ? (
        <div className="mistake-list">
          {filtered.map((mistake) => {
            const expanded = openId === mistake.id;
            return (
              <article
                key={mistake.id}
                className={`mistake-card ${mistake.resolved ? 'is-resolved' : ''} ${
                  expanded ? 'is-open' : ''
                }`.trim()}
              >
                <div className="mistake-card-top">
                  <div className="mistake-tags">
                    <span className="review-subject-badge">
                      <Icon name={subjectMeta(mistake.subjectId).icon} size={15} />
                      {subjectMeta(mistake.subjectId).name}
                    </span>
                    <span className="mistake-source">
                      <Icon name={mistake.source === 'photo' ? 'photo_camera' : 'quiz'} size={14} />
                      {mistake.source === 'photo' ? '拍照解析' : '抽问'}
                    </span>
                    {mistake.resolved ? (
                      <span className="mistake-resolved-badge">
                        <Icon name="check_circle" size={14} filled />
                        已掌握
                      </span>
                    ) : null}
                  </div>
                  <span className="mistake-date">{formatDate(mistake.createdAt, false)}</span>
                </div>

                <h3 className="mistake-question">{mistake.question}</h3>
                {mistake.knowledgeTitle ? (
                  <span className="mistake-knowledge-title">
                    <Icon name="menu_book" size={14} />
                    {mistake.knowledgeTitle}
                  </span>
                ) : null}

                {expanded ? (
                  <div className="mistake-detail">
                    {mistake.userAnswer ? (
                      <div className="mistake-user-answer">
                        <span>你上次的回答</span>
                        <p>{mistake.userAnswer}</p>
                      </div>
                    ) : (
                      <div className="mistake-user-answer is-empty">
                        <span>你上次的回答</span>
                        <p>没有写下答案，直接查看了参考答案。</p>
                      </div>
                    )}
                    <div className="mistake-answer">
                      <span>
                        <Icon name="menu_book" size={16} />
                        参考答案
                      </span>
                      <RichText content={mistake.answer} />
                    </div>
                    {mistake.explanation ? (
                      <p className="mistake-explanation">
                        <Icon name="lightbulb" size={15} />
                        {plainMarkdown(mistake.explanation, 260)}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                <div className="mistake-card-actions">
                  <button
                    type="button"
                    className="text-link"
                    onClick={() => setOpenId(expanded ? null : mistake.id)}
                  >
                    <Icon name={expanded ? 'visibility_off' : 'visibility'} size={16} />
                    {expanded ? '收起答案' : '查看答案'}
                  </button>
                  <div>
                    <SecondaryButton
                      icon={mistake.resolved ? 'undo' : 'check'}
                      onClick={() => void toggleResolved(mistake)}
                    >
                      {mistake.resolved ? '放回待复习' : '标记已掌握'}
                    </SecondaryButton>
                    <button
                      type="button"
                      className="icon-ghost danger-text"
                      aria-label="删除这条错题"
                      title="删除"
                      onClick={() =>
                        app.requestConfirm({
                          title: '删除这条错题？',
                          message: '删除后无法恢复，知识点本身不会受影响。',
                          confirmLabel: '删除',
                          danger: true,
                          onConfirm: () => app.deleteMistake(mistake.id),
                        })
                      }
                    >
                      <Icon name="delete" size={19} />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="card">
          <EmptyState
            icon={status === 'resolved' ? 'task_alt' : 'error_med'}
            title={
              app.mistakes.length
                ? status === 'resolved'
                  ? '还没有标记为已掌握的错题'
                  : '当前筛选下没有错题'
                : '错题簿还是空的'
            }
            description={
              app.mistakes.length
                ? '换一个学科或状态筛选看看。'
                : '去抽问一组知识点；没答出来的问题会自动保存到这里。拍照解析的题目也可以保存进来。'
            }
            actionLabel={app.mistakes.length ? undefined : '开始抽问'}
            onAction={app.mistakes.length ? undefined : () => app.navigate('review')}
            secondaryLabel={app.mistakes.length ? undefined : '去知识库'}
            onSecondary={app.mistakes.length ? undefined : () => app.navigate('knowledge')}
          />
        </div>
      )}

      <div className="mistake-tip">
        <Icon name="lightbulb" size={18} />
        <div>
          <strong>错题不是收藏夹</strong>
          <p>每隔一天回来看一次：先只看题目，口述答案，再展开核对。连续两次答对，再标记为已掌握。</p>
        </div>
      </div>
    </div>
  );
}
