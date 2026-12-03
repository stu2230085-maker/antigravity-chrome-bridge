import type {
  BatchStep,
  SavedWorkflow,
  SessionSummary,
  SnapshotElement,
  TraceEntry,
} from '@antigravity-bridge/protocol';

export const AUTH_TOKEN_STORAGE_KEY = 'agb_dashboard_auth_token';

export interface StatusResponse {
  connected: boolean;
  pendingCommands: number;
  uptime: number;
  sessionsCount: number;
  sessions: SessionSummary[];
}

export interface CommandExecutionResponse {
  success: boolean;
  id: string;
  result: Record<string, unknown>;
}

export interface WorkflowRunResponse {
  workflowId: string;
  success: boolean;
  completedSteps: number;
  totalSteps: number;
  durationMs: number;
  results: Array<{
    index: number;
    action: string;
    success: boolean;
    id?: string;
    durationMs: number;
    result?: Record<string, unknown>;
    error?: string;
  }>;
}

export function buildAuthHeaders(
  token?: string,
  extra: Record<string, string> = {},
): Record<string, string> {
  const headers: Record<string, string> = { ...extra };
  const trimmed = token?.trim();
  if (trimmed) {
    headers.Authorization = `Bearer ${trimmed}`;
  }
  return headers;
}

export function buildEventsUrl(baseUrl = '', token?: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const trimmed = token?.trim();
  if (!trimmed) {
    return `${cleanBase}/api/v2/events`;
  }
  return `${cleanBase}/api/v2/events?token=${encodeURIComponent(trimmed)}`;
}

export function loadStoredAuthToken(storage?: Pick<Storage, 'getItem'>): string {
  try {
    return storage?.getItem(AUTH_TOKEN_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveStoredAuthToken(token: string, storage?: Pick<Storage, 'setItem'>): void {
  try {
    storage?.setItem(AUTH_TOKEN_STORAGE_KEY, token.trim());
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function parseJsonParams(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  if (!trimmed) return {};
  const parsed: unknown = JSON.parse(trimmed);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('Params must be a JSON object');
  }
  return parsed as Record<string, unknown>;
}

export function parseWorkflowSteps(raw: string): BatchStep[] {
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('Workflow steps must be a non-empty JSON array');
  }
  return parsed.map((step, index) => {
    if (typeof step !== 'object' || step === null || Array.isArray(step)) {
      throw new Error(`Step #${index + 1} must be an object`);
    }
    const candidate = step as Record<string, unknown>;
    if (typeof candidate.action !== 'string' || candidate.action.trim().length === 0) {
      throw new Error(`Step #${index + 1} is missing a valid "action"`);
    }
    return {
      action: candidate.action.trim(),
      ...(typeof candidate.params === 'object' &&
      candidate.params !== null &&
      !Array.isArray(candidate.params)
        ? { params: candidate.params as Record<string, unknown> }
        : {}),
      ...(typeof candidate.delayMs === 'number' && Number.isFinite(candidate.delayMs)
        ? { delayMs: Math.max(0, Math.floor(candidate.delayMs)) }
        : {}),
    };
  });
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '0ms';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

export function formatUptime(connectedAt: number, now = Date.now()): string {
  const seconds = Math.max(0, Math.floor((now - connectedAt) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m`;
}

export function formatTraceTime(timestamp: number): string {
  const d = new Date(timestamp);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString([], { hour12: false });
}

export function extractImageDataUrl(result: Record<string, unknown> | undefined): string | null {
  if (!result) return null;
  const candidate = result.image ?? result.screenshot ?? result.dataUrl;
  if (typeof candidate !== 'string' || candidate.trim().length === 0) {
    return null;
  }
  const trimmed = candidate.trim();
  if (trimmed.startsWith('data:image/')) {
    return trimmed;
  }
  return `data:image/png;base64,${trimmed}`;
}

export function extractSnapshotElements(
  result: Record<string, unknown> | undefined,
): SnapshotElement[] {
  if (!result || !Array.isArray(result.elements)) {
    return [];
  }

  const out: SnapshotElement[] = [];
  for (const item of result.elements) {
    if (typeof item !== 'object' || item === null) continue;
    const el = item as Record<string, unknown>;
    if (typeof el.ref !== 'string') continue;
    out.push({
      ref: el.ref,
      role: typeof el.role === 'string' ? el.role : 'element',
      tagName: typeof el.tagName === 'string' ? el.tagName : 'div',
      label: typeof el.label === 'string' ? el.label : '',
      text: typeof el.text === 'string' ? el.text : '',
      visible: typeof el.visible === 'boolean' ? el.visible : true,
      rect:
        typeof el.rect === 'object' && el.rect !== null
          ? (el.rect as SnapshotElement['rect'])
          : { x: 0, y: 0, width: 0, height: 0 },
      ...(typeof el.value === 'string' ? { value: el.value } : {}),
      ...(typeof el.placeholder === 'string' ? { placeholder: el.placeholder } : {}),
      ...(typeof el.href === 'string' ? { href: el.href } : {}),
    });
  }
  return out;
}

export function filterSnapshotElements(
  elements: SnapshotElement[],
  query: string,
): SnapshotElement[] {
  const q = query.trim().toLowerCase();
  if (!q) return elements;
  return elements.filter((el) => {
    const haystack =
      `${el.ref} ${el.role} ${el.tagName} ${el.label} ${el.text} ${el.placeholder ?? ''} ${el.href ?? ''}`.toLowerCase();
    return haystack.includes(q);
  });
}

export type TraceStatusFilter = 'all' | 'ok' | 'err';

export function filterTraces(
  traces: TraceEntry[],
  query: string,
  statusFilter: TraceStatusFilter = 'all',
): TraceEntry[] {
  const q = query.trim().toLowerCase();
  return traces.filter((trace) => {
    if (statusFilter === 'ok' && !trace.success) return false;
    if (statusFilter === 'err' && trace.success) return false;
    if (!q) return true;
    const haystack = `${trace.action} ${trace.sessionId} ${trace.error ?? ''}`.toLowerCase();
    return haystack.includes(q);
  });
}

export const COMMAND_PARAM_TEMPLATES: Record<string, string> = {
  get_url: '{}',
  navigate: '{"url": "https://example.com"}',
  snapshot: '{"interactiveOnly": true, "markOverlay": true}',
  click: '{"ref": "@e1"}',
  type: '{"ref": "@e1", "text": "hello"}',
  screenshot: '{"fullPage": false}',
  evaluate: '{"code": "document.title"}',
  wait_for: '{"selector": "body", "timeout": 5000}',
  scroll: '{"direction": "down", "amount": 500}',
  press_key: '{"key": "Enter"}',
  hover: '{"ref": "@e1"}',
  select: '{"ref": "@e1", "value": ""}',
  get_console_logs: '{}',
  get_network_logs: '{}',
  clear_marks: '{}',
};

export interface TraceStats {
  total: number;
  successCount: number;
  errorCount: number;
  successRate: number;
  avgDurationMs: number;
  p95DurationMs: number;
}

export function computeTraceStats(traces: TraceEntry[]): TraceStats {
  const total = traces.length;
  if (total === 0) {
    return {
      total: 0,
      successCount: 0,
      errorCount: 0,
      successRate: 100,
      avgDurationMs: 0,
      p95DurationMs: 0,
    };
  }

  let successCount = 0;
  let durationSum = 0;
  const durations = new Float64Array(total);
  let validCount = 0;

  for (let i = 0; i < total; i++) {
    const t = traces[i];
    if (!t) continue;
    if (t.success) successCount++;
    const d = Number.isFinite(t.durationMs) && t.durationMs >= 0 ? t.durationMs : 0;
    durationSum += d;
    durations[validCount++] = d;
  }

  const sortedDurations = validCount === total ? durations : durations.subarray(0, validCount);
  sortedDurations.sort();
  const effectiveTotal = validCount || 1;
  const p95Index = Math.min(effectiveTotal - 1, Math.floor(effectiveTotal * 0.95));

  return {
    total: validCount,
    successCount,
    errorCount: validCount - successCount,
    successRate: Math.round((successCount / effectiveTotal) * 100),
    avgDurationMs: Math.round(durationSum / effectiveTotal),
    p95DurationMs: Math.round(sortedDurations[p95Index] ?? 0),
  };
}

export interface CommandHistoryItem {
  action: string;
  paramsJson: string;
}

export function pushCommandHistory(
  history: CommandHistoryItem[],
  next: CommandHistoryItem,
  maxSize = 6,
): CommandHistoryItem[] {
  const filtered = history.filter(
    (item) => !(item.action === next.action && item.paramsJson === next.paramsJson),
  );
  return [next, ...filtered].slice(0, maxSize);
}

export function prependTrace(traces: TraceEntry[], next: TraceEntry, maxSize = 100): TraceEntry[] {
  const filtered = traces.filter((t) => t.id !== next.id);
  return [next, ...filtered].slice(0, maxSize);
}

export class DashboardApiClient {
  constructor(
    private readonly baseUrl = '',
    private readonly getToken: () => string = () => '',
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  private async requestJson<T>(path: string, init: RequestInit = {}): Promise<T> {
    const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
      ...init,
      headers: buildAuthHeaders(this.getToken(), {
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init.headers as Record<string, string> | undefined),
      }),
    });

    const text = await res.text();
    let data: Record<string, unknown> = {};
    let isJson = true;
    if (text) {
      try {
        data = JSON.parse(text) as Record<string, unknown>;
      } catch {
        isJson = false;
      }
    }
    if (!res.ok) {
      const msg = typeof data.error === 'string' ? data.error : `HTTP ${res.status}`;
      throw new Error(msg);
    }
    if (!isJson) {
      throw new Error(`Expected JSON response from ${path} (HTTP ${res.status})`);
    }
    return data as T;
  }

  getStatus(): Promise<StatusResponse> {
    return this.requestJson<StatusResponse>('/status');
  }

  getTraces(limit = 50): Promise<{ traces: TraceEntry[]; count: number }> {
    return this.requestJson<{ traces: TraceEntry[]; count: number }>(
      `/api/v2/traces?limit=${limit}`,
    );
  }

  runCommand(
    action: string,
    params: Record<string, unknown> = {},
    sessionId?: string,
  ): Promise<CommandExecutionResponse> {
    return this.requestJson<CommandExecutionResponse>('/command', {
      method: 'POST',
      body: JSON.stringify({
        action,
        params,
        ...(sessionId ? { sessionId } : {}),
      }),
    });
  }

  listWorkflows(): Promise<{ workflows: SavedWorkflow[] }> {
    return this.requestJson<{ workflows: SavedWorkflow[] }>('/api/v2/workflows');
  }

  saveWorkflow(payload: {
    id?: string;
    name: string;
    description?: string;
    steps: BatchStep[];
  }): Promise<{ workflow: SavedWorkflow }> {
    return this.requestJson<{ workflow: SavedWorkflow }>('/api/v2/workflows', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  deleteWorkflow(id: string): Promise<{ deleted: boolean }> {
    return this.requestJson<{ deleted: boolean }>(`/api/v2/workflows/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  }

  runWorkflow(
    id: string,
    options: { sessionId?: string; stopOnError?: boolean } = {},
  ): Promise<WorkflowRunResponse> {
    return this.requestJson<WorkflowRunResponse>(
      `/api/v2/workflows/${encodeURIComponent(id)}/run`,
      {
        method: 'POST',
        body: JSON.stringify(options),
      },
    );
  }
}
