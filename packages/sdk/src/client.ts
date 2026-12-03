import {
  type BatchResponse,
  type BatchStep,
  type ConsoleLogEntry,
  type ConsoleLogLevel,
  DEFAULT_COMMAND_TIMEOUT_MS,
  DEFAULT_HOST,
  DEFAULT_HTTP_PORT,
  type ExecutionEngine,
  type KeyModifier,
  type NetworkLogEntry,
  type SavedWorkflow,
  type SessionSummary,
  type SnapshotElement,
  type TraceEntry,
  type WorkflowRunRequest,
  type WorkflowUpsertInput,
} from '@antigravity-bridge/protocol';

export interface AntigravityBridgeClientOptions {
  baseUrl?: string;
  sessionId?: string;
  authToken?: string;
  timeoutMs?: number;
  retries?: number;
  fetch?: typeof globalThis.fetch;
}

export interface CommandCallOptions {
  tabId?: number;
  sessionId?: string;
}

export interface HealthResult {
  status: string;
  timestamp: number;
}

export interface StatusResult {
  connected: boolean;
  pendingCommands: number;
  uptime: number;
  sessionsCount: number;
  sessions: SessionSummary[];
}

export interface SessionsResult {
  sessions: SessionSummary[];
  count: number;
}

export interface TracesResult {
  traces: TraceEntry[];
  count: number;
}

export interface SnapshotResult {
  success: boolean;
  tabId: number;
  url: string;
  title: string;
  count: number;
  elements: SnapshotElement[];
  overlayRendered?: boolean;
  image?: string;
  [key: string]: unknown;
}

export interface ScreenshotResult {
  success: boolean;
  image: string;
  tabId: number;
  engine?: string;
  [key: string]: unknown;
}

export interface TabInfo {
  id?: number;
  url?: string;
  title?: string;
  active?: boolean;
  inGroup?: boolean;
  status?: string;
}

export interface GetTabsResult {
  success: boolean;
  groupTabs: TabInfo[];
  allTabs: TabInfo[];
  groupId: number | null;
  [key: string]: unknown;
}

export interface GetTextResult {
  success: boolean;
  text?: string;
  url?: string;
  title?: string;
  frames?: Array<Record<string, unknown>>;
  count?: number;
  [key: string]: unknown;
}

export interface ConsoleLogsResult {
  success: boolean;
  tabId: number;
  count: number;
  logs: ConsoleLogEntry[];
  [key: string]: unknown;
}

export interface NetworkLogsResult {
  success: boolean;
  tabId: number;
  count: number;
  logs: NetworkLogEntry[];
  [key: string]: unknown;
}

export class BridgeClientError extends Error {
  constructor(
    message: string,
    public readonly statusCode?: number,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'BridgeClientError';
  }
}

const REF_TARGET_RE = /^@e\d+$/;

export function splitTarget(target: string): { ref?: string; selector?: string } {
  const trimmed = target.trim();
  if (
    trimmed.charCodeAt(0) === 64 &&
    trimmed.charCodeAt(1) === 101 &&
    REF_TARGET_RE.test(trimmed)
  ) {
    return { ref: trimmed };
  }
  return { selector: trimmed };
}

const EMPTY_PARAMS: Record<string, unknown> = {};
const EMPTY_OPTIONS: Record<string, never> = {};

function computeBackoffMs(attempt: number): number {
  return Math.min(1000, 50 * 2 ** attempt) + Math.floor(Math.random() * 25);
}

export class AntigravityBridgeClient {
  public readonly baseUrl: string;
  public readonly sessionId?: string;
  private readonly authToken?: string;
  private readonly timeoutMs: number;
  private readonly retries: number;
  private readonly fetchImpl: typeof globalThis.fetch;
  private readonly getHeaders: Record<string, string>;
  private readonly jsonHeaders: Record<string, string>;

  constructor(options: AntigravityBridgeClientOptions = {}) {
    const trimmedUrl = options.baseUrl?.trim();
    const rawUrl =
      trimmedUrl && trimmedUrl.length > 0
        ? trimmedUrl
        : `http://${DEFAULT_HOST}:${DEFAULT_HTTP_PORT}`;
    let parsedBaseUrl: URL;
    try {
      parsedBaseUrl = new URL(rawUrl);
    } catch {
      throw new BridgeClientError(`Invalid baseUrl: "${rawUrl}"`);
    }
    if (parsedBaseUrl.protocol !== 'http:' && parsedBaseUrl.protocol !== 'https:') {
      throw new BridgeClientError(`Unsupported baseUrl protocol: "${parsedBaseUrl.protocol}"`);
    }
    this.baseUrl = rawUrl.endsWith('/') ? rawUrl.replace(/\/+$/, '') : rawUrl;
    this.sessionId = options.sessionId;
    this.authToken = options.authToken;
    this.timeoutMs =
      options.timeoutMs !== undefined && Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
        ? options.timeoutMs
        : DEFAULT_COMMAND_TIMEOUT_MS;
    this.retries =
      options.retries !== undefined && Number.isFinite(options.retries) && options.retries > 0
        ? Math.floor(options.retries)
        : 0;
    this.fetchImpl = options.fetch ?? globalThis.fetch;
    this.getHeaders = this.authToken ? { Authorization: `Bearer ${this.authToken}` } : {};
    this.jsonHeaders = this.authToken
      ? { 'Content-Type': 'application/json', Authorization: `Bearer ${this.authToken}` }
      : { 'Content-Type': 'application/json' };
  }

  private async requestJson<T>(
    path: string,
    init: { method: 'GET' | 'POST' | 'DELETE'; body?: unknown } = { method: 'GET' },
  ): Promise<T> {
    let lastError: unknown;
    const url = `${this.baseUrl}${path}`;
    const hasBody = init.body !== undefined;
    const headers = hasBody ? this.jsonHeaders : this.getHeaders;
    const serializedBody = hasBody ? JSON.stringify(init.body) : undefined;

    const isGet = init.method === 'GET';

    for (let attempt = 0; attempt <= this.retries; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      try {
        const response = await this.fetchImpl(url, {
          method: init.method,
          headers,
          body: serializedBody,
          signal: controller.signal,
        });

        const text = await response.text();
        let data: unknown = {};
        let jsonParseError = false;
        if (text) {
          try {
            data = JSON.parse(text);
          } catch {
            jsonParseError = true;
            data = { raw: text };
          }
        }

        if (!response.ok) {
          const errMsg =
            typeof (data as { error?: unknown })?.error === 'string'
              ? (data as { error: string }).error
              : `HTTP ${response.status} ${response.statusText}`;

          const retryableStatus =
            response.status === 502 ||
            response.status === 503 ||
            response.status === 504 ||
            (isGet && response.status >= 500);
          if (retryableStatus && attempt < this.retries) {
            lastError = new BridgeClientError(errMsg, response.status, data);
            await new Promise((resolve) => setTimeout(resolve, computeBackoffMs(attempt)));
            continue;
          }
          throw new BridgeClientError(errMsg, response.status, data);
        }

        if (jsonParseError) {
          throw new BridgeClientError(
            `Expected JSON response from ${path} (HTTP ${response.status})`,
            response.status,
            data,
          );
        }

        return data as T;
      } catch (err) {
        if (err instanceof BridgeClientError && (err.statusCode ?? 0) < 500) {
          throw err;
        }
        lastError = err;
        if (!isGet || attempt >= this.retries) {
          if (err instanceof BridgeClientError) throw err;
          if (controller.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
            throw new BridgeClientError(`Request timed out after ${this.timeoutMs}ms`);
          }
          const msg = err instanceof Error ? err.message : String(err);
          throw new BridgeClientError(msg);
        }
        await new Promise((resolve) => setTimeout(resolve, computeBackoffMs(attempt)));
      } finally {
        clearTimeout(timer);
      }
    }

    throw lastError instanceof Error ? lastError : new BridgeClientError(String(lastError));
  }

  health(): Promise<HealthResult> {
    return this.requestJson<HealthResult>('/health');
  }

  status(): Promise<StatusResult> {
    return this.requestJson<StatusResult>('/status');
  }

  sessions(): Promise<SessionsResult> {
    return this.requestJson<SessionsResult>('/api/v2/sessions');
  }

  traces(limit?: number): Promise<TracesResult> {
    const validLimit =
      limit !== undefined && Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : undefined;
    const query =
      validLimit !== undefined ? `?limit=${encodeURIComponent(String(validLimit))}` : '';
    return this.requestJson<TracesResult>(`/api/v2/traces${query}`);
  }

  async command<T extends Record<string, unknown> = Record<string, unknown>>(
    action: string,
    params: Record<string, unknown> = EMPTY_PARAMS,
    opts: { sessionId?: string } = EMPTY_OPTIONS,
  ): Promise<T> {
    const response = await this.requestJson<{
      success: boolean;
      id: string;
      result: T & { success?: boolean; error?: string };
    }>('/command', {
      method: 'POST',
      body: {
        action,
        params,
        sessionId: opts.sessionId ?? this.sessionId,
      },
    });

    if (response.result && response.result.success === false) {
      throw new BridgeClientError(
        typeof response.result.error === 'string'
          ? response.result.error
          : `Command "${action}" failed`,
        200,
        response.result,
      );
    }

    return response.result;
  }

  batch(
    steps: BatchStep[],
    opts: { stopOnError?: boolean; sessionId?: string } = {},
  ): Promise<BatchResponse> {
    return this.requestJson<BatchResponse>('/api/v2/batch', {
      method: 'POST',
      body: {
        steps,
        stopOnError: opts.stopOnError,
        sessionId: opts.sessionId ?? this.sessionId,
      },
    });
  }

  navigate(url: string, opts: CommandCallOptions = {}): Promise<Record<string, unknown>> {
    return this.command(
      'navigate',
      { url, ...(opts.tabId !== undefined ? { tabId: opts.tabId } : {}) },
      { sessionId: opts.sessionId },
    );
  }

  snapshot(
    opts: CommandCallOptions & {
      interactiveOnly?: boolean;
      markOverlay?: boolean;
      maxElements?: number;
      includeShadowDom?: boolean;
      allFrames?: boolean;
    } = {},
  ): Promise<SnapshotResult> {
    const { sessionId, ...params } = opts;
    return this.command<SnapshotResult>('snapshot', params, { sessionId });
  }

  clearMarks(opts: CommandCallOptions = {}): Promise<Record<string, unknown>> {
    return this.command('clear_marks', opts.tabId !== undefined ? { tabId: opts.tabId } : {}, {
      sessionId: opts.sessionId,
    });
  }

  click(
    target: string,
    opts: CommandCallOptions & { engine?: ExecutionEngine; allFrames?: boolean } = {},
  ): Promise<Record<string, unknown>> {
    const { sessionId, ...rest } = opts;
    return this.command('click', { ...splitTarget(target), ...rest }, { sessionId });
  }

  clickAt(
    x: number,
    y: number,
    opts: CommandCallOptions & { allFrames?: boolean } = {},
  ): Promise<Record<string, unknown>> {
    const { sessionId, ...rest } = opts;
    return this.command('click_at', { x, y, ...rest }, { sessionId });
  }

  type(
    target: string,
    text: string,
    opts: CommandCallOptions & {
      clear?: boolean;
      engine?: ExecutionEngine;
      allFrames?: boolean;
    } = {},
  ): Promise<Record<string, unknown>> {
    const { sessionId, ...rest } = opts;
    return this.command('type', { ...splitTarget(target), text, ...rest }, { sessionId });
  }

  pressKey(
    key: string,
    opts: CommandCallOptions & {
      modifiers?: KeyModifier[];
      target?: string;
      selector?: string;
      ref?: string;
      text?: string;
    } = {},
  ): Promise<Record<string, unknown>> {
    const { sessionId, target, ...rest } = opts;
    return this.command(
      'press_key',
      { key, ...rest, ...(target ? splitTarget(target) : {}) },
      { sessionId },
    );
  }

  hover(
    target: string,
    opts: CommandCallOptions & { engine?: ExecutionEngine; allFrames?: boolean } = {},
  ): Promise<Record<string, unknown>> {
    const { sessionId, ...rest } = opts;
    return this.command('hover', { ...splitTarget(target), ...rest }, { sessionId });
  }

  select(
    target: string,
    value: string,
    opts: CommandCallOptions & { engine?: ExecutionEngine } = {},
  ): Promise<Record<string, unknown>> {
    const { sessionId, ...rest } = opts;
    return this.command('select', { ...splitTarget(target), value, ...rest }, { sessionId });
  }

  scroll(
    opts: CommandCallOptions & {
      x?: number;
      y?: number;
      target?: string;
      selector?: string;
      ref?: string;
      direction?: string;
      amount?: number;
      engine?: ExecutionEngine;
      allFrames?: boolean;
    } = {},
  ): Promise<Record<string, unknown>> {
    const { sessionId, target, ...rest } = opts;
    return this.command(
      'scroll',
      { ...rest, ...(target ? splitTarget(target) : {}) },
      { sessionId },
    );
  }

  screenshot(
    opts: CommandCallOptions & {
      format?: 'png' | 'jpeg';
      quality?: number;
      fullPage?: boolean;
      target?: string;
      selector?: string;
      ref?: string;
      markOverlay?: boolean;
    } = {},
  ): Promise<ScreenshotResult> {
    const { sessionId, target, ...rest } = opts;
    return this.command<ScreenshotResult>(
      'screenshot',
      { ...rest, ...(target ? splitTarget(target) : {}) },
      { sessionId },
    );
  }

  evaluate(code: string, opts: CommandCallOptions = {}): Promise<Record<string, unknown>> {
    return this.command(
      'evaluate',
      { code, ...(opts.tabId !== undefined ? { tabId: opts.tabId } : {}) },
      { sessionId: opts.sessionId },
    );
  }

  waitFor(
    selector: string,
    timeout?: number,
    opts: CommandCallOptions = {},
  ): Promise<Record<string, unknown>> {
    return this.command(
      'wait_for',
      {
        selector,
        ...(timeout !== undefined ? { timeout } : {}),
        ...(opts.tabId !== undefined ? { tabId: opts.tabId } : {}),
      },
      { sessionId: opts.sessionId },
    );
  }

  getText(
    selector?: string,
    opts: CommandCallOptions & { allFrames?: boolean } = {},
  ): Promise<GetTextResult> {
    const { sessionId, ...rest } = opts;
    return this.command<GetTextResult>(
      'get_text',
      { ...(selector !== undefined ? { selector } : {}), ...rest },
      { sessionId },
    );
  }

  getContent(
    selector?: string,
    opts: CommandCallOptions & { allFrames?: boolean } = {},
  ): Promise<Record<string, unknown>> {
    const { sessionId, ...rest } = opts;
    return this.command(
      'get_content',
      { ...(selector !== undefined ? { selector } : {}), ...rest },
      { sessionId },
    );
  }

  getElements(
    selector: string,
    opts: CommandCallOptions & { limit?: number; allFrames?: boolean } = {},
  ): Promise<Record<string, unknown>> {
    const { sessionId, ...rest } = opts;
    return this.command('get_elements', { selector, ...rest }, { sessionId });
  }

  iframeClick(
    selector: string,
    opts: CommandCallOptions & { frameUrl?: string } = {},
  ): Promise<Record<string, unknown>> {
    const { sessionId, ...rest } = opts;
    return this.command('iframe_click', { selector, ...rest }, { sessionId });
  }

  iframeClickAt(
    x: number,
    y: number,
    opts: CommandCallOptions & { frameUrl?: string } = {},
  ): Promise<Record<string, unknown>> {
    const { sessionId, ...rest } = opts;
    return this.command('iframe_click_at', { x, y, ...rest }, { sessionId });
  }

  iframeGetElements(
    selector: string,
    opts: CommandCallOptions & { limit?: number; frameUrl?: string } = {},
  ): Promise<Record<string, unknown>> {
    const { sessionId, ...rest } = opts;
    return this.command('iframe_get_elements', { selector, ...rest }, { sessionId });
  }

  iframeGetText(
    selector?: string,
    opts: CommandCallOptions & { frameUrl?: string } = {},
  ): Promise<Record<string, unknown>> {
    const { sessionId, ...rest } = opts;
    return this.command(
      'iframe_get_text',
      { ...(selector !== undefined ? { selector } : {}), ...rest },
      { sessionId },
    );
  }

  getTabs(opts: { sessionId?: string } = {}): Promise<GetTabsResult> {
    return this.command<GetTabsResult>('get_tabs', {}, { sessionId: opts.sessionId });
  }

  getUrl(opts: CommandCallOptions = {}): Promise<Record<string, unknown>> {
    return this.command('get_url', opts.tabId !== undefined ? { tabId: opts.tabId } : {}, {
      sessionId: opts.sessionId,
    });
  }

  consoleLogs(
    opts: CommandCallOptions & { level?: ConsoleLogLevel; limit?: number; clear?: boolean } = {},
  ): Promise<ConsoleLogsResult> {
    const { sessionId, ...params } = opts;
    return this.command<ConsoleLogsResult>('get_console_logs', params, { sessionId });
  }

  networkLogs(
    opts: CommandCallOptions & {
      urlPattern?: string;
      errorsOnly?: boolean;
      limit?: number;
      clear?: boolean;
    } = {},
  ): Promise<NetworkLogsResult> {
    const { sessionId, ...params } = opts;
    return this.command<NetworkLogsResult>('get_network_logs', params, { sessionId });
  }

  newTab(url?: string, opts: { sessionId?: string } = {}): Promise<Record<string, unknown>> {
    return this.command('new_tab', url !== undefined ? { url } : {}, {
      sessionId: opts.sessionId,
    });
  }

  closeTab(opts: CommandCallOptions = {}): Promise<Record<string, unknown>> {
    return this.command('close_tab', opts.tabId !== undefined ? { tabId: opts.tabId } : {}, {
      sessionId: opts.sessionId,
    });
  }

  switchTab(tabId: number, opts: { sessionId?: string } = {}): Promise<Record<string, unknown>> {
    return this.command('switch_tab', { tabId }, { sessionId: opts.sessionId });
  }

  goBack(opts: CommandCallOptions = {}): Promise<Record<string, unknown>> {
    return this.command('go_back', opts.tabId !== undefined ? { tabId: opts.tabId } : {}, {
      sessionId: opts.sessionId,
    });
  }

  goForward(opts: CommandCallOptions = {}): Promise<Record<string, unknown>> {
    return this.command('go_forward', opts.tabId !== undefined ? { tabId: opts.tabId } : {}, {
      sessionId: opts.sessionId,
    });
  }

  reload(opts: CommandCallOptions = {}): Promise<Record<string, unknown>> {
    return this.command('reload', opts.tabId !== undefined ? { tabId: opts.tabId } : {}, {
      sessionId: opts.sessionId,
    });
  }

  uploadFile(
    target: string,
    files: string[],
    opts: CommandCallOptions = {},
  ): Promise<Record<string, unknown>> {
    const { sessionId, ...rest } = opts;
    return this.command('upload_file', { ...splitTarget(target), files, ...rest }, { sessionId });
  }

  dragAndDrop(params: {
    sourceTarget?: string;
    targetTarget?: string;
    sourceSelector?: string;
    sourceRef?: string;
    targetSelector?: string;
    targetRef?: string;
    sourceX?: number;
    sourceY?: number;
    targetX?: number;
    targetY?: number;
    tabId?: number;
    sessionId?: string;
  }): Promise<Record<string, unknown>> {
    const { sessionId, sourceTarget, targetTarget, ...rest } = params;
    const resolvedSource = sourceTarget ? splitTarget(sourceTarget) : undefined;
    const resolvedTarget = targetTarget ? splitTarget(targetTarget) : undefined;
    return this.command(
      'drag_and_drop',
      {
        ...(resolvedSource?.ref ? { sourceRef: resolvedSource.ref } : {}),
        ...(resolvedSource?.selector ? { sourceSelector: resolvedSource.selector } : {}),
        ...(resolvedTarget?.ref ? { targetRef: resolvedTarget.ref } : {}),
        ...(resolvedTarget?.selector ? { targetSelector: resolvedTarget.selector } : {}),
        ...rest,
      },
      { sessionId },
    );
  }

  listWorkflows(): Promise<{ workflows: SavedWorkflow[] }> {
    return this.requestJson<{ workflows: SavedWorkflow[] }>('/api/v2/workflows');
  }

  saveWorkflow(input: WorkflowUpsertInput): Promise<{ workflow: SavedWorkflow }> {
    return this.requestJson<{ workflow: SavedWorkflow }>('/api/v2/workflows', {
      method: 'POST',
      body: input,
    });
  }

  deleteWorkflow(id: string): Promise<{ deleted: boolean }> {
    return this.requestJson<{ deleted: boolean }>(`/api/v2/workflows/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  }

  runWorkflow(
    id: string,
    opts?: WorkflowRunRequest,
  ): Promise<{ workflowId: string } & BatchResponse> {
    const sessionId = opts?.sessionId ?? this.sessionId;
    return this.requestJson<{ workflowId: string } & BatchResponse>(
      `/api/v2/workflows/${encodeURIComponent(id)}/run`,
      {
        method: 'POST',
        body: {
          ...(opts?.stopOnError !== undefined ? { stopOnError: opts.stopOnError } : {}),
          ...(sessionId !== undefined ? { sessionId } : {}),
        },
      },
    );
  }

  getTraceStats(): Promise<{
    total: number;
    successCount: number;
    errorCount: number;
    successRate: number;
    avgDurationMs: number;
    p95DurationMs: number;
  }> {
    return this.requestJson('/api/v2/traces/stats');
  }
}
