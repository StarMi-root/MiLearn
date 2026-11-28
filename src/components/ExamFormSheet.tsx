import { useEffect, useMemo, useRef, useState } from 'react';
import {
  EXAM_STAGES,
  OPTIONAL_SUBJECTS,
  SUBJECTS,
  examStageFullTotal,
  examStageMeta,
  inferExamStage,
  stageFromGradeName,
  stageFullScore,
  subjectMeta,
} from '../constants';
import { computeTotal } from '../lib/analysis';
import { todayISO, uid } from '../lib/format';
import { useApp } from '../store/AppStore';
import type { Exam, ExamStage, SubjectId, SubjectScore } from '../types';
import { Field } from './Field';
import { Icon, IconButton, PrimaryButton, SecondaryButton } from './Icon';
import { MenuAnchor, Modal, SheetHeader } from './Menu';

interface SubjectDraft {
  score: string;
  fullScore: string;
  gradeAverage: string;
  highest: string;
  classRank: string;
  gradeRank: string;
}

type DraftMap = Partial<Record<SubjectId, SubjectDraft>>;

function emptySubjectDraft(fullScore: number): SubjectDraft {
  return {
    score: '',
    fullScore: String(fullScore),
    gradeAverage: '',
    highest: '',
    classRank: '',
    gradeRank: '',
  };
}

function draftFromScore(data: SubjectScore): SubjectDraft {
  return {
    score: data.score === null || data.score === undefined ? '' : String(data.score),
    fullScore: String(data.fullScore),
    gradeAverage: data.gradeAverage == null ? '' : String(data.gradeAverage),
    highest: data.highest == null ? '' : String(data.highest),
    classRank: data.classRank == null ? '' : String(data.classRank),
    gradeRank: data.gradeRank == null ? '' : String(data.gradeRank),
  };
}

const DRAFT_DATA_FIELDS: (keyof SubjectDraft)[] = [
  'score',
  'gradeAverage',
  'highest',
  'classRank',
  'gradeRank',
];

function hasDraftData(draft: SubjectDraft): boolean {
  return DRAFT_DATA_FIELDS.some((field) => draft[field].trim() !== '');
}

function initialDrafts(exam: Exam | null, stage: ExamStage): DraftMap {
  const map: DraftMap = {};
  for (const subject of SUBJECTS) {
    if (!examStageMeta(stage).subjectIds.includes(subject.id)) continue;
    const existing = exam?.subjects[subject.id];
    map[subject.id] = existing
      ? draftFromScore(existing)
      : emptySubjectDraft(stageFullScore(stage, subject.id));
  }
  // 旧数据可能包含当前模式下没有的科目，先保留，避免编辑时丢分。
  if (exam) {
    for (const subject of SUBJECTS) {
      const existing = exam.subjects[subject.id];
      if (existing && !map[subject.id]) map[subject.id] = draftFromScore(existing);
    }
  }
  return map;
}

function parseNumber(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseRank(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function ExamFormSheet() {
  const app = useApp();
  const open = app.examForm.open;
  const editing = app.examForm.exam;
  const [name, setName] = useState('');
  const [date, setDate] = useState(todayISO());
  const [classRank, setClassRank] = useState('');
  const [gradeRank, setGradeRank] = useState('');
  const [notes, setNotes] = useState('');
  const [stage, setStage] = useState<ExamStage>('junior1');
  const [drafts, setDrafts] = useState<DraftMap>({});
  const [activeSubject, setActiveSubject] = useState<SubjectId>('chinese');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [saveError, setSaveError] = useState('');
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setName(editing?.name ?? '');
    setDate(editing?.date ?? todayISO());
    setClassRank(editing?.classRank == null ? '' : String(editing.classRank));
    setGradeRank(editing?.gradeRank == null ? '' : String(editing.gradeRank));
    setNotes(editing?.notes ?? '');
    const nextStage = editing
      ? inferExamStage(editing)
      : app.exams.length
        ? inferExamStage(app.exams[app.exams.length - 1])
        : stageFromGradeName(app.settings.gradeName);
    setStage(nextStage);
    setDrafts(initialDrafts(editing, nextStage));
    setActiveSubject('chinese');
    setErrors({});
    setSaveError('');
    setSaving(false);
    setAddMenuOpen(false);
  }, [open, editing]);

  const stageMeta = examStageMeta(stage);

  const availableSubjects = useMemo(() => {
    const present = SUBJECTS.filter((s) => drafts[s.id]);
    const missingOptional = OPTIONAL_SUBJECTS.filter(
      (s) => stageMeta.subjectIds.includes(s.id) && !drafts[s.id],
    );
    return { present, missingOptional };
  }, [drafts, stageMeta]);

  const activeMeta = subjectMeta(activeSubject);
  const activeDraft = drafts[activeSubject];
  const filledCount = availableSubjects.present.filter((s) => {
    const d = drafts[s.id];
    return d && d.score.trim() !== '';
  }).length;

  const setSubjectField = (field: keyof SubjectDraft, value: string) => {
    setDrafts((prev) => {
      const current = prev[activeSubject];
      if (!current) return prev;
      return { ...prev, [activeSubject]: { ...current, [field]: value } };
    });
    setErrors((prev) => {
      const next = { ...prev };
      delete next[`${activeSubject}.${field}`];
      delete next['form'];
      return next;
    });
  };

  const addSubject = (id: SubjectId) => {
    setDrafts((prev) => ({ ...prev, [id]: emptySubjectDraft(stageFullScore(stage, id)) }));
    setActiveSubject(id);
    setAddMenuOpen(false);
  };

  const switchStage = (nextStage: ExamStage) => {
    if (nextStage === stage) return;
    const nextMeta = examStageMeta(nextStage);
    const nextIds = new Set(nextMeta.subjectIds);
    const removed = SUBJECTS.filter((subject) => {
      const draft = drafts[subject.id];
      return draft && !nextIds.has(subject.id) && hasDraftData(draft);
    });

    const apply = () => {
      setStage(nextStage);
      setDrafts((prev) => {
        const next: DraftMap = {};
        for (const subject of SUBJECTS) {
          if (!nextIds.has(subject.id)) continue;
          const current = prev[subject.id];
          const fullScore = stageFullScore(nextStage, subject.id);
          if (!current) {
            next[subject.id] = emptySubjectDraft(fullScore);
          } else if (hasDraftData(current)) {
            next[subject.id] = current;
          } else {
            next[subject.id] = { ...current, fullScore: String(fullScore) };
          }
        }
        return next;
      });
      setActiveSubject((current) => (nextIds.has(current) ? current : 'chinese'));
      setErrors({});
      setAddMenuOpen(false);
    };

    if (removed.length) {
      app.requestConfirm({
        title: `切换到${nextMeta.label}模式？`,
        message: `${removed.map((subject) => subject.name).join('、')}的成绩会从这场考试中移除，其他已填成绩会保留。`,
        confirmLabel: '切换模式',
        danger: true,
        onConfirm: apply,
      });
    } else {
      apply();
    }
  };

  const removeSubject = (id: SubjectId) => {
    const meta = subjectMeta(id);
    const draft = drafts[id];
    const hasContent = draft && hasDraftData(draft);
    const remove = () => {
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      if (activeSubject === id) setActiveSubject('chinese');
    };
    if (hasContent) {
      app.requestConfirm({
        title: `移除${meta.name}？`,
        message: `已填写的${meta.name}成绩会从这场考试中删除。`,
        confirmLabel: '移除',
        danger: true,
        onConfirm: remove,
      });
    } else {
      remove();
    }
  };

  const validate = (): { ok: boolean; nextErrors: Record<string, string> } => {
    const nextErrors: Record<string, string> = {};
    if (!name.trim()) nextErrors.name = '请填写考试名称';
    if (!date) nextErrors.date = '请选择考试日期';
    if (classRank.trim()) {
      const value = parseRank(classRank);
      if (value === null || value < 1 || !Number.isInteger(value)) {
        nextErrors.classRank = '请输入正整数排名';
      }
    }
    if (gradeRank.trim()) {
      const value = parseRank(gradeRank);
      if (value === null || value < 1 || !Number.isInteger(value)) {
        nextErrors.gradeRank = '请输入正整数排名';
      }
    }

    for (const subject of availableSubjects.present) {
      const draft = drafts[subject.id];
      if (!draft) continue;
      const isCore = subject.core;
      const hasAny = hasDraftData(draft);
      const full = parseNumber(draft.fullScore);
      const score = parseNumber(draft.score);
      if ((isCore || hasAny) && (score === null || draft.score.trim() === '')) {
        nextErrors[`${subject.id}.score`] = `请填写${subject.name}得分`;
      }
      if ((isCore || hasAny) && (full === null || full <= 0)) {
        nextErrors[`${subject.id}.fullScore`] = '满分需大于 0';
      }
      if (score !== null && full !== null && full > 0 && (score < 0 || score > full)) {
        nextErrors[`${subject.id}.score`] = `得分应在 0–${full} 之间`;
      }
      const avg = parseNumber(draft.gradeAverage);
      if (draft.gradeAverage.trim() && (avg === null || full === null || avg < 0 || avg > full)) {
        nextErrors[`${subject.id}.gradeAverage`] = '均分应在 0 到满分之间';
      }
      const highest = parseNumber(draft.highest);
      if (draft.highest.trim() && (highest === null || full === null || highest < 0 || highest > full)) {
        nextErrors[`${subject.id}.highest`] = '最高分应在 0 到满分之间';
      }
      if (avg !== null && highest !== null && highest < avg) {
        nextErrors[`${subject.id}.highest`] = '最高分不能低于均分';
      }
      for (const rankField of ['classRank', 'gradeRank'] as const) {
        const raw = draft[rankField];
        if (!raw.trim()) continue;
        const value = parseRank(raw);
        if (value === null || value < 1 || !Number.isInteger(value)) {
          nextErrors[`${subject.id}.${rankField}`] = '请输入正整数排名';
        }
      }
    }

    const ok = Object.keys(nextErrors).length === 0;
    return { ok, nextErrors };
  };

  const save = async () => {
    const { ok, nextErrors } = validate();
    if (!ok) {
      setErrors(nextErrors);
      setSaveError('还有几项需要检查，已为你定位到第一个问题。');
      const firstKey = Object.keys(nextErrors)[0];
      const [subjectId] = firstKey.split('.');
      if (SUBJECTS.some((s) => s.id === subjectId)) setActiveSubject(subjectId as SubjectId);
      window.setTimeout(() => {
        const el = document.querySelector<HTMLElement>('.exam-sheet [data-field-error="true"]');
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 80);
      return;
    }

    const subjects: Partial<Record<SubjectId, SubjectScore>> = {};
    for (const subject of availableSubjects.present) {
      const draft = drafts[subject.id];
      if (!draft) continue;
      const isCore = subject.core;
      const hasAny = hasDraftData(draft);
      if (!isCore && !hasAny) continue;
      const score = parseNumber(draft.score);
      const fullScore = parseNumber(draft.fullScore);
      if (score === null || fullScore === null) continue;
      const gradeAverage = parseNumber(draft.gradeAverage);
      const highest = parseNumber(draft.highest);
      const subjectClassRank = parseRank(draft.classRank);
      const subjectGradeRank = parseRank(draft.gradeRank);
      subjects[subject.id] = {
        score,
        fullScore,
        gradeAverage: gradeAverage ?? null,
        highest: highest ?? null,
        classRank: subjectClassRank ?? null,
        gradeRank: subjectGradeRank ?? null,
      };
    }

    const now = new Date().toISOString();
    const sameDay = app.exams.find(
      (e) => e.date === date && e.name.trim() === name.trim() && e.id !== editing?.id,
    );
    if (sameDay) {
      setSaveError('同一天已有同名考试，请修改名称或日期。');
      return;
    }

    const exam: Exam = {
      id: editing?.id ?? uid('exam'),
      name: name.trim(),
      date,
      createdAt: editing?.createdAt ?? now,
      updatedAt: now,
      stage,
      subjects,
      classRank: parseRank(classRank) ?? null,
      gradeRank: parseRank(gradeRank) ?? null,
      notes: notes.trim() || undefined,
      favorite: editing?.favorite ?? false,
    };

    try {
      setSaving(true);
      setSaveError('');
      if (editing) await app.updateExam(exam);
      else await app.addExam(exam);
      app.closeExamForm();
      if (!editing || app.route.name !== 'exam') app.navigate('exam', exam.id);
    } catch (error) {
      console.error(error);
      setSaveError(error instanceof Error ? error.message : '保存失败，请重试');
    } finally {
      setSaving(false);
    }
  };

  const totalPreview = useMemo(() => {
    let score = 0;
    let full = 0;
    for (const subject of availableSubjects.present) {
      const draft = drafts[subject.id];
      if (!draft) continue;
      const s = parseNumber(draft.score);
      const f = parseNumber(draft.fullScore);
      if (s !== null && s >= 0) score += s;
      if (f !== null && f > 0) full += f;
    }
    return { score, full };
  }, [drafts, availableSubjects.present]);

  if (!open) return null;

  return (
    <Modal
      open={open}
      onClose={app.closeExamForm}
      className="exam-sheet"
      labelId="exam-form-title"
      closeOnScrim={false}
    >
      <SheetHeader
        title={editing ? '编辑考试' : '添加考试'}
        subtitle={
          editing
            ? '更新成绩与排名，趋势图会自动重新计算'
            : '先选择考试模式，自动匹配科目与满分；语文、数学、英语必填'
        }
        icon={editing ? 'edit' : 'add_task'}
        labelId="exam-form-title"
        onClose={app.closeExamForm}
        actions={
          <span className="sheet-progress">
            {filledCount}/{availableSubjects.present.length} 科已填
          </span>
        }
      />
      <div className="exam-form-body">
        <section className="exam-stage-card">
          <div className="exam-stage-head">
            <div>
              <span className="card-eyebrow">考试模式</span>
              <h3>按学段适配科目与满分</h3>
            </div>
            <span className="stage-total">
              {stageMeta.label} · 默认总分 {examStageFullTotal(stage)}
            </span>
          </div>
          <div className="exam-stage-grid" role="radiogroup" aria-label="选择考试模式">
            {EXAM_STAGES.map((option) => {
              const selected = option.id === stage;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`stage-option ${selected ? 'is-selected' : ''}`.trim()}
                  onClick={() => switchStage(option.id)}
                >
                  <span className="stage-mark">{option.short}</span>
                  <span className="stage-copy">
                    <strong>{option.label}</strong>
                    <small>{option.hint}</small>
                  </span>
                  {selected ? <Icon name="check_circle" size={18} filled /> : null}
                </button>
              );
            })}
          </div>
          <p className="stage-note">
            <Icon name="info" size={14} />
            {stageMeta.description}
            <span>每科满分仍可按实际试卷修改。</span>
          </p>
        </section>

        <section className="exam-basic-card">
          <div className="exam-basic-grid">
            <div className="form-span-2">
              <Field
                label="考试名称 *"
                value={name}
                onChange={(value) => {
                  setName(value);
                  setErrors((prev) => ({ ...prev, name: '' }));
                }}
                placeholder={`如：${stageMeta.label}上学期期中考试`}
                error={Boolean(errors.name)}
                errorText={errors.name}
                autoFocus={!editing}
                className="field-name"
              />
            </div>
            <label className="native-field">
              <span className="native-label">考试日期 *</span>
              <input
                type="date"
                value={date}
                onChange={(event) => {
                  setDate(event.target.value);
                  setErrors((prev) => ({ ...prev, date: '' }));
                }}
                className={`native-input ${errors.date ? 'has-error' : ''}`.trim()}
              />
              {errors.date ? <span className="native-error">{errors.date}</span> : null}
            </label>
            <div className="total-preview" aria-live="polite">
              <span>当前总分</span>
              <strong>
                {totalPreview.score}
                <small> / {totalPreview.full || '—'}</small>
              </strong>
            </div>
          </div>
          <div className="rank-grid">
            <Field
              label="班级排名"
              value={classRank}
              onChange={(value) => {
                setClassRank(value);
                setErrors((prev) => ({ ...prev, classRank: '' }));
              }}
              type="number"
              min={1}
              step={1}
              supportingText="选填，用于对比位次变化"
              error={Boolean(errors.classRank)}
              errorText={errors.classRank}
            />
            <Field
              label="年级排名"
              value={gradeRank}
              onChange={(value) => {
                setGradeRank(value);
                setErrors((prev) => ({ ...prev, gradeRank: '' }));
              }}
              type="number"
              min={1}
              step={1}
              supportingText="选填，越小越好"
              error={Boolean(errors.gradeRank)}
              errorText={errors.gradeRank}
            />
          </div>
        </section>

        <section className="subject-editor">
          <div className="subject-tabs-head">
            <div>
              <h3>学科成绩</h3>
              <p>补充年级均分、最高分和排名，Zomi 的分析会更准确。</p>
            </div>
            <div className="menu-anchor" data-menu-trigger>
              <SecondaryButton
                icon="add"
                onClick={() => setAddMenuOpen((v) => !v)}
                disabled={!availableSubjects.missingOptional.length}
              >
                添加科目
              </SecondaryButton>
              <MenuAnchor
                open={addMenuOpen}
                onClose={() => setAddMenuOpen(false)}
                actions={availableSubjects.missingOptional.map((subject) => ({
                  label: subject.name,
                  icon: subject.icon,
                  onClick: () => addSubject(subject.id),
                }))}
              />
            </div>
          </div>
          <div className="subject-tabs" role="tablist" aria-label="选择学科">
            {availableSubjects.present.map((subject) => {
              const draft = drafts[subject.id];
              const done = Boolean(draft?.score.trim());
              const active = activeSubject === subject.id;
              return (
                <button
                  key={subject.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`subject-tab ${active ? 'is-active' : ''} ${done ? 'is-done' : ''}`.trim()}
                  onClick={() => setActiveSubject(subject.id)}
                >
                  <Icon name={subject.icon} size={18} />
                  <span>{subject.name}</span>
                  {subject.core ? <span className="required-dot">必填</span> : null}
                  {!subject.core ? (
                    <span
                      className="subject-remove"
                      role="button"
                      tabIndex={0}
                      aria-label={`移除${subject.name}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        removeSubject(subject.id);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          event.stopPropagation();
                          removeSubject(subject.id);
                        }
                      }}
                    >
                      <Icon name="close" size={13} />
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {activeDraft ? (
            <div className="subject-panel" role="tabpanel">
              <div className="subject-panel-head">
                <div className="subject-panel-title">
                  <span className="subject-icon-tonal">
                    <Icon name={activeMeta.icon} size={20} />
                  </span>
                  <div>
                    <h3>
                      {activeMeta.name}
                      {activeMeta.core ? <span className="pill-required">必填</span> : null}
                    </h3>
                    <p>
                      满分默认 {stageFullScore(stage, activeSubject)} 分，可按实际试卷修改
                    </p>
                  </div>
                </div>
                {errors[`${activeSubject}.score`] ? (
                  <span className="inline-error">
                    <Icon name="error" size={15} filled />
                    {errors[`${activeSubject}.score`]}
                  </span>
                ) : null}
              </div>
              <div className="score-grid">
                <Field
                  label="得分 *"
                  value={activeDraft.score}
                  onChange={(value) => setSubjectField('score', value)}
                  type="number"
                  min={0}
                  max={parseNumber(activeDraft.fullScore) ?? undefined}
                  step={0.5}
                  error={Boolean(errors[`${activeSubject}.score`])}
                  errorText={errors[`${activeSubject}.score`]}
                />
                <Field
                  label="满分 *"
                  value={activeDraft.fullScore}
                  onChange={(value) => setSubjectField('fullScore', value)}
                  type="number"
                  min={1}
                  max={300}
                  step={1}
                  error={Boolean(errors[`${activeSubject}.fullScore`])}
                  errorText={errors[`${activeSubject}.fullScore`]}
                />
                <Field
                  label="年级均分"
                  value={activeDraft.gradeAverage}
                  onChange={(value) => setSubjectField('gradeAverage', value)}
                  type="number"
                  min={0}
                  max={parseNumber(activeDraft.fullScore) ?? undefined}
                  step={0.5}
                  supportingText="选填"
                  error={Boolean(errors[`${activeSubject}.gradeAverage`])}
                  errorText={errors[`${activeSubject}.gradeAverage`]}
                />
                <Field
                  label="年级最高分"
                  value={activeDraft.highest}
                  onChange={(value) => setSubjectField('highest', value)}
                  type="number"
                  min={0}
                  max={parseNumber(activeDraft.fullScore) ?? undefined}
                  step={0.5}
                  supportingText="选填"
                  error={Boolean(errors[`${activeSubject}.highest`])}
                  errorText={errors[`${activeSubject}.highest`]}
                />
                <Field
                  label="班级排名"
                  value={activeDraft.classRank}
                  onChange={(value) => setSubjectField('classRank', value)}
                  type="number"
                  min={1}
                  step={1}
                  supportingText="选填"
                  error={Boolean(errors[`${activeSubject}.classRank`])}
                  errorText={errors[`${activeSubject}.classRank`]}
                />
                <Field
                  label="年级排名"
                  value={activeDraft.gradeRank}
                  onChange={(value) => setSubjectField('gradeRank', value)}
                  type="number"
                  min={1}
                  step={1}
                  supportingText="选填"
                  error={Boolean(errors[`${activeSubject}.gradeRank`])}
                  errorText={errors[`${activeSubject}.gradeRank`]}
                />
              </div>
            </div>
          ) : null}
        </section>

        <section className="exam-notes">
          <Field
            label="考试备注"
            value={notes}
            onChange={setNotes}
            type="textarea"
            rows={3}
            placeholder="记录这次考试的状态、失误原因或下一步目标…"
          />
        </section>

        {saveError ? (
          <div className="form-alert" role="alert">
            <Icon name="error" size={18} filled />
            <span>{saveError}</span>
          </div>
        ) : null}
      </div>
      <footer className="sheet-footer">
        <div className="footer-hint">
          <Icon name="lock" size={14} />
          成绩保存在本机浏览器
        </div>
        <div className="footer-actions">
          <SecondaryButton onClick={app.closeExamForm} disabled={saving}>
            取消
          </SecondaryButton>
          <PrimaryButton icon={editing ? 'save' : 'add_task'} onClick={() => void save()} disabled={saving}>
            {saving ? '保存中…' : editing ? '保存修改' : '添加考试'}
          </PrimaryButton>
        </div>
      </footer>
    </Modal>
  );
}
