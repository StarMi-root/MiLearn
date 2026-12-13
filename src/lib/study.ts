import { subjectMeta } from '../constants';
import type { KnowledgePoint, QuizQuestion, SubjectId } from '../types';
import { downloadBlob } from './files';
import { formatDate, uid } from './format';

const MARKDOWN_HEADING = /^#{1,6}\s+(.+)$/;

export function plainMarkdown(value: string, maxChars = 240): string {
  const text = value
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s*#{1,6}\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+[.、]\s+/gm, '')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars).trim()}…`;
}

export function firstMarkdownHeading(value: string): string | null {
  for (const line of value.split(/\r?\n/)) {
    const match = MARKDOWN_HEADING.exec(line.trim());
    if (match) return match[1].trim();
  }
  return null;
}

/** Remove a leading H1-H6 heading so the separate knowledge title is not duplicated. */
export function stripLeadingHeading(value: string): string {
  const normalized = value.replace(/\r\n/g, '\n').trimStart();
  if (!normalized) return '';
  const lines = normalized.split('\n');
  if (MARKDOWN_HEADING.test(lines[0].trim())) {
    return lines.slice(1).join('\n').trim();
  }
  return normalized;
}

export function sanitizeFilename(value: string): string {
  return (
    value
      .replace(/[\\/:*?"<>|]/g, '-')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80) || 'MiLearn-知识点'
  );
}

export function downloadMarkdown(filename: string, content: string): void {
  const name = filename.toLowerCase().endsWith('.md') ? filename : `${filename}.md`;
  downloadBlob(new Blob([content], { type: 'text/markdown;charset=utf-8' }), sanitizeFilename(name));
}

export function knowledgeAsMarkdown(point: KnowledgePoint): string {
  const header = `# ${point.title}`;
  const source =
    point.source === 'photo'
      ? '拍照整理'
      : point.source === 'import'
        ? '导入 Markdown'
        : point.source === 'library'
          ? '精选知识库'
          : '手动录入';
  const meta = [
    `- 学科：${subjectMeta(point.subjectId).name}`,
    `- 更新：${formatDate(point.updatedAt)}`,
    `- 来源：${source}`,
    ...(point.authorName ? [`- 作者：${point.authorName}`] : []),
  ].join('\n');
  return `${header}\n\n${meta}\n\n${point.content.trim()}\n`;
}

export function subjectKnowledgeAsMarkdown(
  subjectId: SubjectId,
  points: KnowledgePoint[],
): string {
  const subject = subjectMeta(subjectId);
  const sorted = [...points].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const header = [
    `# ${subject.name}知识点`,
    '',
    `> 由 MiLearn 导出 · ${formatDate(new Date())} · 共 ${sorted.length} 条`,
    '',
    '',
  ].join('\n');
  const body = sorted
    .map(
      (point) =>
        `## ${point.title}\n\n${
          point.authorName ? `> 作者：${point.authorName}\n\n` : ''
        }${point.content.trim()}\n\n<!-- 更新时间：${point.updatedAt} -->`,
    )
    .join('\n\n---\n\n');
  return `${header}${body}\n`;
}

export function downloadKnowledge(point: KnowledgePoint): void {
  downloadMarkdown(
    `${subjectMeta(point.subjectId).name}-${point.title}.md`,
    knowledgeAsMarkdown(point),
  );
}

export function downloadSubjectKnowledge(subjectId: SubjectId, points: KnowledgePoint[]): void {
  downloadMarkdown(
    `${subjectMeta(subjectId).name}-知识点.md`,
    subjectKnowledgeAsMarkdown(subjectId, points),
  );
}

interface KnowledgeSection {
  heading: string;
  body: string;
}

function splitKnowledgeSections(point: KnowledgePoint): KnowledgeSection[] {
  const lines = point.content.replace(/\r\n/g, '\n').split('\n');
  const sections: KnowledgeSection[] = [];
  let heading = '';
  let buffer: string[] = [];

  const flush = () => {
    const body = buffer.join('\n').trim();
    if (body || heading) {
      sections.push({ heading: heading || point.title, body: body || point.title });
    }
    buffer = [];
  };

  for (const line of lines) {
    const match = MARKDOWN_HEADING.exec(line.trim());
    if (match) {
      flush();
      heading = match[1].trim();
    } else {
      buffer.push(line);
    }
  }
  flush();

  if (!sections.length) {
    sections.push({ heading: point.title, body: point.content.trim() || point.title });
  }

  return sections
    .map((section) => ({
      heading: section.heading,
      body: section.body,
    }))
    .filter((section) => section.body.length > 0);
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function buildLocalQuiz(points: KnowledgePoint[], count = 5): QuizQuestion[] {
  const pool: Omit<QuizQuestion, 'id'>[] = [];
  for (const point of points) {
    for (const section of splitKnowledgeSections(point)) {
      const sameTitle = section.heading === point.title;
      const prompt = sameTitle
        ? `请用自己的话复述「${point.title}」的核心内容，至少写出 3 个关键词。`
        : `请说明「${point.title}」中“${section.heading}”的关键内容。`;
      const answer = section.body.trim().slice(0, 1600);
      if (!answer) continue;
      pool.push({
        knowledgePointId: point.id,
        knowledgeTitle: point.title,
        subjectId: point.subjectId,
        prompt,
        answer,
        explanation: sameTitle
          ? '对照原文检查是否覆盖了核心概念、条件和易错点。'
          : `参考「${point.title}」中的“${section.heading}”部分。`,
      });
    }
  }

  // If the knowledge base is small, create a second pass with synthesis questions.
  if (pool.length < count) {
    for (const point of points) {
      const answer = point.content.trim().slice(0, 1400);
      if (!answer) continue;
      pool.push({
        knowledgePointId: point.id,
        knowledgeTitle: point.title,
        subjectId: point.subjectId,
        prompt: `如果要在明天给别人讲清楚「${point.title}」，你会先讲哪三点？为什么？`,
        answer,
        explanation: '能用自己的语言组织并解释，说明已经理解，而不是只背下原句。',
      });
      if (pool.length >= count * 2) break;
    }
  }

  return shuffle(pool)
    .slice(0, Math.max(1, Math.min(count, 20)))
    .map((question) => ({ ...question, id: uid('quiz') }));
}

function sectionText(markdown: string, names: string[]): string {
  const joined = names.join('|');
  const regex = new RegExp(
    `(?:^|\\n)#{1,4}\\s*(?:${joined})(?:\\s*\\d+)?\\s*[:：]?\\s*\\n([\\s\\S]*?)(?=\\n#{1,4}\\s|$)`,
    'i',
  );
  return regex.exec(markdown)?.[1]?.trim() ?? '';
}

export function parseQuestionSolution(markdown: string): {
  question: string;
  answer: string;
  explanation?: string;
} {
  const question = sectionText(markdown, ['题目', '原题', '问题']);
  const answer = sectionText(markdown, ['标准答案', '参考答案', '答案', '解答']);
  const explanation = sectionText(markdown, ['解析', '讲解', '分析', '解题思路']);
  return {
    question: question || plainMarkdown(markdown, 500),
    answer: answer || markdown.trim(),
    explanation: explanation || undefined,
  };
}

export function subjectCounts(points: KnowledgePoint[]): Record<SubjectId, number> {
  const counts = {} as Record<SubjectId, number>;
  for (const point of points) {
    counts[point.subjectId] = (counts[point.subjectId] ?? 0) + 1;
  }
  return counts;
}
