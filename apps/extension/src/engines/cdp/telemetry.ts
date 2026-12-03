import type { ConsoleLogEntry, NetworkLogEntry } from '@antigravity-bridge/protocol';
import { resolveTab } from '../../background/tab-group.js';
import type { CommandResult } from '../scripting/types.js';
import { debuggerManager } from './debugger-manager.js';

const MAX_LOG_ENTRIES = 200;

class RingBuffer<T> {
  private readonly items: (T | undefined)[];
  private head = 0;
  private count = 0;

  constructor(private readonly capacity: number) {
    this.items = new Array(capacity);
  }

  push(entry: T): T | undefined {
    let evicted: T | undefined;
    const writeIndex = (this.head + this.count) % this.capacity;
    if (this.count < this.capacity) {
      this.count++;
    } else {
      evicted = this.items[this.head];
      this.head = (this.head + 1) % this.capacity;
    }
    this.items[writeIndex] = entry;
    return evicted;
  }

  toFilteredTail(limit: number, predicate?: (entry: T) => boolean): T[] {
    if (this.count === 0 || limit <= 0) return [];
    const matched: T[] = [];
    for (let i = 0; i < this.count; i++) {
      const idx = (this.head + this.count - 1 - i) % this.capacity;
      const item = this.items[idx] as T;
      if (!predicate || predicate(item)) {
        matched.push(item);
        if (matched.length >= limit) break;
      }
    }
    matched.reverse();
    return matched;
  }

  clear(): void {
    this.items.fill(undefined);
    this.head = 0;
    this.count = 0;
  }
}

interface TabTelemetryBuffer {
  consoleLogs: RingBuffer<ConsoleLogEntry>;
  networkLogs: RingBuffer<NetworkLogEntry>;
  networkByRequestId: Map<string, NetworkLogEntry>;
}

const tabBuffers = new Map<number, TabTelemetryBuffer>();
let telemetryListenerRegistered = false;

function getOrCreateBuffer(tabId: number): TabTelemetryBuffer {
  let buf = tabBuffers.get(tabId);
  if (!buf) {
    buf = {
      consoleLogs: new RingBuffer<ConsoleLogEntry>(MAX_LOG_ENTRIES),
      networkLogs: new RingBuffer<NetworkLogEntry>(MAX_LOG_ENTRIES),
      networkByRequestId: new Map(),
    };
    tabBuffers.set(tabId, buf);
  }
  return buf;
}

function pushNetworkEntry(buf: TabTelemetryBuffer, entry: NetworkLogEntry): void {
  const evicted = buf.networkLogs.push(entry);
  if (evicted) {
    const current = buf.networkByRequestId.get(evicted.requestId);
    if (current === evicted) {
      buf.networkByRequestId.delete(evicted.requestId);
    }
  }
  buf.networkByRequestId.set(entry.requestId, entry);
}

function mapConsoleType(type: unknown): ConsoleLogEntry['level'] {
  if (type === 'error' || type === 'assert') return 'error';
  if (type === 'warning' || type === 'warn') return 'warn';
  if (type === 'info' || type === 'debug') return 'info';
  return 'log';
}

const HANDLED_CDP_EVENTS = new Set([
  'Runtime.consoleAPICalled',
  'Runtime.exceptionThrown',
  'Network.requestWillBeSent',
  'Network.responseReceived',
  'Network.loadingFailed',
]);

function formatRemoteArg(arg: Record<string, unknown>): string {
  if (typeof arg.value === 'string') return arg.value;
  if (typeof arg.value === 'number' || typeof arg.value === 'boolean') return String(arg.value);
  if (arg.value !== undefined) {
    try {
      return JSON.stringify(arg.value);
    } catch {
      return '[Object]';
    }
  }
  if (typeof arg.description === 'string') return arg.description;
  if (typeof arg.type === 'string') return `[${arg.type}]`;
  return '';
}

export function handleDebuggerEvent(
  source: chrome.debugger.Debuggee,
  method: string,
  params?: Record<string, unknown>,
): void {
  const tabId = source.tabId;
  if (tabId === undefined || !params || !HANDLED_CDP_EVENTS.has(method)) return;

  const buf = getOrCreateBuffer(tabId);

  if (method === 'Runtime.consoleAPICalled') {
    const args = Array.isArray(params.args) ? (params.args as Array<Record<string, unknown>>) : [];
    let text = '';
    for (let i = 0; i < args.length; i++) {
      const arg = args[i];
      if (!arg) continue;
      const formatted = formatRemoteArg(arg);
      if (formatted) {
        text = text ? `${text} ${formatted}` : formatted;
      }
    }
    const stackTrace = params.stackTrace as
      | { callFrames?: Array<{ url?: string; lineNumber?: number }> }
      | undefined;
    const topFrame = stackTrace?.callFrames?.[0];

    buf.consoleLogs.push({
      level: mapConsoleType(params.type),
      text,
      timestamp: typeof params.timestamp === 'number' ? params.timestamp : Date.now(),
      ...(topFrame?.url ? { url: topFrame.url } : {}),
      ...(typeof topFrame?.lineNumber === 'number' ? { lineNumber: topFrame.lineNumber } : {}),
    });
    return;
  }

  if (method === 'Runtime.exceptionThrown') {
    const details = (params.exceptionDetails ?? {}) as {
      text?: string;
      url?: string;
      lineNumber?: number;
      exception?: { description?: string };
    };
    const text = details.exception?.description || details.text || 'Uncaught exception';
    buf.consoleLogs.push({
      level: 'error',
      text,
      timestamp: typeof params.timestamp === 'number' ? params.timestamp : Date.now(),
      ...(details.url ? { url: details.url } : {}),
      ...(typeof details.lineNumber === 'number' ? { lineNumber: details.lineNumber } : {}),
    });
    return;
  }

  if (method === 'Network.requestWillBeSent') {
    const requestId = typeof params.requestId === 'string' ? params.requestId : '';
    const request = (params.request ?? {}) as { url?: string; method?: string };
    if (!requestId || !request.url) return;

    const entry: NetworkLogEntry = {
      requestId,
      url: request.url,
      method: request.method || 'GET',
      type: typeof params.type === 'string' ? params.type : undefined,
      timestamp: typeof params.wallTime === 'number' ? params.wallTime * 1000 : Date.now(),
    };
    pushNetworkEntry(buf, entry);
    return;
  }

  if (method === 'Network.responseReceived') {
    const requestId = typeof params.requestId === 'string' ? params.requestId : '';
    const response = (params.response ?? {}) as {
      url?: string;
      status?: number;
      statusText?: string;
    };
    if (!requestId) return;

    const existing = buf.networkByRequestId.get(requestId);
    if (existing) {
      existing.status = response.status;
      existing.statusText = response.statusText;
      if (typeof response.status === 'number' && response.status >= 400) {
        existing.failed = true;
      }
    } else if (response.url) {
      const entry: NetworkLogEntry = {
        requestId,
        url: response.url,
        method: 'GET',
        status: response.status,
        statusText: response.statusText,
        type: typeof params.type === 'string' ? params.type : undefined,
        failed: typeof response.status === 'number' && response.status >= 400 ? true : undefined,
        timestamp: Date.now(),
      };
      pushNetworkEntry(buf, entry);
    }
    return;
  }

  if (method === 'Network.loadingFailed') {
    const requestId = typeof params.requestId === 'string' ? params.requestId : '';
    if (!requestId) return;
    const errorText = typeof params.errorText === 'string' ? params.errorText : 'Loading failed';
    const existing = buf.networkByRequestId.get(requestId);
    if (existing) {
      existing.failed = true;
      existing.errorText = errorText;
    } else {
      const entry: NetworkLogEntry = {
        requestId,
        url: '',
        method: 'GET',
        failed: true,
        errorText,
        timestamp: Date.now(),
      };
      pushNetworkEntry(buf, entry);
    }
  }
}

export function ensureTelemetryListeners(): void {
  if (telemetryListenerRegistered || typeof chrome === 'undefined') return;

  if (chrome.debugger?.onEvent) {
    chrome.debugger.onEvent.addListener((source, method, params) => {
      handleDebuggerEvent(
        source,
        method,
        params && typeof params === 'object' ? (params as Record<string, unknown>) : undefined,
      );
    });
  }

  if (chrome.debugger?.onDetach) {
    chrome.debugger.onDetach.addListener((source) => {
      if (source.tabId !== undefined) {
        tabBuffers.delete(source.tabId);
      }
    });
  }

  if (chrome.tabs?.onRemoved) {
    chrome.tabs.onRemoved.addListener((tabId) => {
      tabBuffers.delete(tabId);
    });
  }

  telemetryListenerRegistered = true;
}

export function resetTelemetryForTest(): void {
  tabBuffers.clear();
  telemetryListenerRegistered = false;
}

export async function cmdGetConsoleLogs(params: Record<string, unknown>): Promise<CommandResult> {
  ensureTelemetryListeners();
  const tab = await resolveTab(params);
  if (tab.id === undefined) return { success: false, error: 'Resolved tab has no ID' };

  await debuggerManager.ensureAttached(tab.id);
  debuggerManager.pinTelemetry(tab.id);

  const level = typeof params.level === 'string' ? params.level : 'all';
  const limit =
    typeof params.limit === 'number' && params.limit > 0 ? Math.floor(params.limit) : 100;
  const clear = Boolean(params.clear);

  const buf = getOrCreateBuffer(tab.id);
  const sliced = buf.consoleLogs.toFilteredTail(
    limit,
    level !== 'all' ? (entry) => entry.level === level : undefined,
  );

  if (clear) {
    buf.consoleLogs.clear();
  }

  return {
    success: true,
    tabId: tab.id,
    count: sliced.length,
    logs: sliced,
  };
}

export async function cmdGetNetworkLogs(params: Record<string, unknown>): Promise<CommandResult> {
  ensureTelemetryListeners();
  const tab = await resolveTab(params);
  if (tab.id === undefined) return { success: false, error: 'Resolved tab has no ID' };

  await debuggerManager.ensureAttached(tab.id);
  debuggerManager.pinTelemetry(tab.id);

  const urlPattern = typeof params.urlPattern === 'string' ? params.urlPattern : undefined;
  const errorsOnly = Boolean(params.errorsOnly);
  const limit =
    typeof params.limit === 'number' && params.limit > 0 ? Math.floor(params.limit) : 100;
  const clear = Boolean(params.clear);

  const buf = getOrCreateBuffer(tab.id);
  const hasFilter = Boolean(urlPattern) || errorsOnly;
  const sliced = buf.networkLogs.toFilteredTail(
    limit,
    hasFilter
      ? (entry) => {
          if (urlPattern && !entry.url.includes(urlPattern)) return false;
          if (
            errorsOnly &&
            !(entry.failed === true || (entry.status !== undefined && entry.status >= 400))
          ) {
            return false;
          }
          return true;
        }
      : undefined,
  );

  if (clear) {
    buf.networkLogs.clear();
    buf.networkByRequestId.clear();
  }

  return {
    success: true,
    tabId: tab.id,
    count: sliced.length,
    logs: sliced,
  };
}
