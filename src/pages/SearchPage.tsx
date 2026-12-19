import { useMemo, useState, type ReactNode } from 'react';
import {
  SUBJECTS,
  examStageMeta,
  inferExamStage,
  materialCategoryMeta,
} from '../constants';
import { analyzeExam, computeTotal, presentSubjects } from '../lib/analysis';
import { formatDate, formatShortDate, percent } from '../lib/format';
import { useApp } from '../store/AppStore';
import { Icon, PrimaryButton, SecondaryButton } from '../components/Icon';
import { Field } from '../components/Field';
import { EmptyState, PageHeader } from '../components/EmptyState';
import { useTranslation } from '../hooks/useTranslation';

type SearchScope = 'all' | 'exam' | 'material' | 'message';

function HighlightText({ text, query }: { text: string; query: string }) {
  const needle = query.trim();
  if (!needle) return <>{text}</>;
  const haystack = text.toLowerCase();
  const lowerNeedle = needle.toLowerCase();
  const parts: ReactNode[] = [];
  let cursor = 0;
  while (cursor < text.length) {
    const hit = haystack.indexOf(lowerNeedle, cursor);
    if (hit < 0) {
      parts.push(text.slice(cursor));
      break;
    }
    if (hit > cursor) parts.push(text.slice(cursor, hit));
    parts.push(
      <mark key={`${hit}-${parts.length}`} className="search-mark">
        {text.slice(hit, hit + needle.length)}
      </mark>,
    );
    cursor = hit + needle.length;
  }
  return <>{parts}</>;
}

function plainSnippet(text: string, query: string, length = 120): string {
  const clean = text
    .replace(/[#>*`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const index = clean.toLowerCase().indexOf(query.toLowerCase());
  if (index < 0) return clean.slice(0, length);
  const start = Math.max(0, index - 35);
  return `${start > 0 ? '…' : ''}${clean.slice(start, start + length)}${clean.length > start + length ? '…' : ''}`;
}

export function SearchPage() {
  const app = useApp();
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<SearchScope>('all');
  const q = query.trim();
  const lower = q.toLowerCase();

  const examResults = useMemo(() => {
    if (!q) return [];
    return app.exams.filter((exam) => {
      const subjectNames = presentSubjects(exam).map((s) => s.meta.name).join(' ');
      return (
        exam.name.toLowerCase().includes(lower) ||
        exam.date.includes(lower) ||
        exam.notes?.toLowerCase().includes(lower) ||
        subjectNames.includes(lower) ||
        SUBJECTS.some((s) => s.name === lower && exam.subjects[s.id]?.score != null)
      );
    });
  }, [app.exams, q, lower]);

  const materialResults = useMemo(() => {
    if (!q) return [];
    return app.materials.filter((material) => {
      return (
        material.name.toLowerCase().includes(lower) ||
        material.notes?.toLowerCase().includes(lower) ||
        material.text?.toLowerCase().includes(lower) ||
        materialCategoryMeta(material.category).label.includes(lower)
      );
    });
  }, [app.materials, q, lower]);

  const messageResults = useMemo(() => {
    if (!q) return [];
    return app.messages.filter((message) => message.content.toLowerCase().includes(lower));
  }, [app.messages, q, lower]);

  const total = examResults.length + materialResults.length + messageResults.length;
  const scopedTotal =
    scope === 'exam'
      ? examResults.length
      : scope === 'material'
        ? materialResults.length
        : scope === 'message'
          ? messageResults.length
          : total;
  const showExams = (scope === 'all' || scope === 'exam') && examResults.length > 0;
  const showMaterials = (scope === 'all' || scope === 'material') && materialResults.length > 0;
  const showMessages = (scope === 'all' || scope === 'message') && messageResults.length > 0;
  const scopeOptions: { id: SearchScope; label: string; count: number }[] = [
    { id: 'all', label: '全部', count: total },
    { id: 'exam', label: '考试', count: examResults.length },
    { id: 'material', label: '资料', count: materialResults.length },
    { id: 'message', label: '对话', count: messageResults.length },
  ];

  const suggestions = useMemo(() => {
    const set = new Set<string>();
    app.exams.slice(-3).forEach((exam) => set.add(exam.name));
    const subjectSet = new Set<string>();
    app.exams.forEach((exam) => {
      presentSubjects(exam).forEach((s) => subjectSet.add(s.meta.name));
    });
    [...subjectSet].slice(0, 3).forEach((s) => set.add(s));
    if (app.materials.length) set.add('答题规范');
    return [...set].slice(0, 6);
  }, [app.exams, app.materials.length]);

  return (
    <div className="page search-page">
      <PageHeader
        eyebrow={t('searchEyebrow')}
        title={t('searchTitle')}
        description={t('searchDesc')}
      />
      <div className="search-hero card">
        <Field
          label={t('searchFieldLabel')}
          value={query}
          onChange={setQuery}
          leadingIcon="search"
          autoFocus
          placeholder={t('searchPlaceholder')}
          className="search-main-field"
        />
        <PrimaryButton
          icon="auto_awesome"
          onClick={() => app.openZomi(q ? `关于「${q}」，请结合我的学习数据给我一些建议。` : '')}
          disabled={!q}
        >
          {t('searchAskZomi')}
        </PrimaryButton>
      </div>

      {!q ? (
        <>
          <div className="search-scope-grid">
            <button type="button" className="search-scope card" onClick={() => app.navigate('analysis')}>
              <span className="search-scope-icon tone-primary">
                <Icon name="monitoring" size={22} />
              </span>
              <span>
                <strong>考试记录</strong>
                <small>{app.exams.length} 场考试</small>
              </span>
              <Icon name="arrow_forward" size={18} />
            </button>
            <button type="button" className="search-scope card" onClick={() => app.navigate('materials')}>
              <span className="search-scope-icon tone-tertiary">
                <Icon name="folder_open" size={22} />
              </span>
              <span>
                <strong>资料库</strong>
                <small>{app.materials.length} 份资料</small>
              </span>
              <Icon name="arrow_forward" size={18} />
            </button>
            <button type="button" className="search-scope card" onClick={() => app.openZomi()}>
              <span className="search-scope-icon tone-secondary">
                <Icon name="forum" size={22} />
              </span>
              <span>
                <strong>Zomi 对话</strong>
                <small>{app.messages.length} 条消息</small>
              </span>
              <Icon name="arrow_forward" size={18} />
            </button>
          </div>
          {suggestions.length ? (
            <div className="search-suggestions">
              <span>试试搜索</span>
              <div className="chip-row">
                {suggestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    className="chip"
                    onClick={() => setQuery(suggestion)}
                  >
                    <Icon name="search" size={15} />
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <article className="card">
              <EmptyState
                icon="manage_search"
                title="还没有可搜索的内容"
                description="添加考试或上传资料后，就能在这里快速找到它们。"
                actionLabel="添加考试"
                onAction={() => app.openExamForm(null)}
                secondaryLabel="上传资料"
                onSecondary={() => app.openUpload('study')}
                compact
              />
            </article>
          )}
        </>
      ) : (
        <div className="search-results">
          <div className="search-result-summary">
            <span>
              找到 <strong>{scopedTotal}</strong> 条与「{q}」相关的结果
            </span>
            <button type="button" className="text-link" onClick={() => setQuery('')}>
              清除
            </button>
          </div>

          <div className="chip-row" role="group" aria-label="筛选搜索结果类型">
            {scopeOptions.map((option) => (
              <button
                key={option.id}
                type="button"
                className={`chip ${scope === option.id ? 'is-selected' : ''}`.trim()}
                aria-pressed={scope === option.id}
                onClick={() => setScope(option.id)}
              >
                {option.label}
                <span className="chip-count">{option.count}</span>
              </button>
            ))}
          </div>

          {showExams ? (
            <section className="search-section">
              <div className="search-section-head">
                <Icon name="history_edu" size={18} />
                <h3>考试</h3>
                <span>{examResults.length}</span>
              </div>
              <div className="search-exam-grid">
                {examResults.map((exam) => {
                  const analysis = analyzeExam(exam, app.exams);
                  return (
                    <button
                      key={exam.id}
                      type="button"
                      className="search-exam-card card"
                      onClick={() => void app.selectExam(exam.id, true)}
                    >
                      <div className="search-exam-top">
                        <span>
                          {examStageMeta(inferExamStage(exam)).label} ·{' '}
                          {formatShortDate(exam.date)}
                        </span>
                        {exam.favorite ? <Icon name="star" size={15} filled /> : null}
                      </div>
                      <strong>
                        <HighlightText text={exam.name} query={q} />
                      </strong>
                      <div className="search-exam-meta">
                        <span>
                          总分 {analysis.totalScore}/{analysis.totalFull}
                        </span>
                        <span>{percent(analysis.totalRate, 0)}</span>
                        {exam.gradeRank != null ? <span>年排 #{exam.gradeRank}</span> : null}
                      </div>
                      <div className="search-exam-subjects">
                        {analysis.subjects.slice(0, 4).map((s) => (
                          <span key={s.id}>
                            {s.name} {s.score}
                          </span>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          ) : null}

          {showMaterials ? (
            <section className="search-section">
              <div className="search-section-head">
                <Icon name="folder_open" size={18} />
                <h3>资料</h3>
                <span>{materialResults.length}</span>
              </div>
              <div className="search-material-list">
                {materialResults.map((material) => {
                  const cat = materialCategoryMeta(material.category);
                  return (
                    <button
                      key={material.id}
                      type="button"
                      className="search-result-row card"
                      onClick={() => app.previewMaterial(material.id)}
                    >
                      <span className="search-result-icon">
                        <Icon name={cat.icon} size={21} />
                      </span>
                      <span className="search-result-text">
                        <strong>
                          <HighlightText text={material.name} query={q} />
                        </strong>
                        <span>
                          {cat.label} · {formatDate(material.createdAt, false)}
                        </span>
                        {material.notes || material.text ? (
                          <small>
                            <HighlightText
                              text={plainSnippet(material.notes || material.text || '', q)}
                              query={q}
                            />
                          </small>
                        ) : null}
                      </span>
                      <Icon name="chevron_right" size={18} />
                    </button>
                  );
                })}
              </div>
            </section>
          ) : null}

          {showMessages ? (
            <section className="search-section">
              <div className="search-section-head">
                <Icon name="forum" size={18} />
                <h3>Zomi 对话</h3>
                <span>{messageResults.length}</span>
              </div>
              <div className="search-material-list">
                {messageResults.slice(0, 12).map((message) => (
                  <div key={message.id} className="search-result-row card is-static">
                    <span className={`search-result-icon ${message.role === 'assistant' ? 'is-zomi' : ''}`.trim()}>
                      <Icon name={message.role === 'assistant' ? 'auto_awesome' : 'person'} size={21} />
                    </span>
                    <span className="search-result-text">
                      <strong>{message.role === 'assistant' ? 'Zomi' : '我'}</strong>
                      <span>{formatDate(message.createdAt, false)}</span>
                      <small>
                        <HighlightText text={plainSnippet(message.content, q)} query={q} />
                      </small>
                    </span>
                    {message.role === 'assistant' ? (
                      <button
                        type="button"
                        className="text-link"
                        onClick={() => app.openZomi()}
                      >
                        打开对话
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {!total ? (
            <article className="card">
              <EmptyState
                icon="search_off"
                title={`没有找到「${q}」`}
                description="检查关键词，或换个说法再试。也可以直接问 Zomi，它会结合你的成绩数据回答。"
                secondaryLabel="让 Zomi 回答"
                onSecondary={() => app.openZomi(`关于「${q}」，请结合我的学习数据给我一些建议。`)}
                compact
              />
            </article>
          ) : null}

          {total > 0 && scopedTotal === 0 ? (
            <article className="card">
              <EmptyState
                icon="filter_alt_off"
                title={`这个分类没有结果`}
                description={`「${q}」在${
                  scopeOptions.find((option) => option.id === scope)?.label ?? '当前'
                }分类中没有匹配项，试试查看全部结果。`}
                actionLabel="查看全部"
                onAction={() => setScope('all')}
                compact
              />
            </article>
          ) : null}

          <div className="search-zomi-cta card">
            <span className="zomi-mini-orb">
              <Icon name="auto_awesome" size={20} filled />
            </span>
            <div>
              <strong>找不到想要的内容？</strong>
              <p>直接描述你的问题，Zomi 会结合考试记录和上传的资料回答。</p>
            </div>
            <SecondaryButton
              icon="chat_bubble"
              onClick={() => app.openZomi(`关于「${q}」，请结合我的学习数据给我一些建议。`)}
            >
              {t('searchAskZomi')}
            </SecondaryButton>
          </div>
        </div>
      )}
    </div>
  );
}
