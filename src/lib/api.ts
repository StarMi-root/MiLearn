export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  createdAt: string;
}

export type EmailCodePurpose = 'register' | 'reset';

export interface EmailCodeResponse {
  expiresIn: number;
  cooldown: number;
}

export interface CloudDataResponse {
  snapshot: unknown | null;
  revision: number;
  updatedAt: string | null;
}

export interface CloudFileInfo {
  id: string;
  size: number;
  updatedAt: string;
}

export interface CloudWriteResponse {
  revision: number;
  updatedAt: string;
}

export interface LibraryKnowledgeItem {
  id: string;
  subjectId: string;
  title: string;
  content: string;
  source: string;
  qualityScore: number;
  authors: string[];
  createdAt: string;
  updatedAt: string;
}

export interface LibraryListResponse {
  items: LibraryKnowledgeItem[];
  total: number;
}

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, message: string, code = 'request_error') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

const API_BASE = String(import.meta.env.VITE_API_BASE_URL || '')
  .trim()
  .replace(/\/+$/, '');

/** Resolve a backend path, optionally against a separate API origin. */
export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return API_BASE ? `${API_BASE}${normalized}` : normalized;
}

async function parseResponse(response: Response): Promise<unknown> {
  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }
  if (!response.ok) {
    const message =
      (payload as { error?: { message?: string } } | null)?.error?.message ||
      text.slice(0, 240).trim() ||
      (response.status === 404 ? '后端接口未启用或地址不正确' : `请求失败（${response.status}）`);
    const code =
      (payload as { error?: { code?: string } } | null)?.error?.code || 'request_error';
    throw new ApiError(response.status, message, code);
  }
  const contentType = String(response.headers.get('content-type') || '');
  if (contentType.includes('text/html') || (text.trim() && payload === null)) {
    throw new ApiError(
      502,
      '后端接口返回了网页而不是 JSON；当前部署可能没有连接 MiLearn 后端',
      'invalid_backend_response',
    );
  }
  return payload;
}

async function request(path: string, init: RequestInit = {}): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(apiUrl(path), {
      ...init,
      credentials: 'include',
      cache: 'no-store',
      headers: {
        ...(init.body && !(init.body instanceof Blob) ? { 'Content-Type': 'application/json' } : {}),
        ...(init.headers || {}),
      },
    });
  } catch {
    throw new ApiError(
      0,
      API_BASE
        ? '无法连接后端，请检查 VITE_API_BASE_URL 和服务器状态'
        : '无法连接后端，请确认服务已启动',
      'network_error',
    );
  }
  return parseResponse(response);
}

export const authApi = {
  async me(): Promise<AuthUser | null> {
    try {
      const payload = (await request('/api/auth/me')) as { user?: AuthUser } | null;
      return payload?.user ?? null;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return null;
      throw error;
    }
  },

  async sendEmailCode(email: string, purpose: EmailCodePurpose): Promise<EmailCodeResponse> {
    const payload = (await request('/api/auth/email-code', {
      method: 'POST',
      body: JSON.stringify({ email, purpose }),
    })) as Partial<EmailCodeResponse> | null;
    return {
      expiresIn: Number(payload?.expiresIn || 600),
      cooldown: Number(payload?.cooldown || 60),
    };
  },

  async register(
    email: string,
    password: string,
    displayName: string,
    code: string,
  ): Promise<AuthUser> {
    const payload = (await request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password, displayName, code }),
    })) as { user: AuthUser };
    return payload.user;
  },

  async login(email: string, password: string): Promise<AuthUser> {
    const payload = (await request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    })) as { user: AuthUser };
    return payload.user;
  },

  async resetPassword(email: string, code: string, password: string): Promise<AuthUser> {
    const payload = (await request('/api/auth/password-reset', {
      method: 'POST',
      body: JSON.stringify({ email, code, password }),
    })) as { user: AuthUser };
    return payload.user;
  },

  async logout(): Promise<void> {
    try {
      await request('/api/auth/logout', { method: 'POST', body: '{}' });
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) throw error;
    }
  },
};

export const cloudApi = {
  async read(): Promise<CloudDataResponse> {
    const payload = (await request('/api/data')) as Partial<CloudDataResponse> | null;
    return {
      snapshot: payload?.snapshot ?? null,
      revision: Number(payload?.revision || 0),
      updatedAt: typeof payload?.updatedAt === 'string' ? payload.updatedAt : null,
    };
  },

  async write(snapshot: unknown): Promise<CloudWriteResponse> {
    const payload = (await request('/api/data', {
      method: 'PUT',
      body: JSON.stringify({ snapshot }),
    })) as Partial<CloudWriteResponse> | null;
    return {
      revision: Number(payload?.revision || 0),
      updatedAt: typeof payload?.updatedAt === 'string' ? payload.updatedAt : new Date().toISOString(),
    };
  },

  async listFiles(): Promise<CloudFileInfo[]> {
    const payload = (await request('/api/files')) as { files?: CloudFileInfo[] } | null;
    return Array.isArray(payload?.files) ? payload.files : [];
  },

  async uploadFile(id: string, blob: Blob): Promise<CloudFileInfo> {
    const payload = (await request(`/api/files/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: blob,
      headers: { 'Content-Type': 'application/octet-stream' },
    })) as Partial<CloudFileInfo> | null;
    return {
      id,
      size: Number(payload?.size || blob.size),
      updatedAt:
        typeof payload?.updatedAt === 'string' ? payload.updatedAt : new Date().toISOString(),
    };
  },

  async downloadFile(id: string, mimeType = 'application/octet-stream'): Promise<Blob> {
    let response: Response;
    try {
      response = await fetch(apiUrl(`/api/files/${encodeURIComponent(id)}`), {
        credentials: 'include',
        cache: 'no-store',
      });
    } catch {
      throw new ApiError(0, '无法连接云端资料文件', 'network_error');
    }
    if (!response.ok) {
      await parseResponse(response);
      throw new ApiError(response.status, '云端资料文件读取失败', 'file_error');
    }
    return new Blob([await response.arrayBuffer()], { type: mimeType });
  },

  async deleteFile(id: string): Promise<void> {
    await request(`/api/files/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
};

export const libraryApi = {
  async list(): Promise<LibraryListResponse> {
    const payload = (await request('/api/library?limit=500')) as
      | { items?: Partial<LibraryKnowledgeItem>[]; total?: number }
      | null;
    const items = Array.isArray(payload?.items)
      ? payload.items
          .filter(
            (item): item is Partial<LibraryKnowledgeItem> & { id: string; title: string } =>
              Boolean(item && typeof item.id === 'string' && typeof item.title === 'string'),
          )
          .map((item) => ({
            id: item.id,
            subjectId: typeof item.subjectId === 'string' ? item.subjectId : '',
            title: item.title,
            content: typeof item.content === 'string' ? item.content : '',
            source: typeof item.source === 'string' ? item.source : 'manual',
            qualityScore: Number(item.qualityScore || 0),
            authors: Array.isArray(item.authors)
              ? item.authors.filter((name): name is string => typeof name === 'string' && Boolean(name.trim()))
              : [],
            createdAt: typeof item.createdAt === 'string' ? item.createdAt : '',
            updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : '',
          }))
      : [];
    return {
      items,
      total: Number.isFinite(Number(payload?.total)) ? Number(payload?.total) : items.length,
    };
  },
};
