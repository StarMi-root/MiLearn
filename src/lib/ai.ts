import type { ChatMessage, Material, Settings } from '../types';
import { buildDataContextForMaterials, buildAiSystemPrompt, type ZomiContext } from './zomi';
import { imageToDataUrl, isImageFile } from './files';

interface OnlineReplyParams {
  settings: Settings;
  exams: ZomiContext['exams'];
  materials: ZomiContext['materials'];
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
  const endpoint = normalizeEndpoint(settings.aiEndpoint);
  if (!endpoint) throw new Error('尚未填写 API 接口地址');
  if (!settings.aiApiKey.trim()) throw new Error('尚未填写 API Key');
  if (!settings.aiModel.trim()) throw new Error('尚未填写模型名称');

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), options.timeoutMs ?? 75_000);
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-MiLearn-Secret': 'milearn-secret-2024',
        Authorization: `Bearer ${settings.aiApiKey.trim()}`,
      },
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
  const { settings, exams, materials, attachments, question, history } = params;
  const ctx: ZomiContext = {
    exams,
    materials,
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
