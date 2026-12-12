import { useMemo, useState } from 'react';
import { SUBJECTS, subjectMeta } from '../constants';
import { useApp } from '../store/AppStore';
import type { QuizQuestion, SubjectId } from '../types';
import { isOnlineAiReady, requestQuizQuestions } from '../lib/ai';
import { buildLocalQuiz } from '../lib/study';
import { uid } from '../lib/format';
import { EmptyState, PageHeader } from '../components/EmptyState';
import { Field } from '../components/Field';
import { Icon, PrimaryButton, SecondaryButton } from '../components/Icon';
import { RichText } from '../components/RichText';

type Phase = 'setup' | 'quiz' | 'done';

export function ReviewPage() {
  const app = useApp();
  const [subject, setSubject] = useState<SubjectId | 'all'>('all');
  const [count, setCount] = useState(5);
  const [phase, setPhase] = useState<Phase>('setup');
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [stats, setStats] = useState({ correct: 0, wrong: 0 });
  const [generating, setGenerating] = useState(false);
  const [engine, setEngine] = useState<'ai' | 'local'>('local');
  const [notice, setNotice] = useState('');
  const online = isOnlineAiReady(app.settings, Boolean(app.account.user));

  const counts = useMemo(() => {
    const map = new Map<SubjectId, number>();
    for (const point of app.knowledge) {
      map.set(point.subjectId, (map.get(point.subjectId) ?? 0) + 1);
    }
    return map;
  }, [app.knowledge]);

  const points = useMemo(
    () =>
      app.knowledge.filter((point) => subject === 'all' || point.subjectId === subject),
    [app.knowledge, subject],
  );

  const current = questions[index] ?? null;
  const selectedSubjectName = subject === 'all' ? '全部学科' : subjectMeta(subject).name;

  const start = async () => {
    if (!points.length || generating) return;
    setGenerating(true);
    setNotice('');
    let nextQuestions: QuizQuestion[] = [];
    let nextEngine: 'ai' | 'local' = 'local';
    if (online) {
      try {
        nextQuestions = await requestQuizQuestions(app.settings, points, count);
        nextEngine = 'ai';
      } catch (error) {
        nextQuestions = buildLocalQuiz(points, count);
        setNotice(
          `在线 AI 出题失败，已改用本地出题：${
            error instanceof Error ? error.message : '请稍后重试'
          }`,
        );
        nextEngine = 'local';
      }
    } else {
      await new Promise((resolve) => window.setTimeout(resolve, 300));
      nextQuestions = buildLocalQuiz(points, count);
    }
    if (!nextQuestions.length) {
      setNotice('这些知识点还没有足够内容可出题，先补充 Markdown 正文。');
      setGenerating(false);
      return;
    }
    setQuestions(nextQuestions);
    setEngine(nextEngine);
    setIndex(0);
    setAnswer('');
    setRevealed(false);
    setStats({ correct: 0, wrong: 0 });
    setPhase('quiz');
    setGenerating(false);
  };

  const saveWrong = async (question: QuizQuestion, userAnswer: string) => {
    const now = new Date().toISOString();
    await app.addMistake({
      id: uid('mistake'),
      subjectId: question.subjectId,
      knowledgePointId: question.knowledgePointId,
      knowledgeTitle: question.knowledgeTitle,
      question: question.prompt,
      answer: question.answer,
      userAnswer: userAnswer.trim() || undefined,
      explanation: question.explanation,
      source: 'quiz',
      resolved: false,
      createdAt: now,
      updatedAt: now,
    });
  };

  const finishQuestion = async (correct: boolean) => {
    if (!current) return;
    const nextStats = {
      correct: stats.correct + (correct ? 1 : 0),
      wrong: stats.wrong + (correct ? 0 : 1),
    };
    if (!correct) {
      await saveWrong(current, answer);
    }
    setStats(nextStats);
    if (index + 1 >= questions.length) {
      setPhase('done');
      return;
    }
    setIndex((value) => value + 1);
    setAnswer('');
    setRevealed(false);
  };

  const restart = () => {
    setPhase('setup');
    setQuestions([]);
    setIndex(0);
    setAnswer('');
    setRevealed(false);
    setStats({ correct: 0, wrong: 0 });
    setNotice('');
  };

  if (!app.knowledge.length) {
    return (
      <div className="page review-page">
        <PageHeader
          eyebrow="辅助学习"
          title="抽问复习"
          description="让 AI 根据知识点出题，先回忆再核对。没答出来的内容会自动进入错题簿。"
        />
        <div className="card">
          <EmptyState
            icon="menu_book"
            title="还没有可以抽问的知识点"
            description="先去知识库录入今天要背的内容。哪怕只有一条，也可以开始第一组抽问。"
            actionLabel="去录入知识点"
            onAction={() => app.openKnowledgeEditor(null)}
            secondaryLabel="拍照整理"
            onSecondary={() => app.openStudyCapture('knowledge')}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="page review-page">
      <PageHeader
        eyebrow="辅助学习"
        title="抽问复习"
        description="先不看答案，用回忆回答一遍；再对照参考答案，决定它是否需要进入错题簿。"
        actions={
          phase !== 'setup' ? (
            <SecondaryButton icon="restart_alt" onClick={restart}>
              重新设置
            </SecondaryButton>
          ) : undefined
        }
      />

      {phase === 'setup' ? (
        <section className="card review-setup">
          <div className="review-setup-head">
            <span className="review-setup-icon tone-primary">
              <Icon name="quiz" size={26} />
            </span>
            <div>
              <h2>生成一组抽问</h2>
              <p>
                {online
                  ? '在线 AI 会根据知识点出更具体的问题；如果接口不可用，会自动退回本地出题。'
                  : '当前使用本地出题：从标题、小标题和要点生成问答题。启用在线 AI 后可以出得更灵活；使用默认 AI 时还需要登录账号。'}
              </p>
            </div>
          </div>

          <div className="review-config-block">
            <div className="review-config-head">
              <strong>选择学科</strong>
              <span>{selectedSubjectName} · {points.length} 条知识点</span>
            </div>
            <div className="review-subject-grid">
              <button
                type="button"
                className={`review-subject-option ${subject === 'all' ? 'is-selected' : ''}`.trim()}
                onClick={() => setSubject('all')}
              >
                <Icon name="select_all" size={18} />
                <span>全部</span>
                <strong>{app.knowledge.length}</strong>
              </button>
              {SUBJECTS.filter((item) => counts.get(item.id)).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`review-subject-option ${subject === item.id ? 'is-selected' : ''}`.trim()}
                  onClick={() => setSubject(item.id)}
                >
                  <Icon name={item.icon} size={18} />
                  <span>{item.name}</span>
                  <strong>{counts.get(item.id) ?? 0}</strong>
                </button>
              ))}
            </div>
          </div>

          <div className="review-config-block">
            <div className="review-config-head">
              <strong>这一组多少题？</strong>
              <span>建议 5 道，控制在 10 分钟内</span>
            </div>
            <div className="review-count-row">
              {[3, 5, 10].map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`review-count-option ${count === value ? 'is-selected' : ''}`.trim()}
                  onClick={() => setCount(value)}
                >
                  {value} 道
                </button>
              ))}
            </div>
          </div>

          {notice ? (
            <div className="review-notice" role="status">
              <Icon name="info" size={17} />
              {notice}
            </div>
          ) : null}

          <div className="review-start-row">
            <div className="review-engine-note">
              <Icon name={online ? 'auto_awesome' : 'memory'} size={17} />
              {online ? '在线 AI 出题' : '本地出题'}
              <span>·</span>
              答案默认为参考要点，由你自己判断是否记住
            </div>
            <PrimaryButton
              icon={online ? 'auto_awesome' : 'play_arrow'}
              onClick={() => void start()}
              disabled={!points.length || generating}
            >
              {generating ? '正在出题…' : `开始 ${count} 道抽问`}
            </PrimaryButton>
          </div>
        </section>
      ) : null}

      {phase === 'quiz' && current ? (
        <section className="card review-quiz-card">
          <div className="review-quiz-head">
            <div className="review-progress-copy">
              <span className="review-progress-label">
                第 {index + 1} / {questions.length} 题
              </span>
              <span className={`review-engine-badge ${engine === 'ai' ? 'is-ai' : ''}`.trim()}>
                <Icon name={engine === 'ai' ? 'auto_awesome' : 'memory'} size={14} />
                {engine === 'ai' ? 'AI 出题' : '本地出题'}
              </span>
            </div>
            <div className="review-progress-track" aria-hidden="true">
              <span style={{ width: `${((index + (revealed ? 1 : 0)) / questions.length) * 100}%` }} />
            </div>
          </div>

          <div className="review-question-meta">
            <span className="review-subject-badge">
              <Icon name={subjectMeta(current.subjectId).icon} size={15} />
              {subjectMeta(current.subjectId).name}
            </span>
            <span>{current.knowledgeTitle}</span>
          </div>
          <h2 className="review-question">{current.prompt}</h2>

          <Field
            className="review-answer-field"
            label="先写下你的回答"
            value={answer}
            onChange={setAnswer}
            type="textarea"
            rows={4}
            placeholder="不用写得很完整，先写出关键词和思路…"
            supportingText="写完后点击查看参考答案；空着也可以直接查看。"
            disabled={revealed}
          />

          {!revealed ? (
            <div className="review-reveal-row">
              <SecondaryButton icon="visibility" onClick={() => setRevealed(true)}>
                查看参考答案
              </SecondaryButton>
              <span className="review-reveal-hint">先回忆 20 秒，再核对会更有效。</span>
            </div>
          ) : (
            <>
              <div className="review-reference">
                <div className="review-reference-head">
                  <span>
                    <Icon name="menu_book" size={17} />
                    参考答案
                  </span>
                  {current.explanation ? <span>{current.explanation}</span> : null}
                </div>
                <div className="review-reference-body">
                  <RichText content={current.answer} />
                </div>
              </div>
              {answer.trim() ? (
                <div className="review-user-answer">
                  <span>你的回答</span>
                  <p>{answer.trim()}</p>
                </div>
              ) : null}
              <div className="review-self-check">
                <div>
                  <strong>对照答案，你记住了吗？</strong>
                  <p>诚实比答对更重要。没记住的内容会进入错题簿，之后还能再练。</p>
                </div>
                <div className="review-self-actions">
                  <SecondaryButton icon="error_med" onClick={() => void finishQuestion(false)}>
                    没答出来
                  </SecondaryButton>
                  <PrimaryButton icon="check" onClick={() => void finishQuestion(true)}>
                    {index + 1 >= questions.length ? '记住了，完成' : '记住了，下一题'}
                  </PrimaryButton>
                </div>
              </div>
            </>
          )}

          {notice ? (
            <div className="review-notice" role="status">
              <Icon name="info" size={17} />
              {notice}
            </div>
          ) : null}
        </section>
      ) : null}

      {phase === 'done' ? (
        <section className="card review-done">
          <div className="review-done-orb">
            <Icon name={stats.wrong ? 'school' : 'celebration'} size={38} filled />
          </div>
          <span className="section-eyebrow">本组完成</span>
          <h2>{stats.wrong ? '把没记牢的补上，就是进步。' : '这一组都记住了。'}</h2>
          <p>
            共 {questions.length} 道题，答对 {stats.correct} 道，没答出来 {stats.wrong} 道。
            {stats.wrong ? ` ${stats.wrong} 条已经保存到错题簿。` : ' 错题簿没有新增内容。'}
          </p>
          <div className="review-done-stats">
            <span>
              <strong>{stats.correct}</strong>
              <small>记住了</small>
            </span>
            <span>
              <strong>{stats.wrong}</strong>
              <small>进入错题簿</small>
            </span>
            <span>
              <strong>{questions.length}</strong>
              <small>本组题数</small>
            </span>
          </div>
          <div className="review-done-actions">
            <SecondaryButton icon="menu_book" onClick={() => app.navigate('knowledge')}>
              回知识库
            </SecondaryButton>
            <SecondaryButton icon="error_med" onClick={() => app.navigate('mistakes')}>
              看错题簿
            </SecondaryButton>
            <PrimaryButton icon="replay" onClick={restart}>
              再来一组
            </PrimaryButton>
          </div>
        </section>
      ) : null}
    </div>
  );
}
