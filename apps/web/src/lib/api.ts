import type { DocumentStatus, DocumentType, ISODate, ReminderPlanItem } from '@renewly/core';

/** In development Vite proxies /api; in production VITE_API_URL points at the deployed API. */
const BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '') + '/api';
const TOKEN_KEY = 'renewly.token';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export const tokenStore = {
  get(): string | null {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set(token: string | null) {
    try {
      if (token) localStorage.setItem(TOKEN_KEY, token);
      else localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* storage unavailable (private mode): the session lasts for this tab only */
    }
  },
};

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  const token = tokenStore.get();
  if (token) headers.authorization = `Bearer ${token}`;
  let payload: BodyInit | undefined;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) {
    headers['content-type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, { method, headers, ...(payload !== undefined ? { body: payload } : {}) });
  } catch {
    throw new ApiError(0, "Can't reach the server. Check your connection and try again.");
  }
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) {
    if (res.status === 401) tokenStore.set(null);
    throw new ApiError(res.status, data.error ?? `Request failed (${res.status})`);
  }
  return data as T;
}

export interface Doc {
  id: string;
  type: DocumentType;
  typeLabel: string;
  holderName: string;
  expiresOn: ISODate;
  graceDays: number | null;
  graceDayOptions: number[];
  maskedNumber: string | null;
  source: 'scan' | 'manual';
  addedOn: ISODate;
  recipients: string[];
  reminderOffsets: number[];
  notes: string | null;
  status: DocumentStatus;
  fine: { summary: string | null; sourceUrl: string | null; sourceLabel: string | null };
}

export interface Me {
  user: { name: string; email: string | null };
  company: { name: string; isDemo: boolean; demoExpiresAt: string | null };
  today: ISODate;
  features: { email: boolean; realOcr: boolean };
}

export interface Dashboard {
  today: ISODate;
  counts: Record<DocumentStatus['band'], number>;
  attention: Doc[];
  total: number;
}

export interface HistoryItem {
  kind: string;
  detail: string;
  at: string;
}

export interface ScanResult {
  provider: string;
  suggestion: { date: ISODate; raw: string; confidence: number } | null;
  candidates: { date: ISODate; raw: string; confidence: number }[];
}

export interface NewDocument {
  type: DocumentType;
  holderName: string;
  expiresOn: string;
  graceDays?: number | null;
  documentNumber?: string;
  source: 'scan' | 'manual';
  recipients?: string[];
}

export const api = {
  signup: (b: { name: string; companyName: string; email: string; password: string }) => request<{ token: string }>('POST', '/auth/signup', b),
  login: (b: { email: string; password: string }) => request<{ token: string }>('POST', '/auth/login', b),
  demo: () => request<{ token: string }>('POST', '/demo'),
  me: () => request<Me>('GET', '/me'),
  dashboard: () => request<Dashboard>('GET', '/dashboard'),
  documents: () => request<{ documents: Doc[]; today: ISODate }>('GET', '/documents'),
  document: (id: string) => request<{ document: Doc; reminders: ReminderPlanItem[]; history: HistoryItem[] }>('GET', `/documents/${encodeURIComponent(id)}`),
  createDocument: (b: NewDocument) => request<{ document: Doc }>('POST', '/documents', b),
  updateDocument: (id: string, b: Partial<Pick<Doc, 'holderName' | 'expiresOn' | 'graceDays' | 'recipients' | 'reminderOffsets'>>) =>
    request<{ document: Doc }>('PATCH', `/documents/${encodeURIComponent(id)}`, b),
  renewDocument: (id: string, newExpiresOn: string) => request<{ document: Doc }>('POST', `/documents/${encodeURIComponent(id)}/renew`, { newExpiresOn }),
  deleteDocument: (id: string) => request<void>('DELETE', `/documents/${encodeURIComponent(id)}`),
  scan: (file: File) => {
    const form = new FormData();
    form.set('file', file);
    return request<ScanResult>('POST', '/scan', form);
  },
};
