import type {
  ChatMessage,
  KnowledgePoint,
  Material,
  QuizQuestion,
  Settings,
  StudyMistake,
  SubjectId,
} from '../types';
import {
  buildDataContextForMaterials,
  buildAiSystemPrompt,
  type ZomiContext,
} from './zomi';
import { imageToDataUrl, isImageFile } from './files';
import { firstMarkdownHeading, plainMarkdown } from './study';
import { isBackendAiEndpoint, subjectMeta } from '../constants';
import { apiUrl } from './api';
import { uid } from './format';

interface OnlineReplyParams {
  settings: Settings;
  exams: ZomiContext['exams'];
  materials: ZomiContext['materials'];
  knowledge: KnowledgePoint[];
  mistakes: StudyMistake[];
  attachments: Material[];
  question: string;
  history: ChatMessage[];
}

function normalizeEndpoint(endpoint: string): string {
  const trimmed = endpoint.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/\/chat\/completions$/i.test(trimmed)) return trimmed;
  if (/\/v1$/i.test(trimmed)) return `${trimmed}/chat/completions`;
  return trimmed;
}

interface ChatContentPart {
  type: 'text' | 'image_url';
  text?: string;
  image_url?: { url: string; detail?: string };
}

interface ApiMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | ChatContentPart[];
}

function extractContent(payload: unknown): string {
  const data = payload as {
    choices?: { message?: { content?: string | { type?: string; text?: string }[] } }[];
    error?: { message?: string };
  };
  if (data?.error?.message) throw new Error(data.error.message);
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === 'string' ? part : part?.text ?? ''))
      .join('')
      .trim();
  }
  return '';
}

async function callChat(
  settings: Settings,
  messages: ApiMessage[],
  options: { maxTokens?: number; timeoutMs?: number } = {},
): Promise<string> {
  const backend = isBackendAiEndpoint(settings.aiEndpoint);
  const normalized = normalizeEndpoint(settings.aiEndpoint);
  const endpoint = backend ? apiUrl(normalized) : normalized;
  if (!endpoint) throw new Error('尚未填写 API 接口地址');
  if (!backend && !settings.aiApiKey.trim()) throw new Error('尚未填写 API Key');
  if (!settings.aiModel.trim()) throw new Error('尚未填写模型名称');

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), options.timeoutMs ?? 75_000);
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    // The backend adds provider credentials server-side. Never send a fake
    // client key/header for the built-in endpoint.
    if (!backend) headers.Authorization = `Bearer ${settings.aiApiKey.trim()}`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      credentials: backend ? 'include' : 'same-origin',
      body: JSON.stringify({
        model: settings.aiModel.trim(),
        messages,
        temperature: 0.6,
        max_tokens: options.maxTokens ?? 1400,
        stream: false,
      }),
      signal: controller.signal,
    });
    const text = await response.text();
    let payload: unknown = null;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      // Non-JSON response, handled below.
    }
    if (!response.ok) {
      if (response.status === 401 && backend) {
        throw new Error('请先在设置中登录账号，再使用默认 AI。');
      }
      if (response.status === 404 && backend) {
        throw new Error('当前部署没有连接 MiLearn 后端，无法使用默认 AI。');
      }
      const message =
        (payload as { error?: { message?: string } } | null)?.error?.message ??
        text.slice(0, 300) ??
        response.statusText;
      throw new Error(`接口返回 ${response.status}：${message || '请求失败'}`);
    }
    const content = extractContent(payload);
    if (!content) throw new Error('接口返回了空内容');
    return content;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new Error('请求超时，请检查网络或接口地址');
    }
    if (error instanceof TypeError) {
      throw new Error('无法连接接口（可能是网络问题或浏览器跨域限制）');
    }
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
}

export async function requestOnlineZomi(params: OnlineReplyParams): Promise<string> {
  const { settings, exams, materials, knowledge, mistakes, attachments, question, history } = params;
  const ctx: ZomiContext = {
    exams,
    materials,
    knowledge,
    mistakes,
    settings,
    attachments,
  };
  const systemPrompt = buildAiSystemPrompt(ctx);
  const contextText = buildDataContextForMaterials(
    ctx,
    attachments.map((m) => m.id),
  );

  const textSections = [question.trim()];
  if (attachments.length) {
    textSections.push(
      `\n用户本次附带的资料：${attachments.map((m) => `《${m.name}》`).join('、')}。`,
    );
    if (contextText) {
      textSections.push(`\n资料中可读取的文字内容（截断）：\n${contextText}`);
    }
  }

  const imageMaterials = attachments.filter((m) => isImageFile(m.mimeType, m.name)).slice(0, 3);
  const userContent: string | ChatContentPart[] = imageMaterials.length
    ? [
        { type: 'text', text: textSections.join('\n') },
        ...(await Promise.all(
          imageMaterials.map(async (m) => ({
            type: 'image_url' as const,
            image_url: { url: await imageToDataUrl(m.blob, 1600, 0.85), detail: 'auto' },
          })),
        )),
      ]
    : textSections.join('\n');

  const apiMessages: ApiMessage[] = [{ role: 'system', content: systemPrompt }];
  const recentHistory = history
    .filter((m) => !m.error && m.content.trim())
    .slice(-10);
  for (const message of recentHistory) {
    apiMessages.push({ role: message.role, content: message.content.slice(0, 6000) });
  }
  apiMessages.push({ role: 'user', content: userContent });

  return callChat(settings, apiMessages);
}

export async function testAiConnection(settings: Settings): Promise<string> {
  const content = await callChat(
    settings,
    [
      {
        role: 'system',
        content: '你是一个接口连通性测试助手。',
      },
      {
        role: 'user',
        content: '请只回复四个字：连接成功。',
      },
    ],
    { maxTokens: 20, timeoutMs: 30_000 },
  );
  return content.slice(0, 100);
}

async function imageChat(
  settings: Settings,
  images: Blob[],
  system: string,
  user: string,
  maxTokens = 2200,
): Promise<string> {
  const dataUrls = await Promise.all(
    images.slice(0, 6).map((image) => imageToDataUrl(image, 1800, 0.86)),
  );
  return callChat(
    settings,
    [
      { role: 'system', content: system },
      {
        role: 'user',
        content: [
          { type: 'text', text: user },
          ...dataUrls.map((url) => ({
            type: 'image_url' as const,
            image_url: { url, detail: 'high' as const },
          })),
        ],
      },
    ],
    { maxTokens, timeoutMs: 90_000 },
  );
}

export async function requestKnowledgeFromImage(
  settings: Settings,
  images: Blob[],
  subjectId: SubjectId,
  instructions = '',
): Promise<string> {
  const subject = subjectMeta(subjectId).name;
  const extra = instructions.trim().slice(0, 1200);
  const imageLine =
    images.length > 1
      ? `请识别以下 ${images.length} 张${subject}图片，把它们整理成可以直接保存成 .md 的知识点。`
      : `请识别这张${subject}图片，把它整理成可以直接保存成 .md 的知识点。`;
  const requirements = [
    imageLine,
    '输出要求：',
    '1. 只输出 Markdown 正文，不要用代码围栏。',
    '2. 第一行用一级标题概括主题，例如「# 二次函数的图像与性质」。',
    '3. 用二级标题分成「核心概念」「必背要点」「易错点」「自测问题」。',
    '4. 必背要点用短列表，保留公式、定义、条件和关键词；公式用 Markdown 或纯文本写清楚。',
    '5. 如果图片模糊、被裁切或信息不足，在开头用引用块明确说明，不要猜测。',
    '6. 多张图片内容重复时合并去重；内容属于不同主题时按主题分节整理。',
    '7. 总长度控制在 1200 字以内。',
  ];
  if (extra) {
    requirements.push(
      '',
      '用户额外要求（在不编造图片内容的前提下优先满足）：',
      extra,
    );
  }
  return imageChat(
    settings,
    images,
    '你是擅长把课堂笔记、课本和板书照片整理成可背诵 Markdown 的知识点助手。你必须只基于图片中真实可见的内容整理，不能编造。',
    requirements.join('\n'),
    2600,
  );
}

export async function requestQuestionFromImage(
  settings: Settings,
  image: Blob,
  subjectId: SubjectId,
): Promise<string> {
  const subject = subjectMeta(subjectId).name;
  return imageChat(
    settings,
    [image],
    '你是耐心、严谨的中文解题老师。请先识别图片中的题目，再给出可检查的解题过程。不要编造图片中不存在的条件。',
    [
      `请解析这张${subject}题目照片，并按下面的 Markdown 结构输出：`,
      '## 题目',
      '（尽量完整转写题干、选项、已知条件和图形信息；看不清的地方标注「图片不清晰」。）',
      '## 解析',
      '（分步骤说明思路，关键公式和计算过程要写清楚。）',
      '## 答案',
      '（给出最终答案或结论。）',
      '如果图片中有多道题，请按「## 题目 1」「## 题目 2」分别整理，每题都附解析和答案。',
      '总长度控制在 1800 字以内。',
    ].join('\n'),
    2600,
  );
}

function parseQuestionArray(raw: string): unknown[] {
  let text = raw.trim();
  text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  const start = text.indexOf('[');
  const end = text.lastIndexOf(']');
  if (start >= 0 && end > start) text = text.slice(start, end + 1);
  const parsed: unknown = JSON.parse(text);
  if (Array.isArray(parsed)) return parsed;
  if (
    parsed &&
    typeof parsed === 'object' &&
    'questions' in parsed &&
    Array.isArray((parsed as { questions?: unknown }).questions)
  ) {
    return (parsed as { questions: unknown[] }).questions;
  }
  throw new Error('AI 返回的题目格式无法识别');
}

export async function requestQuizQuestions(
  settings: Settings,
  points: KnowledgePoint[],
  count: number,
): Promise<QuizQuestion[]> {
  const material = points
    .slice(0, 12)
    .map(
      (point) =>
        `【知识点ID：${point.id}】${subjectMeta(point.subjectId).name} / ${point.title}\n${point.content.slice(0, 1800)}`,
    )
    .join('\n\n---\n\n');

  const raw = await callChat(
    settings,
    [
      {
        role: 'system',
        content:
          '你是严谨的抽问出题器。你只根据用户提供的知识点出题，不编造知识点之外的事实。答案必须能从材料中核对。',
      },
      {
        role: 'user',
        content: [
          `请根据下面的知识点生成 ${Math.max(1, Math.min(12, count))} 道简短问答题，覆盖不同知识点。`,
          '只输出 JSON 数组，不要 Markdown 代码围栏，不要解释。每个元素格式：',
          '{"knowledgePointId":"材料中的知识点ID","prompt":"问题","answer":"参考答案","explanation":"核对要点"}',
          '要求：问题具体、可回答；不要出选择题；不要问“是否记得”这类空泛问题。',
          '',
          material,
        ].join('\n'),
      },
    ],
    { maxTokens: 2600, timeoutMs: 90_000 },
  );

  const rows = parseQuestionArray(raw);
  const byId = new Map(points.map((point) => [point.id, point]));
  const questions: QuizQuestion[] = [];
  for (const [index, row] of rows.entries()) {
    if (!row || typeof row !== 'object') continue;
    const item = row as Record<string, unknown>;
    const requestedId = typeof item.knowledgePointId === 'string' ? item.knowledgePointId : '';
    const point = byId.get(requestedId) ?? points[index % points.length];
    if (!point) continue;
    const prompt = typeof item.prompt === 'string' ? item.prompt.trim() : '';
    const answer = typeof item.answer === 'string' ? item.answer.trim() : '';
    if (!prompt || !answer) continue;
    questions.push({
      id: uid('quiz'),
      knowledgePointId: point.id,
      knowledgeTitle: point.title,
      subjectId: point.subjectId,
      prompt,
      answer,
      explanation:
        typeof item.explanation === 'string'
          ? item.explanation.trim()
          : `对照「${point.title}」检查答案。`,
    });
    if (questions.length >= count) break;
  }
  if (!questions.length) throw new Error('AI 没有返回可用题目');
  return questions;
}

export function isOnlineAiReady(settings: Settings, hasAccount = false): boolean {
  const backend = isBackendAiEndpoint(settings.aiEndpoint);
  return Boolean(
    settings.aiEnabled &&
      settings.aiEndpoint.trim() &&
      settings.aiModel.trim() &&
      (backend ? hasAccount : settings.aiApiKey.trim()),
  );
}

export function solutionTitle(markdown: string, fallback = '拍照解析题目'): string {
  return firstMarkdownHeading(markdown) || plainMarkdown(markdown, 28) || fallback;
}