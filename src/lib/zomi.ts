import { SUBJECTS, isBackendAiEndpoint, subjectMeta } from '../constants';
import type {
  Exam,
  KnowledgePoint,
  LearningMode,
  Material,
  Settings,
  StudyMistake,
} from '../types';
import {
  analyzeExam,
  buildLocalInsights,
  buildWeeklyPlan,
  comparisonLabel,
  computeTotal,
  getExamById,
  latestAnalysis,
  presentSubjects,
  sortExams,
  trendLabel,
} from './analysis';
import { formatDate, num, percent, signed } from './format';
import { normalizeMaterialText } from './files';
import { buildLocalQuiz, plainMarkdown, subjectCounts } from './study';

export interface ZomiContext {
  exams: Exam[];
  materials: Material[];
  knowledge: KnowledgePoint[];
  mistakes: StudyMistake[];
  settings: Settings;
  attachments: Material[];
}

function profileLine(settings: Settings): string {
  const bits = [settings.gradeName, settings.className].filter(Boolean);
  return bits.join(' · ');
}

function displayName(settings: Settings): string {
  return settings.studentName.trim() || '同学';
}

function knowledgeIndex(knowledge: KnowledgePoint[]): string {
  if (!knowledge.length) return '（知识点库还是空的）';
  return knowledge
    .slice(0, 12)
    .map((point) => {
      const excerpt = plainMarkdown(point.content, 900);
      return `- [${subjectMeta(point.subjectId).name}] **${point.title}**\n  ${excerpt}`;
    })
    .join('\n');
}

function mistakesIndex(mistakes: StudyMistake[]): string {
  const pending = mistakes.filter((mistake) => !mistake.resolved).slice(0, 8);
  if (!pending.length) return '（错题簿里没有待复习内容）';
  return pending
    .map(
      (mistake) =>
        `- [${subjectMeta(mistake.subjectId).name}] ${mistake.question.slice(0, 80)}${
          mistake.userAnswer ? `（上次回答：${mistake.userAnswer.slice(0, 50)}）` : ''
        }`,
    )
    .join('\n');
}

function buildStudyAiSystemPrompt(ctx: ZomiContext): string {
  const { knowledge, mistakes, settings, materials } = ctx;
  const materialIndex = materials.length
    ? materials
        .slice(0, 20)
        .map(
          (m) =>
            `- ${m.name}（${m.category}，${formatDate(m.createdAt, false)}${
              m.text ? '，含可检索文本' : ''
            }）`,
        )
        .join('\n')
    : '（暂无上传资料）';

  return [
    '你是 Zomi，一位耐心、专业、善于提问的中文学习伙伴。',
    '当前是「辅助学习」模式。这个模式只帮助理解、整理、背诵和抽问知识点，**不要分析考试成绩、排名或试卷分数**。如果学生问成绩分析，提醒他切换到「考试分析」模式。',
    '',
    `学生资料：${displayName(settings)}${profileLine(settings) ? `（${profileLine(settings)}）` : ''}`,
    '',
    '=== 知识点库 ===',
    knowledgeIndex(knowledge),
    '',
    '=== 错题簿（待复习）===',
    mistakesIndex(mistakes),
    '',
    '=== 资料库 ===',
    materialIndex,
    '',
    '回答要求：',
    '1. 使用简体中文，先直接回答问题，再给记忆方法、例子或自测问题。',
    '2. 用 Markdown 组织内容，总长度控制在 500 字以内；需要展开时再分点。',
    '3. 只基于知识点库、错题簿、资料和用户本次提供的内容作答；不要编造。',
    '4. 用户发来图片时，先识别图片中的文字/题目，再整理知识点或解析题目；看不清就明确说明。',
    '5. 讲知识点时优先用“一句话结论 + 关键词 + 易错点 + 一个自测问题”的结构。',
    '6. 如果学生要抽问，可以出 1-3 道短问答题，并给出参考答案；不要只问“记住了吗”。',
  ].join('\n');
}

function examsChronology(exams: Exam[]): string {
  return sortExams(exams)
    .map((exam) => {
      const total = computeTotal(exam);
      const subjectBits = presentSubjects(exam).map(
        ({ meta, data }) => `${meta.name}${data.score}${data.score !== null ? `/${data.fullScore}` : ''}`,
      );
      const rankBits = [
        exam.classRank != null ? `班排${exam.classRank}` : '',
        exam.gradeRank != null ? `年排${exam.gradeRank}` : '',
      ].filter(Boolean);
      return `- ${formatDate(exam.date)} ${exam.name}：总分${total.score}/${total.full}（${subjectBits.join(
        '、',
      )}）${rankBits.length ? `，${rankBits.join('，')}` : ''}`;
    })
    .join('\n');
}

export function buildAiSystemPrompt(ctx: ZomiContext): string {
  if (ctx.settings.learningMode === 'study') return buildStudyAiSystemPrompt(ctx);
  const { exams, materials, settings } = ctx;
  const selected = getExamById(exams, settings.selectedExamId) ?? sortExams(exams).slice(-1)[0] ?? null;
  const analysis = selected ? analyzeExam(selected, exams) : null;
  const materialIndex = materials.length
    ? materials
        .slice(0, 30)
        .map(
          (m) =>
            `- ${m.name}（${m.category}，${formatDate(m.createdAt, false)}${
              m.text ? '，含可检索文本' : ''
            }）`,
        )
        .join('\n')
    : '（暂无上传资料）';

  return [
    '你是 Zomi，一位耐心、专业、善于鼓励的中文学习伙伴，服务于成绩分析应用 MiLearn。',
    '你的任务是基于学生的真实考试数据与上传资料，给出具体、可执行、有数据依据的学习建议。',
    '',
    `学生资料：${displayName(settings)}${profileLine(settings) ? `（${profileLine(settings)}）` : ''}`,
    '',
    '=== 考试记录（按时间先后）===',
    exams.length ? examsChronology(exams) : '（暂无考试记录）',
    '',
    analysis
      ? [
          `=== 当前焦点考试：${analysis.exam.name} ===`,
          `总分 ${analysis.totalScore}/${analysis.totalFull}，得分率 ${percent(analysis.totalRate, 1)}。`,
          ...buildLocalInsights(analysis).map((line) => `- ${line}`),
          `分科数据：${analysis.subjects
            .map(
              (s) =>
                `${s.name} ${s.score}/${s.fullScore}（得分率${percent(s.rate)}，${
                  s.gradeAverage !== null ? `年级均分${s.gradeAverage}，` : ''
                }${s.gradeRank !== null ? `年排${s.gradeRank}，` : ''}${
                  s.classRank !== null ? `班排${s.classRank}` : ''
                }）`,
            )
            .join('；')}`,
        ].join('\n')
      : '=== 当前没有考试数据 ===',
    '',
    '=== 资料库 ===',
    materialIndex,
    '',
    '回答要求：',
    '1. 使用简体中文，语气亲切但不浮夸；先给结论，再给依据，最后给行动建议。',
    '2. 用 Markdown 组织内容，适当使用三级标题、加粗与短列表；总长度控制在 450 字以内。',
    '3. 不要编造数据。缺少数据时明确说明，并告诉学生需要补充哪些信息。',
    '4. 涉及上传试卷/答题卡时，只基于用户实际提供的内容作答；看不清或信息不足时如实说明。',
    '5. 给出的学习计划要具体到学科、任务和时长，避免“多刷题”“认真听课”这类空话。',
  ].join('\n');
}

export function buildDataContextForMaterials(ctx: ZomiContext, attachmentIds: string[]): string {
  const chosen = attachmentIds.length
    ? ctx.materials.filter((m) => attachmentIds.includes(m.id))
    : ctx.materials.slice(0, 5);
  const textBlocks = chosen
    .filter((m) => m.text)
    .map((m) => `【${m.name}】\n${normalizeMaterialText(m, 5000)}`)
    .join('\n\n');
  return textBlocks.slice(0, 18_000);
}

function findRelevantMaterialText(question: string, materials: Material[]): { material: Material; excerpt: string } | null {
  const candidates = materials.filter((m) => m.text);
  if (!candidates.length) return null;
  const keywords = [
    ...question
      .split(/[\s，。？！,.?！、：:；;""''（）()【】[\]]+/)
      .filter((t) => t.length >= 2),
    ...SUBJECTS.map((s) => s.name),
    '作文',
    '阅读',
    '完形',
    '函数',
    '导数',
    '文言文',
    '实验',
    '方程式',
    '语法',
    '公式',
    '错题',
    '评分',
    '答题',
  ];
  let best: { material: Material; excerpt: string; score: number } | null = null;
  for (const material of candidates) {
    const text = normalizeMaterialText(material, 30_000);
    let score = 0;
    let hit = '';
    for (const keyword of keywords) {
      if (!keyword) continue;
      const index = text.indexOf(keyword);
      if (index >= 0) {
        score += keyword.length >= 3 ? 3 : 1;
        if (!hit) hit = keyword;
      }
    }
    if (score > 0) {
      const index = Math.max(0, text.indexOf(hit) - 80);
      const excerpt = text.slice(index, index + 320);
      if (!best || score > best.score) best = { material, excerpt, score };
    }
  }
  return best ? { material: best.material, excerpt: best.excerpt } : null;
}

function subjectSection(question: string, ctx: ZomiContext): string | null {
  const subject = SUBJECTS.find((s) => question.includes(s.name));
  if (!subject) return null;
  const chosen =
    getExamById(ctx.exams, ctx.settings.selectedExamId) ?? sortExams(ctx.exams).slice(-1)[0] ?? null;
  if (!chosen) return null;
  const data = chosen.subjects[subject.id];
  if (!data || data.score === null) {
    return `你在「${chosen.name}」中没有记录${subject.name}成绩。补充这门课的数据，我就能结合年级均分和排名帮你分析。`;
  }
  const full = data.fullScore || subject.defaultFull;
  const rate = data.score / full;
  const avgDelta = typeof data.gradeAverage === 'number' ? data.score - data.gradeAverage : null;
  const prev = sortExams(ctx.exams)
    .filter((e) => e.id !== chosen.id && e.subjects[subject.id]?.score != null)
    .slice(-1)[0];
  const prevData = prev?.subjects[subject.id];
  const trend =
    prevData && prevData.score !== null
      ? data.score - prevData.score
      : null;

  const lines = [
    `### ${subject.name}成绩速览`,
    `- ${chosen.name}：**${data.score}/${full}**，得分率 ${percent(rate, 1)}。`,
    avgDelta !== null
      ? `- 年级均分 ${data.gradeAverage}，你${avgDelta >= 0 ? '高出' : '低于'} **${Math.abs(
          Number(avgDelta.toFixed(1)),
        )} 分**（${comparisonLabel(rate - (data.gradeAverage ?? 0) / full)}）。`
      : '- 还没有记录年级均分，补上后可以做更精确的横向比较。',
    data.highest != null ? `- 年级最高分 ${data.highest}，与最高分差距 ${Math.max(0, Number((data.highest - data.score).toFixed(1)))} 分。` : '',
    prevData && prevData.score !== null
      ? `- 相比「${prev?.name}」${trend !== null && trend >= 0 ? '提升' : '变化'} ${Math.abs(Number((trend ?? 0).toFixed(1)))} 分。`
      : '- 这是该学科的第一条记录，后续可以观察趋势。',
    '',
    `### 下一步建议`,
    avgDelta !== null && avgDelta < 0
      ? `- 先把目标定在追平年级均分：下一次考试先拿到 ${data.gradeAverage} 分。`
      : `- 优势要保持：把最近一次试卷的失分题按“知识漏洞 / 审题 / 计算 / 表达”分类。`,
    `- 本周安排 2 次 45 分钟专项训练，一次基础巩固，一次限时中档题。`,
    `- 每次训练后只记录 3 条最有价值的错因，第二天用 10 分钟重做。`,
  ];
  return lines.filter(Boolean).join('\n');
}

function overview(ctx: ZomiContext): string {
  const selected =
    getExamById(ctx.exams, ctx.settings.selectedExamId) ?? sortExams(ctx.exams).slice(-1)[0] ?? null;
  if (!selected) {
    return [
      `### 你好，我是 Zomi`,
      '现在还没有考试数据。先在 MiLearn 里添加一场考试，填上语文、数学、英语成绩（还可以补充年级均分、最高分和排名），我就能帮你：',
      '- 画出成绩趋势，判断进步或波动',
      '- 找出优势学科与薄弱学科',
      '- 结合上传的试卷、答题规范、改卷标准给出提分建议',
      '',
      '点击右下角的编辑按钮开始记录第一场考试吧。',
    ].join('\n');
  }
  const analysis = analyzeExam(selected, ctx.exams);
  const latest = analysis;
  const lines = [
    `### ${displayName(ctx.settings)}，这是「${selected.name}」的复盘`,
    `总分 **${latest.totalScore}/${latest.totalFull}**，得分率 ${percent(latest.totalRate, 1)}${
      latest.exam.gradeRank != null ? `，年级排名第 ${latest.exam.gradeRank}` : ''
    }${latest.exam.classRank != null ? `，班级排名第 ${latest.exam.classRank}` : ''}。`,
    '',
  ];
  if (latest.strengths.length) {
    lines.push(`**优势学科**：${latest.strengths.map((s) => `${s.name}（${s.score}分）`).join('、')}`);
  }
  if (latest.weaknesses.length) {
    lines.push(`**优先提升**：${latest.weaknesses.map((s) => `${s.name}（${s.score}分）`).join('、')}`);
  }
  lines.push(
    '',
    '### 我建议你现在做三件事',
    `1. 打开「成绩分析」，查看总分与单科折线，确认趋势而不是只看一次分数。`,
    `2. 把「${latest.weaknesses[0]?.name ?? '薄弱学科'}」最近一次试卷上传到资料库，我可以帮你梳理失分点。`,
    '3. 制定一个最小行动计划：每天 45 分钟专项训练 + 20 分钟错题回顾。',
    '',
    '你也可以直接问我：“我的数学怎么提升？”或“帮我制定这周计划”。',
  );
  return lines.join('\n');
}

function strengthsAnswer(ctx: ZomiContext): string {
  const analysis = latestAnalysis(ctx.exams, ctx.settings.selectedExamId);
  if (!analysis) return overview(ctx);
  if (!analysis.strengths.length) return '还没有足够的学科数据。先添加考试，我再来帮你找优势。';
  const lines = ['### 你的优势学科'];
  for (const subject of analysis.strengths) {
    lines.push(
      `**${subject.name}**：${subject.score}/${subject.fullScore}，得分率 ${percent(subject.rate, 1)}${
        subject.deltaAvg !== null
          ? `，${comparisonLabel(subject.deltaAvgRate)}，${signed(subject.deltaAvg)} 分`
          : ''
      }${subject.classRank !== null ? `，班级第 ${subject.classRank}` : ''}。`,
    );
  }
  lines.push(
    '',
    '**如何保持**：',
    '- 优势学科不要只靠“感觉好”，用限时综合卷保持手感。',
    '- 把优势学科的时间控制在总复习时间的 30% 左右，避免挤压弱科。',
    '- 尝试给同学讲一道你擅长的题，讲清楚才是真掌握。',
  );
  return lines.join('\n');
}

function weaknessesAnswer(ctx: ZomiContext): string {
  const analysis = latestAnalysis(ctx.exams, ctx.settings.selectedExamId);
  if (!analysis) return overview(ctx);
  if (!analysis.weaknesses.length) return '暂时没有明显的薄弱学科，保持当前节奏，并关注排名变化。';
  const lines = ['### 优先提升的学科'];
  for (const subject of analysis.weaknesses) {
    lines.push(
      `**${subject.name}**：${subject.score}/${subject.fullScore}，得分率 ${percent(subject.rate, 1)}${
        subject.deltaAvg !== null
          ? `，比年级均分${subject.deltaAvg >= 0 ? '高' : '低'} ${Math.abs(Number(subject.deltaAvg.toFixed(1)))} 分`
          : ''
      }。`,
    );
  }
  lines.push('', '### 具体怎么补', '- 先做一次 30 分钟诊断：从最近一张卷子中找出失分最多的两个题型。');
  const weak = analysis.weaknesses[0];
  if (weak) {
    lines.push(
      `- ${weak.name}优先处理“会但做错”的题，再补“完全不会”的知识点，最后才碰压轴题。`,
      `- 本周给${weak.name}安排 3 次 45 分钟：第 1 次回归教材，第 2 次同类题专项，第 3 次限时小测。`,
      `- 下一次考试的目标可以设为 ${Math.min(
        weak.fullScore,
        Math.round(weak.score + weak.fullScore * 0.03),
      )} 分，先实现 3% 的得分率提升。`,
    );
  }
  lines.push('', '> 补弱科最忌“从最难的地方开始”。先拿回基础分，信心会跟着回来。');
  return lines.join('\n');
}

function rankAnswer(ctx: ZomiContext): string {
  const analysis = latestAnalysis(ctx.exams, ctx.settings.selectedExamId);
  if (!analysis) return overview(ctx);
  const lines = [`### 「${analysis.exam.name}」位次情况`];
  if (analysis.exam.gradeRank != null) {
    lines.push(`- 年级排名：**第 ${analysis.exam.gradeRank} 名**${analysis.rankTrend != null ? `（较上次${analysis.rankTrend >= 0 ? '上升' : '下降'} ${Math.abs(analysis.rankTrend)} 位）` : ''}`);
  } else {
    lines.push('- 还没有记录年级排名，补充后可以分析位次变化。');
  }
  if (analysis.exam.classRank != null) {
    lines.push(`- 班级排名：**第 ${analysis.exam.classRank} 名**${analysis.classRankTrend != null ? `（较上次${analysis.classRankTrend >= 0 ? '上升' : '下降'} ${Math.abs(analysis.classRankTrend)} 位）` : ''}`);
  }
  lines.push('', '### 排名之外更值得关注的');
  lines.push(
    `- 总分得分率 ${percent(analysis.totalRate, 1)}，这是比单次名次更稳定的指标。`,
    `- 优势学科（${analysis.strengths.map((s) => s.name).join('、') || '待补充'}）决定上限，薄弱学科决定下限。`,
    '- 与其盯着名次，不如设定“下一次多拿 10 分”的具体目标，并把 10 分拆到题型上。',
  );
  return lines.join('\n');
}

function trendAnswer(ctx: ZomiContext): string {
  const sorted = sortExams(ctx.exams);
  if (sorted.length < 2) {
    return '目前只有一次考试记录，无法比较趋势。再记录一次考试后，我就能分析进步、波动与各科变化。';
  }
  const latest = latestAnalysis(ctx.exams, ctx.settings.selectedExamId)!;
  const previous = latest.previous;
  const prevTotal = previous ? computeTotal(previous) : null;
  const lines = ['### 最近成绩趋势'];
  if (previous && prevTotal) {
    lines.push(
      `从「${previous.name}」到「${latest.exam.name}」，总分由 ${prevTotal.score} 变为 ${latest.totalScore}，${
        latest.scoreTrend !== null && latest.scoreTrend >= 0 ? '提升' : '下降'
      } **${Math.abs(Number(((latest.scoreTrend ?? 0) * 100).toFixed(1)))} 个百分点**（得分率）。`,
    );
  }
  lines.push('', '**分科变化**：');
  for (const subject of latest.subjects) {
    lines.push(
      `- ${subject.name}：${subject.rateTrend === null ? '首次记录' : `${subject.rateTrend >= 0 ? '↑' : '↓'} ${Math.abs(Number((subject.rateTrend * 100).toFixed(1)))} 个百分点 · ${trendLabel(subject.rateTrend)}`}`,
    );
  }
  const recent = sorted.slice(-5);
  lines.push(
    '',
    '**近几次考试**：',
    ...recent.map((exam) => {
      const total = computeTotal(exam);
      return `- ${formatDate(exam.date, false)} ${exam.name}：${total.score}/${total.full}（${percent(total.rate, 1)}）`;
    }),
    '',
    '### 怎么看趋势',
    '- 单次波动很正常，连续三次同方向变化才值得调整策略。',
    '- 优先看“优势学科是否稳定”，再看“薄弱学科是否收窄差距”。',
    '- 如果总分上升但排名下降，说明试卷整体变简单了，不必焦虑。',
  );
  return lines.join('\n');
}

function planAnswer(ctx: ZomiContext): string {
  const analysis = latestAnalysis(ctx.exams, ctx.settings.selectedExamId);
  if (!analysis) {
    return '先添加至少一场考试，我才能根据你的薄弱学科制定计划。你也可以上传学习资料，我会把资料内容纳入计划。';
  }
  return buildWeeklyPlan(analysis);
}

function attachmentAnswer(question: string, ctx: ZomiContext): string {
  const attachments = ctx.attachments;
  if (!attachments.length) {
    return [
      '### 让资料真正帮到你',
      '在 Zomi 输入框点击回形针，可以从资料库选择试卷、答题卡、答题规范或改卷标准，也可以直接上传新文件。',
      '选择后，我会基于文件内容回答你的问题。',
      '',
      '你可以这样问：',
      '- “分析这张答题卡的失分点”',
      '- “按改卷标准，我的作文还差什么？”',
      '- “这份答题规范里最容易忽略的要求是什么？”',
    ].join('\n');
  }
  const names = attachments.map((m) => `《${m.name}》`).join('、');
  const textAttachments = attachments.filter((m) => m.text);
  const imageOnly = attachments.filter((m) => !m.text);
  const lines = [`### 关于 ${names}`];
  const found = findRelevantMaterialText(question, attachments);
  if (found) {
    lines.push(`我在资料中找到了与问题相关的内容：`, '', `> ${found.excerpt}…`, '');
    lines.push(
      '**我的建议**：',
      '- 先标记这段内容对应的得分点，再对照你的答案逐条检查。',
      '- 把最容易遗漏的一条写成便签，下次做题前看 30 秒。',
    );
  } else if (textAttachments.length) {
    const excerpt = normalizeMaterialText(textAttachments[0], 260);
    lines.push(
      `资料里可读取的文字摘录：`,
      '',
      `> ${excerpt}${textAttachments[0].text && textAttachments[0].text.length > 260 ? '…' : ''}`,
      '',
      '如果你想让我针对某个题型或某道题分析，可以补充题号、你的答案和标准答案，我会按“得分点—差距—改进”三步来分析。',
    );
  }
  if (imageOnly.length) {
    lines.push(
      imageOnly.length
        ? `其中 ${imageOnly.map((m) => `《${m.name}》`).join('、')} 是图片/扫描件。当前使用的是本地分析引擎，无法直接“看”图片内容。你可以在「设置 → 在线 AI」中配置接口，之后我就能识别试卷与答题卡图片；也可以把关键题干和你的答案打出来发给我。`
        : '',
      '',
      '**本地可执行的复盘清单**：',
      '- 把错题按“知识漏洞 / 审题失误 / 计算失误 / 表达不规范”四类统计数量。',
      '- 数量最多的那一类就是本周的主攻方向。',
      '- 选 3 道同类错题重做，若仍出错，回到教材对应小节。',
    );
  }
  return lines.filter((line) => line !== '').join('\n');
}

function studyOverview(ctx: ZomiContext): string {
  const pending = ctx.mistakes.filter((mistake) => !mistake.resolved);
  const counts = subjectCounts(ctx.knowledge);
  const subjects = SUBJECTS.filter((subject) => counts[subject.id]).map(
    (subject) => `${subject.name} ${counts[subject.id]} 条`,
  );
  const recent = ctx.knowledge.slice(0, 4);
  const lines = [
    `### ${displayName(ctx.settings)}，今天想学哪一块？`,
    `知识点库里有 **${ctx.knowledge.length} 条**内容，错题簿里还有 **${pending.length} 条**待复习。`,
    subjects.length ? `覆盖学科：${subjects.join('、')}。` : '还没有录入知识点，可以从一页笔记开始。',
    '',
  ];
  if (recent.length) {
    lines.push('### 最近整理', ...recent.map((point) => `- ${subjectMeta(point.subjectId).name} · ${point.title}`), '');
  }
  lines.push(
    '### 你可以这样用',
    '- 「帮我总结这页笔记」：把要点整理成可背诵的 Markdown。',
    '- 「用三个问题考考我」：先抽问，再检查答案。',
    '- 「看看我的错题」：把没答出来的知识点再讲一遍。',
    '- 点右下角的拍照按钮，把题目或笔记照片交给 Zomi。',
  );
  return lines.join('\n');
}

function studyWelcome(ctx: ZomiContext): string {
  if (!ctx.knowledge.length && !ctx.mistakes.length) {
    return [
      `### 你好，我是 Zomi`,
      '现在是「辅助学习」模式。这个模式不分析考试成绩，只帮你把知识点记住、讲清、问出来。',
      '',
      '先做一件事：',
      '1. 在「知识库」手动录入一科要背的内容，或导入 .md。',
      '2. 点「拍照整理」，把课本、板书或笔记照片交给我。',
      '3. 点「抽问复习」，让我根据知识点出题；没答出来的会自动进入错题簿。',
      '',
      '启用并登录在线 AI 后（或配置自定义接口），我还可以直接识别图片里的知识点和题目。',
    ].join('\n');
  }
  return studyOverview(ctx);
}

function findKnowledge(question: string, ctx: ZomiContext): KnowledgePoint[] {
  const keywords = [
    ...question
      .split(/[\s，。？！,.?！、：:；;""''（）()【】[\]]+/)
      .filter((word) => word.length >= 2),
    ...SUBJECTS.map((subject) => subject.name),
  ];
  return ctx.knowledge
    .map((point) => {
      const haystack = `${point.title}\n${point.content}`.toLowerCase();
      let score = 0;
      for (const keyword of keywords) {
        if (!keyword) continue;
        if (point.title.toLowerCase().includes(keyword)) score += 4;
        if (haystack.includes(keyword.toLowerCase())) score += keyword.length >= 3 ? 2 : 1;
      }
      return { point, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map((item) => item.point);
}

function studyKnowledgeAnswer(question: string, ctx: ZomiContext): string {
  const hits = findKnowledge(question, ctx);
  const chosen = hits.length ? hits : ctx.knowledge.slice(0, 3);
  if (!chosen.length) return studyWelcome(ctx);
  const lines = [
    hits.length ? '### 我在知识库里找到这些内容' : '### 先看看你最近整理的知识点',
  ];
  for (const point of chosen) {
    lines.push(
      `#### ${point.title}`,
      `> ${subjectMeta(point.subjectId).name} · ${formatDate(point.updatedAt, false)}`,
      '',
      plainMarkdown(point.content, 700),
      '',
    );
  }
  lines.push(
    '### 用一个问题检验一下',
    `不看原文，试着回答：**${chosen[0].title}最重要的 3 个关键词是什么？它们之间是什么关系？**`,
    '',
    '想看更多，可以打开「知识库」，或者直接去「抽问复习」让我出题。',
  );
  return lines.join('\n');
}

function studyQuizAnswer(ctx: ZomiContext): string {
  const questions = buildLocalQuiz(ctx.knowledge, 3);
  if (!questions.length) return studyWelcome(ctx);
  return [
    '### 先来三道抽问',
    ...questions.map(
      (question, index) =>
        `${index + 1}. **${question.prompt}**\n   <sub>${subjectMeta(question.subjectId).name} · ${question.knowledgeTitle}</sub>`,
    ),
    '',
    '先在心里或纸上回答，再去「抽问复习」逐题核对。没答出来的内容会自动进入错题簿。',
  ].join('\n');
}

function studyMistakesAnswer(ctx: ZomiContext): string {
  const pending = ctx.mistakes.filter((mistake) => !mistake.resolved);
  if (!pending.length) {
    return [
      '### 错题簿是空的',
      '这很好。你可以去「抽问复习」生成一组问题，没答出来的知识点会自动保存在这里。',
    ].join('\n');
  }
  const bySubject = new Map<string, number>();
  for (const mistake of pending) {
    const name = subjectMeta(mistake.subjectId).name;
    bySubject.set(name, (bySubject.get(name) ?? 0) + 1);
  }
  return [
    '### 待复习的错题',
    `目前有 **${pending.length} 条**没掌握，分布在：${[...bySubject.entries()]
      .map(([name, count]) => `${name} ${count} 条`)
      .join('、')}。`,
    '',
    ...pending.slice(0, 5).map((mistake) => `- **${mistake.question.slice(0, 100)}**`),
    '',
    '### 建议这样复习',
    '- 先只看题目，口述答案，再展开参考答案。',
    '- 连续两次答对后，再标记为“已掌握”。',
    '- 如果同一学科连续出现 3 条以上，回到「知识库」补齐对应知识点，而不是只背答案。',
  ].join('\n');
}

function studyPlan(ctx: ZomiContext): string {
  const counts = subjectCounts(ctx.knowledge);
  const pending = ctx.mistakes.filter((mistake) => !mistake.resolved);
  const subjectLine = SUBJECTS.filter((subject) => (counts[subject.id] ?? 0) > 0)
    .map((subject) => `${subject.name} ${counts[subject.id]} 条`)
    .join('、');
  return [
    '### 三天复习安排',
    `知识库：${ctx.knowledge.length} 条${subjectLine ? `（${subjectLine}）` : ''}；待复习错题：${pending.length} 条。`,
    '',
    '**第 1 天：整理**',
    '- 选一个最薄弱的学科，补 3 条知识点；每条只保留定义、条件和一个例子。',
    '- 把错题簿里同一学科的题放在一起，找出共同的知识漏洞。',
    '',
    '**第 2 天：抽问**',
    '- 在「抽问复习」选该学科，生成 5 道题。',
    '- 先口述，再看参考答案；没答出来的加入错题簿。',
    '',
    '**第 3 天：回炉**',
    '- 只复习错题簿中未掌握的内容，连续答对两次再标记已掌握。',
    '- 用 10 分钟把最容易混淆的两个概念讲给 Zomi 听。',
    '',
    '> 每天 30–45 分钟就够了，关键是把“看懂了”变成“说得出”。',
  ].join('\n');
}

function studyImageHelp(ctx: ZomiContext): string {
  const online =
    ctx.settings.aiEnabled &&
    (isBackendAiEndpoint(ctx.settings.aiEndpoint) || Boolean(ctx.settings.aiApiKey.trim()));
  return [
    '### 拍照整理与题目解析',
    online
      ? '在线 AI 已启用。点「拍照整理」上传笔记照片，我会整理成 Markdown 知识点；点「拍照解析题目」可以识别题目并给出分步解析。'
      : '当前是本地模式。图片识别需要配置 OpenAI 兼容的在线 AI；本地模式仍可以手动录入文字知识点、出题和复习。',
    '',
    '### 图片拍清楚的小技巧',
    '- 尽量正对纸面，避免反光和阴影。',
    '- 一道题一张图，题干、选项和图形都要完整。',
    '- 如果图片模糊，可以在图片下方补充关键文字，或在知识库里手动修正。',
    '',
    online ? '要现在打开拍照整理吗？' : '配置入口：设置 → Zomi 在线 AI。',
  ].join('\n');
}

function studyAttachmentAnswer(question: string, ctx: ZomiContext): string {
  const attachments = ctx.attachments;
  const names = attachments.map((material) => `《${material.name}》`).join('、');
  const textAttachments = attachments.filter((material) => material.text);
  const imageOnly = attachments.filter((material) => !material.text);
  if (!attachments.length) {
    return [
      '### 把资料变成可复习的知识点',
      '在 Zomi 输入框点击回形针，从资料库选择笔记、PDF 或文本文件；也可以直接拍照。',
      '我会优先提取可复习的要点，而不是复述整份文件。',
    ].join('\n');
  }
  const lines = [`### 关于 ${names}`];
  if (textAttachments.length) {
    const excerpt = normalizeMaterialText(textAttachments[0], 500);
    lines.push(
      '我先读到了这段内容：',
      '',
      `> ${excerpt}`,
      '',
      '**建议整理方式**：',
      '- 把定义、条件、公式和易错点分开写，别把整段话原样抄进知识库。',
      '- 每个知识点后面加一个自测问题，复习时先问再答。',
      '- 点「知识库 → 新建知识点」，把整理后的内容保存成 Markdown。',
    );
  }
  if (imageOnly.length) {
    lines.push(
      imageOnly.length
        ? '图片资料需要在线 AI 才能识别。配置后，我可以在对话里直接总结图片；也可以用「拍照整理」或「拍照解析题目」。'
        : '',
    );
  }
  if (!textAttachments.length && !imageOnly.length) {
    lines.push('这份资料暂时没有可读取的文字。你可以把关键内容打出来，或换一份文字版资料。');
  }
  return lines.filter(Boolean).join('\n');
}

function localStudyReply(question: string, ctx: ZomiContext): string {
  const q = question.trim();
  if (!ctx.knowledge.length && !ctx.mistakes.length && !ctx.attachments.length) {
    return studyWelcome(ctx);
  }
  if (!q) return studyOverview(ctx);
  if (ctx.attachments.length) return studyAttachmentAnswer(q, ctx);
  if (/(你好|hi|hello|嗨|在吗)/i.test(q) && q.length <= 12) return studyOverview(ctx);
  if (/(拍照|图片|照片|识别|解析题|解题)/.test(q)) return studyImageHelp(ctx);
  if (/(错题|没答出|未掌握|复习簿)/.test(q)) return studyMistakesAnswer(ctx);
  if (/(出题|抽问|考考|小测|提问)/.test(q)) return studyQuizAnswer(ctx);
  if (/(计划|安排|规划|复习|每天|时间表)/.test(q)) return studyPlan(ctx);
  if (/(总结|知识点|背诵|整理|笔记|重点|讲讲|解释)/.test(q)) {
    return studyKnowledgeAnswer(q, ctx);
  }
  const hits = findKnowledge(q, ctx);
  if (hits.length) return studyKnowledgeAnswer(q, ctx);
  return studyOverview(ctx);
}

export function localZomiReply(question: string, ctx: ZomiContext): string {
  if (ctx.settings.learningMode === 'study') return localStudyReply(question, ctx);

  const q = question.trim();
  if (!ctx.exams.length) return overview(ctx);
  if (!q) return overview(ctx);

  if (ctx.attachments.length && /(试卷|答题卡|资料|规范|标准|文件|图片|这道|这题|分析|错题|评分)/.test(q)) {
    return attachmentAnswer(q, ctx);
  }
  if (/(你好|hi|hello|嗨|在吗)/i.test(q) && q.length <= 12) {
    return overview(ctx);
  }
  if (/(优势|擅长|强项|好的学科|哪科好)/.test(q)) return strengthsAnswer(ctx);
  if (/(劣势|薄弱|短板|弱科|差|提升|提高|怎么学|怎么办|补)/.test(q)) {
    const subject = subjectSection(q, ctx);
    return subject ? `${subject}\n\n${weaknessesAnswer(ctx)}` : weaknessesAnswer(ctx);
  }
  if (/(排名|位次|名次)/.test(q)) return rankAnswer(ctx);
  if (/(趋势|对比|比较|进步|退步|变化|波动)/.test(q)) return trendAnswer(ctx);
  if (/(计划|安排|规划|复习|学习|每天|时间表)/.test(q)) return planAnswer(ctx);
  const subjectAnswer = subjectSection(q, ctx);
  if (subjectAnswer) return subjectAnswer;
  if (/(资料|试卷|答题卡|上传|文件)/.test(q)) return attachmentAnswer(q, ctx);
  if (/(总结|概述|分析|成绩|怎么样|如何)/.test(q)) {
    const analysis = latestAnalysis(ctx.exams, ctx.settings.selectedExamId);
    if (!analysis) return overview(ctx);
    return [
      ...buildLocalInsights(analysis).map((line) => `- ${line}`),
      '',
      '### 接下来可以做什么',
      `- 问我“${analysis.weaknesses[0]?.name ?? '薄弱学科'}怎么提升”。`,
      '- 上传最近一次试卷或答题卡，让我帮你复盘失分点。',
      '- 说“制定计划”，我会给出可执行的一周安排。',
    ].join('\n');
  }
  return overview(ctx);
}

export function buildWelcomePromptSuggestions(
  mode: LearningMode,
  exams: Exam[],
  knowledge: KnowledgePoint[],
): string[] {
  if (mode === 'study') {
    if (!knowledge.length) {
      return ['辅助学习怎么用？', '如何录入第一个知识点？', '拍照整理知识点怎么用？'];
    }
    return [
      '帮我梳理今天的背诵重点',
      '用三个问题考考我',
      '看看我的错题簿',
      '根据知识库制定三天复习计划',
    ];
  }
  if (!exams.length) {
    return ['MiLearn 怎么用？', '成绩分析能做什么？', '如何上传试卷？'];
  }
  return [
    '分析我最新的成绩',
    '我的薄弱学科怎么提升？',
    '帮我制定这周的学习计划',
    '对比最近几次考试的趋势',
  ];
}

export function describeAttachmentForPrompt(material: Material): string {
  const meta = subjectMeta('chinese');
  void meta;
  return `《${material.name}》（${material.category}，${num(material.size / 1024 / 1024, 1)} MB）`;
}
