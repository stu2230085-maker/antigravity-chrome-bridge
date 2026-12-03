import { validateTypedCommand } from '@antigravity-bridge/protocol';
import { describe, expect, it, vi } from 'vitest';
import {
  AUTH_TOKEN_STORAGE_KEY,
  buildAuthHeaders,
  buildEventsUrl,
  COMMAND_PARAM_TEMPLATES,
  computeTraceStats,
  DashboardApiClient,
  extractImageDataUrl,
  extractSnapshotElements,
  filterSnapshotElements,
  filterTraces,
  formatDuration,
  formatUptime,
  loadStoredAuthToken,
  parseJsonParams,
  parseWorkflowSteps,
  prependTrace,
  pushCommandHistory,
  saveStoredAuthToken,
} from '../api.js';
import {
  DASHBOARD_MESSAGES,
  detectDefaultLocale,
  loadStoredLocale,
  saveStoredLocale,
  t,
} from '../i18n.js';

describe('@antigravity-bridge/dashboard API & formatting helpers', () => {
  it('builds Authorization Bearer header only when token is non-empty and persists token', () => {
    expect(buildAuthHeaders('')).toEqual({});
    expect(buildAuthHeaders('   ', { 'Content-Type': 'application/json' })).toEqual({
      'Content-Type': 'application/json',
    });
    expect(buildAuthHeaders('secret-123', { 'Content-Type': 'application/json' })).toEqual({
      'Content-Type': 'application/json',
      Authorization: 'Bearer secret-123',
    });
    expect(buildEventsUrl('')).toBe('/api/v2/events');
    expect(buildEventsUrl('', 'secret 123')).toBe('/api/v2/events?token=secret%20123');
    expect(buildEventsUrl('http://127.0.0.1:8766/', 'tok')).toBe(
      'http://127.0.0.1:8766/api/v2/events?token=tok',
    );

    const store = new Map<string, string>();
    const mockStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };
    saveStoredAuthToken('  tok-abc  ', mockStorage);
    expect(store.get(AUTH_TOKEN_STORAGE_KEY)).toBe('tok-abc');
    expect(loadStoredAuthToken(mockStorage)).toBe('tok-abc');
  });

  it('parses JSON params & workflow steps cleanly and rejects invalid inputs', () => {
    expect(parseJsonParams('')).toEqual({});
    expect(parseJsonParams('{"url":"https://example.com"}')).toEqual({
      url: 'https://example.com',
    });
    expect(() => parseJsonParams('[1, 2]')).toThrow('Params must be a JSON object');

    const steps = parseWorkflowSteps(
      JSON.stringify([
        { action: 'navigate', params: { url: 'https://example.com' }, delayMs: 25.9 },
        { action: 'snapshot' },
      ]),
    );
    expect(steps).toEqual([
      { action: 'navigate', params: { url: 'https://example.com' }, delayMs: 25 },
      { action: 'snapshot' },
    ]);
    expect(() => parseWorkflowSteps('[]')).toThrow('non-empty JSON array');
    expect(() => parseWorkflowSteps('[{"params":{}}]')).toThrow('missing a valid "action"');
  });

  it('formats durations, uptimes, image data URLs, snapshot elements, and trace lists', () => {
    expect(formatDuration(42)).toBe('42ms');
    expect(formatDuration(1520)).toBe('1.52s');
    expect(formatUptime(10_000, 10_000 + 75_000)).toBe('1m 15s');

    expect(extractImageDataUrl({ image: 'iVBORw0KGgo=' })).toBe(
      'data:image/png;base64,iVBORw0KGgo=',
    );
    expect(extractImageDataUrl({ screenshot: 'data:image/jpeg;base64,abc' })).toBe(
      'data:image/jpeg;base64,abc',
    );
    expect(extractImageDataUrl({ ok: true })).toBeNull();

    const elements = extractSnapshotElements({
      elements: [
        { ref: '@e1', role: 'button', tagName: 'button', label: 'Submit', text: 'Submit' },
        { invalid: true },
      ],
    });
    expect(elements).toHaveLength(1);
    expect(elements[0]?.ref).toBe('@e1');

    const traces = prependTrace(
      [
        {
          id: 't1',
          sessionId: 's1',
          action: 'get_url',
          startedAt: 100,
          durationMs: 10,
          success: true,
        },
      ],
      {
        id: 't2',
        sessionId: 's1',
        action: 'click',
        startedAt: 200,
        durationMs: 20,
        success: true,
      },
    );
    expect(traces.map((t) => t.id)).toEqual(['t2', 't1']);
  });

  it('sends authenticated API requests via DashboardApiClient', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ success: true, id: 'cmd-1', result: { url: 'https://a.b' } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const client = new DashboardApiClient('http://127.0.0.1:9222', () => 'my-token', mockFetch);
    const res = await client.runCommand('get_url', {}, 'session-work');

    expect(res.id).toBe('cmd-1');
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0] ?? [];
    expect(url).toBe('http://127.0.0.1:9222/command');
    expect(init?.headers).toMatchObject({
      Authorization: 'Bearer my-token',
      'Content-Type': 'application/json',
    });
    expect(init?.body).toBe(
      JSON.stringify({ action: 'get_url', params: {}, sessionId: 'session-work' }),
    );
  });

  it('filters snapshot elements case-insensitively by ref, role, or text', () => {
    const elements = extractSnapshotElements({
      elements: [
        { ref: '@e1', role: 'button', tagName: 'button', label: 'Submit Form', text: 'Submit' },
        {
          ref: '@e2',
          role: 'textbox',
          tagName: 'input',
          label: 'Email',
          text: '',
          placeholder: 'you@example.com',
        },
      ],
    });
    expect(filterSnapshotElements(elements, '')).toHaveLength(2);
    expect(filterSnapshotElements(elements, 'SUBMIT')).toHaveLength(1);
    expect(filterSnapshotElements(elements, '@e2').map((e) => e.ref)).toEqual(['@e2']);
    expect(filterSnapshotElements(elements, 'example.com').map((e) => e.ref)).toEqual(['@e2']);
    expect(filterSnapshotElements(elements, 'nonexistent')).toHaveLength(0);
  });

  it('filters traces by query and status (all / ok / err)', () => {
    const traces = [
      {
        id: '1',
        sessionId: 'sess-a',
        action: 'navigate',
        startedAt: 1,
        durationMs: 20,
        success: true,
      },
      {
        id: '2',
        sessionId: 'sess-b',
        action: 'click',
        startedAt: 2,
        durationMs: 5,
        success: false,
        error: 'Not found',
      },
    ];
    expect(filterTraces(traces, '', 'all')).toHaveLength(2);
    expect(filterTraces(traces, '', 'ok').map((x) => x.id)).toEqual(['1']);
    expect(filterTraces(traces, '', 'err').map((x) => x.id)).toEqual(['2']);
    expect(filterTraces(traces, 'not found', 'all').map((x) => x.id)).toEqual(['2']);
    expect(filterTraces(traces, 'sess-a', 'ok').map((x) => x.id)).toEqual(['1']);
  });

  it('supports bilingual (ja/en) dashboard i18n with full key parity', () => {
    expect(Object.keys(DASHBOARD_MESSAGES.ja).sort()).toEqual(
      Object.keys(DASHBOARD_MESSAGES.en).sort(),
    );
    expect(detectDefaultLocale('ja-JP')).toBe('ja');
    expect(detectDefaultLocale('en-US')).toBe('en');
    expect(t('ja', 'statusOnline', { count: 2 })).toBe('ブリッジ接続中 (2 セッション)');
    expect(t('en', 'statusOnline', { count: 2 })).toBe('Bridge Online (2 sessions)');

    const store = new Map<string, string>();
    const mockStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };
    saveStoredLocale('ja', mockStorage);
    expect(loadStoredLocale(mockStorage, 'en-US')).toBe('ja');
  });

  it('computes trace success rate, average, and p95 latency', () => {
    expect(computeTraceStats([])).toEqual({
      total: 0,
      successCount: 0,
      errorCount: 0,
      successRate: 100,
      avgDurationMs: 0,
      p95DurationMs: 0,
    });

    const stats = computeTraceStats([
      {
        id: '1',
        sessionId: 's1',
        action: 'navigate',
        startedAt: 1,
        durationMs: 100,
        success: true,
      },
      { id: '2', sessionId: 's1', action: 'click', startedAt: 2, durationMs: 20, success: true },
      {
        id: '3',
        sessionId: 's1',
        action: 'snapshot',
        startedAt: 3,
        durationMs: 60,
        success: false,
        error: 'err',
      },
    ]);
    expect(stats.total).toBe(3);
    expect(stats.successCount).toBe(2);
    expect(stats.errorCount).toBe(1);
    expect(stats.successRate).toBe(67);
    expect(stats.avgDurationMs).toBe(60);
    expect(stats.p95DurationMs).toBe(100);

    const sanitized = computeTraceStats([
      {
        id: 'x1',
        sessionId: 's1',
        action: 'click',
        startedAt: 1,
        durationMs: Number.NaN,
        success: true,
      },
      {
        id: 'x2',
        sessionId: 's1',
        action: 'click',
        startedAt: 2,
        durationMs: -50,
        success: true,
      },
    ]);
    expect(sanitized).toEqual({
      total: 2,
      successCount: 2,
      errorCount: 0,
      successRate: 100,
      avgDurationMs: 0,
      p95DurationMs: 0,
    });
  });

  it('deduplicates and caps recent command history', () => {
    let history = pushCommandHistory([], { action: 'get_url', paramsJson: '{}' }, 3);
    history = pushCommandHistory(history, { action: 'snapshot', paramsJson: '{}' }, 3);
    history = pushCommandHistory(history, { action: 'get_url', paramsJson: '{}' }, 3);
    expect(history.map((h) => h.action)).toEqual(['get_url', 'snapshot']);

    history = pushCommandHistory(history, { action: 'click', paramsJson: '{"ref":"@e1"}' }, 3);
    history = pushCommandHistory(history, { action: 'screenshot', paramsJson: '{}' }, 3);
    expect(history).toHaveLength(3);
    expect(history[0]?.action).toBe('screenshot');
  });

  it('keeps all COMMAND_PARAM_TEMPLATES aligned with protocol schemas', () => {
    expect(COMMAND_PARAM_TEMPLATES.wait_for).toBeDefined();
    expect(COMMAND_PARAM_TEMPLATES.select).toBeDefined();
    expect(COMMAND_PARAM_TEMPLATES.snapshot).toContain('markOverlay');

    for (const [action, rawJson] of Object.entries(COMMAND_PARAM_TEMPLATES)) {
      const params = parseJsonParams(rawJson);
      const checked = validateTypedCommand(action, params);
      expect(checked.ok, `Template for "${action}" failed validation`).toBe(true);
    }
  });

  it('throws descriptive errors on non-JSON responses in DashboardApiClient', async () => {
    const client = new DashboardApiClient(
      'http://127.0.0.1:9222',
      () => '',
      async () => new Response('<html>Bad Gateway</html>', { status: 502 }),
    );
    await expect(client.getStatus()).rejects.toThrow('HTTP 502');

    const okNonJson = new DashboardApiClient(
      'http://127.0.0.1:9222',
      () => '',
      async () => new Response('plain text', { status: 200 }),
    );
    await expect(okNonJson.getStatus()).rejects.toThrow(/Expected JSON response/);
  });
});
