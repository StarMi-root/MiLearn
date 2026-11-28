import { SUBJECTS, subjectMeta } from '../constants';
import type { Exam, Material, Settings } from '../types';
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

export interface ZomiContext {
  exams: Exam[];
  materials: Material[];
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
  const { exams, materials, settings } = ctx;
  const selected = getExamById(exams, settings.selectedExamId) ?? sortExams(exams).at(-1) ?? null;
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
    getExamById(ctx.exams, ctx.settings.selectedExamId) ?? sortExams(ctx.exams).at(-1) ?? null;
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
    .at(-1);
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
    getExamById(ctx.exams, ctx.settings.selectedExamId) ?? sortExams(ctx.exams).at(-1) ?? null;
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

export function localZomiReply(question: string, ctx: ZomiContext): string {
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

export function buildWelcomePromptSuggestions(exams: Exam[]): string[] {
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
