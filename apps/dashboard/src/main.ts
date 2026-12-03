import type {
  SavedWorkflow,
  SessionSummary,
  SnapshotElement,
  TraceEntry,
} from '@antigravity-bridge/protocol';
import {
  buildEventsUrl,
  COMMAND_PARAM_TEMPLATES,
  type CommandHistoryItem,
  computeTraceStats,
  DashboardApiClient,
  extractImageDataUrl,
  extractSnapshotElements,
  filterSnapshotElements,
  filterTraces,
  formatDuration,
  formatTraceTime,
  formatUptime,
  loadStoredAuthToken,
  parseJsonParams,
  parseWorkflowSteps,
  prependTrace,
  pushCommandHistory,
  saveStoredAuthToken,
  type TraceStatusFilter,
} from './api.js';
import { applyI18nToDom, type Locale, loadStoredLocale, saveStoredLocale, t } from './i18n.js';

interface DashboardState {
  locale: Locale;
  sessions: SessionSummary[];
  traces: TraceEntry[];
  workflows: SavedWorkflow[];
  snapshotElements: SnapshotElement[];
  snapshotFilter: string;
  traceFilter: string;
  traceStatusFilter: TraceStatusFilter;
  latestPreviewUrl: string | null;
  hasCommandResult: boolean;
  selectedSessionId: string;
  authToken: string;
  serverConnected: boolean;
  sseConnected: boolean;
}

const storageRef = typeof localStorage !== 'undefined' ? localStorage : undefined;
const navLang = typeof navigator !== 'undefined' ? navigator.language : undefined;

const state: DashboardState = {
  locale: loadStoredLocale(storageRef, navLang),
  sessions: [],
  traces: [],
  workflows: [],
  snapshotElements: [],
  snapshotFilter: '',
  traceFilter: '',
  traceStatusFilter: 'all',
  latestPreviewUrl: null,
  hasCommandResult: false,
  selectedSessionId: '',
  authToken: loadStoredAuthToken(storageRef),
  serverConnected: false,
  sseConnected: false,
};

const api = new DashboardApiClient('', () => state.authToken);

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing DOM element #${id}`);
  }
  return el as T;
}

const serverStatusPill = byId<HTMLSpanElement>('serverStatusPill');
const serverStatusText = byId<HTMLSpanElement>('serverStatusText');
const sseStatusPill = byId<HTMLSpanElement>('sseStatusPill');
const sseStatusText = byId<HTMLSpanElement>('sseStatusText');
const sessionSelect = byId<HTMLSelectElement>('sessionSelect');
const authTokenInput = byId<HTMLInputElement>('authTokenInput');
const btnToggleToken = byId<HTMLButtonElement>('btnToggleToken');
const btnLangJa = byId<HTMLButtonElement>('btnLangJa');
const btnLangEn = byId<HTMLButtonElement>('btnLangEn');
const btnThemeToggle = byId<HTMLButtonElement>('btnThemeToggle');
const sessionCountBadge = byId<HTMLSpanElement>('sessionCountBadge');
const sessionsGrid = byId<HTMLDivElement>('sessionsGrid');
const commandStatusBadge = byId<HTMLSpanElement>('commandStatusBadge');
const navigateUrlInput = byId<HTMLInputElement>('navigateUrlInput');
const customCommandForm = byId<HTMLFormElement>('customCommandForm');
const customActionInput = byId<HTMLInputElement>('customActionInput');
const customParamsInput = byId<HTMLInputElement>('customParamsInput');
const snapshotFilterInput = byId<HTMLInputElement>('snapshotFilterInput');
const snapshotCount = byId<HTMLSpanElement>('snapshotCount');
const snapshotTableBody = byId<HTMLTableSectionElement>('snapshotTableBody');
const previewMeta = byId<HTMLSpanElement>('previewMeta');
const previewFrame = byId<HTMLDivElement>('previewFrame');
const commandOutputPre = byId<HTMLPreElement>('commandOutputPre');
const btnDownloadPreview = byId<HTMLButtonElement>('btnDownloadPreview');
const btnCopyJson = byId<HTMLButtonElement>('btnCopyJson');
const workflowCountBadge = byId<HTMLSpanElement>('workflowCountBadge');
const workflowsList = byId<HTMLDivElement>('workflowsList');
const createWorkflowForm = byId<HTMLFormElement>('createWorkflowForm');
const workflowNameInput = byId<HTMLInputElement>('workflowNameInput');
const workflowDescInput = byId<HTMLInputElement>('workflowDescInput');
const workflowStepsInput = byId<HTMLTextAreaElement>('workflowStepsInput');
const workflowFormMsg = byId<HTMLSpanElement>('workflowFormMsg');
const traceFilterInput = byId<HTMLInputElement>('traceFilterInput');
const traceStatusButtons = Array.from(
  document.querySelectorAll<HTMLButtonElement>('[data-trace-status]'),
);
const traceCountBadge = byId<HTMLSpanElement>('traceCountBadge');
const btnExportTraces = byId<HTMLButtonElement>('btnExportTraces');
const btnClearTraces = byId<HTMLButtonElement>('btnClearTraces');
const tracesTableBody = byId<HTMLTableSectionElement>('tracesTableBody');
const kpiSessionsValue = byId<HTMLElement>('kpiSessionsValue');
const kpiSuccessRateValue = byId<HTMLElement>('kpiSuccessRateValue');
const kpiLatencyValue = byId<HTMLElement>('kpiLatencyValue');
const kpiWorkflowsValue = byId<HTMLElement>('kpiWorkflowsValue');
const commandHistoryBar = byId<HTMLDivElement>('commandHistoryBar');
const commandHistoryChips = byId<HTMLDivElement>('commandHistoryChips');

let commandHistory: CommandHistoryItem[] = [];

function renderCommandHistory(): void {
  commandHistoryBar.hidden = commandHistory.length === 0;
  commandHistoryChips.replaceChildren();
  const fragment = document.createDocumentFragment();
  for (const item of commandHistory) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'history-chip';
    chip.textContent = item.action;
    chip.title = `${item.action} ${item.paramsJson}`;
    chip.addEventListener('click', () => {
      customActionInput.value = item.action;
      customParamsInput.value = item.paramsJson;
      try {
        void executeStudioCommand(item.action, parseJsonParams(item.paramsJson));
      } catch {
        customParamsInput.focus();
      }
    });
    fragment.appendChild(chip);
  }
  commandHistoryChips.appendChild(fragment);
}

function renderKpiBar(): void {
  const stats = computeTraceStats(state.traces);
  kpiSessionsValue.textContent = String(state.sessions.length);
  kpiSuccessRateValue.textContent = `${stats.successRate}%`;
  kpiLatencyValue.textContent = `${formatDuration(stats.avgDurationMs)} / ${formatDuration(stats.p95DurationMs)}`;
  kpiWorkflowsValue.textContent = String(state.workflows.length);
}

authTokenInput.value = state.authToken;

function renderLangButtons(): void {
  btnLangJa.classList.toggle('is-active', state.locale === 'ja');
  btnLangEn.classList.toggle('is-active', state.locale === 'en');
  btnToggleToken.title =
    authTokenInput.type === 'password'
      ? t(state.locale, 'toggleTokenShow')
      : t(state.locale, 'toggleTokenHide');
}

function setLocale(next: Locale): void {
  state.locale = next;
  saveStoredLocale(next, storageRef);
  applyI18nToDom(next);
  renderLangButtons();
  renderStatusHeader();
  renderSessions();
  if (state.snapshotElements.length > 0) {
    renderSnapshotElements();
  } else {
    snapshotCount.textContent = t(next, 'countElements', { count: 0 });
  }
  if (!state.hasCommandResult) {
    commandStatusBadge.textContent = t(next, 'statusIdle');
  }
  if (!state.latestPreviewUrl) {
    previewMeta.textContent = t(next, 'previewNoCapture');
  }
  renderWorkflows();
  renderTraces();
  btnThemeToggle.title = currentTheme === 'light' ? t(next, 'themeDark') : t(next, 'themeLight');
}

function renderStatusHeader(): void {
  serverStatusPill.className = `pill ${state.serverConnected ? 'pill-ok' : 'pill-warn'}`;
  serverStatusText.textContent = state.serverConnected
    ? t(state.locale, 'statusOnline', { count: state.sessions.length })
    : t(state.locale, 'statusWaiting');

  sseStatusPill.className = `pill ${state.sseConnected ? 'pill-ok' : 'pill-warn'}`;
  sseStatusText.textContent = state.sseConnected
    ? t(state.locale, 'sseLive')
    : t(state.locale, 'ssePolling');
}

function renderSessions(): void {
  renderKpiBar();
  const prevSelection = state.selectedSessionId;
  sessionSelect.replaceChildren();
  const autoOpt = document.createElement('option');
  autoOpt.value = '';
  autoOpt.textContent = t(state.locale, 'sessionAuto');
  sessionSelect.appendChild(autoOpt);

  for (const session of state.sessions) {
    const opt = document.createElement('option');
    opt.value = session.sessionId;
    opt.textContent = `${session.profile} (${session.sessionId.slice(0, 14)})`;
    sessionSelect.appendChild(opt);
  }
  sessionSelect.value = state.sessions.some((s) => s.sessionId === prevSelection)
    ? prevSelection
    : '';
  state.selectedSessionId = sessionSelect.value;

  sessionCountBadge.textContent = t(state.locale, 'badgeActiveCount', {
    count: state.sessions.length,
  });
  sessionsGrid.replaceChildren();

  if (state.sessions.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = t(state.locale, 'emptySessions');
    sessionsGrid.appendChild(empty);
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const session of state.sessions) {
    const isSelected = state.selectedSessionId === session.sessionId;
    const card = document.createElement('article');
    card.className = `session-card${session.active ? ' is-active' : ''}${isSelected ? ' is-selected' : ''}`;
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.setAttribute('aria-pressed', String(isSelected));
    const toggleSelection = (): void => {
      state.selectedSessionId = isSelected ? '' : session.sessionId;
      sessionSelect.value = state.selectedSessionId;
      renderSessions();
    };
    card.addEventListener('click', toggleSelection);
    card.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        toggleSelection();
      }
    });

    const head = document.createElement('div');
    head.className = 'session-card-head';

    const title = document.createElement('span');
    title.className = 'session-profile';
    title.textContent = session.profile || 'default';

    const badge = document.createElement('span');
    if (isSelected) {
      badge.className = 'badge badge-ok';
      badge.textContent = t(state.locale, 'sessionSelected');
    } else {
      badge.className = `badge ${session.active ? 'badge-ok' : 'badge-muted'}`;
      badge.textContent = session.active
        ? t(state.locale, 'sessionActiveGroup')
        : t(state.locale, 'sessionConnected');
    }

    head.append(title, badge);

    const meta = document.createElement('div');
    meta.className = 'session-meta';

    const rows: Array<[string, string]> = [
      [t(state.locale, 'metaSessionId'), session.sessionId],
      [t(state.locale, 'metaVersion'), session.version ?? 'v2.0'],
      [t(state.locale, 'metaUptime'), formatUptime(session.connectedAt)],
      [t(state.locale, 'metaLastSeen'), formatTraceTime(session.lastSeenAt)],
    ];

    for (const [label, value] of rows) {
      const k = document.createElement('span');
      k.className = 'muted';
      k.textContent = label;
      const v = document.createElement('span');
      v.className = 'mono truncate';
      v.textContent = value;
      if (label === t(state.locale, 'metaUptime')) {
        v.dataset.sessionUptime = String(session.connectedAt);
      }
      meta.append(k, v);
    }

    card.append(head, meta);
    fragment.appendChild(card);
  }
  sessionsGrid.appendChild(fragment);
}

function renderTraces(): void {
  renderKpiBar();
  const total = state.traces.length;
  const filtered = filterTraces(state.traces, state.traceFilter, state.traceStatusFilter);
  const isFiltered = state.traceFilter.trim().length > 0 || state.traceStatusFilter !== 'all';

  traceCountBadge.textContent = isFiltered
    ? t(state.locale, 'badgeTracesFiltered', { filtered: filtered.length, total })
    : t(state.locale, 'badgeTracesCount', { count: total });
  tracesTableBody.replaceChildren();

  if (filtered.length === 0) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 5;
    td.className = 'empty-cell';
    td.textContent =
      total === 0 ? t(state.locale, 'emptyTraces') : t(state.locale, 'emptyTracesFilter');
    tr.appendChild(td);
    tracesTableBody.appendChild(tr);
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const trace of filtered) {
    const selectTraceAction = (): void => {
      customActionInput.value = trace.action;
      applyCommandTemplateIfDefault(trace.action);
      customActionInput.focus();
    };

    const tr = document.createElement('tr');
    tr.className = 'trace-row-clickable';
    tr.addEventListener('click', selectTraceAction);

    const timeTd = document.createElement('td');
    timeTd.className = 'mono';
    timeTd.textContent = formatTraceTime(trace.startedAt);

    const actionTd = document.createElement('td');
    actionTd.className = 'mono';
    const actionBtn = document.createElement('button');
    actionBtn.type = 'button';
    actionBtn.className = 'trace-action-btn';
    actionBtn.textContent = trace.action;
    actionBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      selectTraceAction();
    });
    actionTd.appendChild(actionBtn);

    const sessionTd = document.createElement('td');
    sessionTd.className = 'mono truncate';
    sessionTd.textContent = trace.sessionId;

    const durationTd = document.createElement('td');
    durationTd.className = 'mono';
    durationTd.textContent = formatDuration(trace.durationMs);

    const statusTd = document.createElement('td');
    const pill = document.createElement('span');
    pill.className = `badge ${trace.success ? 'badge-ok' : 'badge-err'}`;
    const statusText = trace.success ? 'OK' : `ERR: ${trace.error ?? 'failed'}`;
    pill.textContent = statusText;
    if (!trace.success) {
      pill.title = statusText;
    }
    statusTd.appendChild(pill);

    tr.append(timeTd, actionTd, sessionTd, durationTd, statusTd);
    fragment.appendChild(tr);
  }
  tracesTableBody.appendChild(fragment);
}

function renderSnapshotElements(): void {
  const total = state.snapshotElements.length;
  const filtered = filterSnapshotElements(state.snapshotElements, state.snapshotFilter);
  snapshotCount.textContent =
    state.snapshotFilter.trim().length > 0
      ? t(state.locale, 'countElementsFiltered', { filtered: filtered.length, total })
      : t(state.locale, 'countElements', { count: total });
  snapshotTableBody.replaceChildren();

  if (filtered.length === 0) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 4;
    td.className = 'empty-cell';
    td.textContent =
      total === 0 ? t(state.locale, 'emptySnapshotNone') : t(state.locale, 'emptySnapshotFilter');
    tr.appendChild(td);
    snapshotTableBody.appendChild(tr);
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const el of filtered) {
    const tr = document.createElement('tr');

    const refTd = document.createElement('td');
    refTd.className = 'mono';
    refTd.textContent = el.ref;

    const roleTd = document.createElement('td');
    roleTd.className = 'mono';
    roleTd.textContent = `${el.role} <${el.tagName}>`;

    const labelTd = document.createElement('td');
    labelTd.className = 'truncate';
    const labelText = el.label || el.text || el.placeholder || el.href || '—';
    labelTd.textContent = labelText;
    labelTd.title = labelText;

    const actionTd = document.createElement('td');
    actionTd.className = 'snapshot-actions-cell';
    const clickBtn = document.createElement('button');
    clickBtn.type = 'button';
    clickBtn.className = 'btn btn-sm btn-primary';
    clickBtn.textContent = t(state.locale, 'btnClickRef', { ref: el.ref });
    clickBtn.addEventListener('click', () => {
      void executeStudioCommand('click', { ref: el.ref });
    });
    actionTd.appendChild(clickBtn);

    if (
      el.tagName === 'input' ||
      el.tagName === 'textarea' ||
      el.role === 'textbox' ||
      el.role === 'searchbox'
    ) {
      const typeBtn = document.createElement('button');
      typeBtn.type = 'button';
      typeBtn.className = 'btn btn-sm btn-secondary';
      typeBtn.textContent = t(state.locale, 'btnTypeRef');
      typeBtn.addEventListener('click', () => {
        customActionInput.value = 'type';
        customParamsInput.value = JSON.stringify({ ref: el.ref, text: '' });
        customParamsInput.focus();
      });
      actionTd.appendChild(typeBtn);
    }

    tr.append(refTd, roleTd, labelTd, actionTd);
    fragment.appendChild(tr);
  }
  snapshotTableBody.appendChild(fragment);
}

function renderCommandOutput(
  action: string,
  payload: unknown,
  ok: boolean,
  durationMs?: number,
): void {
  state.hasCommandResult = true;
  const duration = typeof durationMs === 'number' ? ` (${formatDuration(durationMs)})` : '';
  commandStatusBadge.className = `badge ${ok ? 'badge-ok' : 'badge-err'}`;
  commandStatusBadge.textContent = ok
    ? t(state.locale, 'statusOk', { action, duration })
    : t(state.locale, 'statusFailed', { action, duration });
  commandOutputPre.textContent = JSON.stringify(payload, null, 2);

  const resultRecord =
    typeof payload === 'object' && payload !== null && 'result' in payload
      ? ((payload as { result?: Record<string, unknown> }).result ?? undefined)
      : undefined;

  if (resultRecord) {
    if (Array.isArray(resultRecord.elements)) {
      state.snapshotElements = extractSnapshotElements(resultRecord);
      renderSnapshotElements();
    }

    const imgUrl = extractImageDataUrl(resultRecord);
    if (imgUrl) {
      state.latestPreviewUrl = imgUrl;
      btnDownloadPreview.hidden = false;
      previewFrame.replaceChildren();
      const img = document.createElement('img');
      img.src = imgUrl;
      img.alt = `${action} preview`;
      previewFrame.appendChild(img);
      previewMeta.textContent = `${action} @ ${formatTraceTime(Date.now())}`;
    }
  }
}

async function executeStudioCommand(
  action: string,
  params: Record<string, unknown>,
): Promise<void> {
  commandHistory = pushCommandHistory(commandHistory, {
    action,
    paramsJson: JSON.stringify(params),
  });
  renderCommandHistory();
  commandStatusBadge.className = 'badge';
  commandStatusBadge.textContent = t(state.locale, 'statusRunning', { action });
  const startedAt = performance.now();

  try {
    const response = await api.runCommand(action, params, state.selectedSessionId || undefined);
    const durationMs = performance.now() - startedAt;
    renderCommandOutput(action, response, response.result.success !== false, durationMs);
  } catch (err) {
    const durationMs = performance.now() - startedAt;
    const message = err instanceof Error ? err.message : String(err);
    renderCommandOutput(action, { error: message }, false, durationMs);
  }
}

function renderWorkflows(): void {
  renderKpiBar();
  workflowCountBadge.textContent = t(state.locale, 'badgeSavedCount', {
    count: state.workflows.length,
  });
  workflowsList.replaceChildren();

  if (state.workflows.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = t(state.locale, 'emptyWorkflows');
    workflowsList.appendChild(empty);
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const wf of state.workflows) {
    const card = document.createElement('div');
    card.className = 'workflow-card';

    const head = document.createElement('div');
    head.className = 'workflow-card-head';

    const info = document.createElement('div');
    const name = document.createElement('strong');
    name.textContent = wf.name;
    const count = document.createElement('span');
    count.className = 'muted';
    count.textContent = t(state.locale, 'workflowStepsCount', { count: wf.steps.length });
    info.append(name, count);

    const actions = document.createElement('div');
    actions.className = 'workflow-card-actions';

    const runBtn = document.createElement('button');
    runBtn.type = 'button';
    runBtn.className = 'btn btn-sm btn-primary';
    runBtn.textContent = t(state.locale, 'btnRun');
    runBtn.addEventListener('click', async () => {
      commandStatusBadge.className = 'badge';
      commandStatusBadge.textContent = t(state.locale, 'statusRunningWorkflow', { name: wf.name });
      const startedAt = performance.now();
      try {
        const res = await api.runWorkflow(wf.id, {
          ...(state.selectedSessionId ? { sessionId: state.selectedSessionId } : {}),
        });
        renderCommandOutput(`workflow:${wf.name}`, res, res.success, performance.now() - startedAt);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        renderCommandOutput(
          `workflow:${wf.name}`,
          { error: message },
          false,
          performance.now() - startedAt,
        );
      }
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-sm btn-danger';
    delBtn.textContent = t(state.locale, 'btnDelete');
    delBtn.addEventListener('click', async () => {
      try {
        await api.deleteWorkflow(wf.id);
        await refreshWorkflows();
      } catch (err) {
        workflowFormMsg.textContent = err instanceof Error ? err.message : String(err);
      }
    });

    actions.append(runBtn, delBtn);
    head.append(info, actions);
    card.appendChild(head);

    if (wf.description) {
      const desc = document.createElement('div');
      desc.className = 'muted';
      desc.textContent = wf.description;
      card.appendChild(desc);
    }

    fragment.appendChild(card);
  }
  workflowsList.appendChild(fragment);
}

const templateValues = new Set(Object.values(COMMAND_PARAM_TEMPLATES));

function applyCommandTemplateIfDefault(action: string): void {
  const tpl = COMMAND_PARAM_TEMPLATES[action.trim()];
  if (!tpl) return;
  const current = customParamsInput.value.trim();
  if (!current || templateValues.has(current)) {
    customParamsInput.value = tpl;
  }
}

async function refreshSnapshotPolling(): Promise<void> {
  try {
    const [status, tracesRes] = await Promise.all([api.getStatus(), api.getTraces(50)]);
    state.serverConnected = status.connected;
    state.sessions = status.sessions;
    state.traces = tracesRes.traces;
    renderStatusHeader();
    renderSessions();
    renderTraces();
  } catch {
    state.serverConnected = false;
    renderStatusHeader();
  }
}

async function refreshWorkflows(): Promise<void> {
  try {
    const { workflows } = await api.listWorkflows();
    state.workflows = workflows;
    renderWorkflows();
  } catch {
    // Keep existing workflows list if request fails transiently
  }
}

let activeEventSource: EventSource | null = null;

function connectSse(): void {
  if (typeof EventSource === 'undefined') {
    return;
  }

  if (activeEventSource) {
    activeEventSource.close();
    activeEventSource = null;
  }

  const es = new EventSource(buildEventsUrl('', state.authToken));
  activeEventSource = es;

  es.onopen = () => {
    state.sseConnected = true;
    renderStatusHeader();
  };

  es.onerror = () => {
    state.sseConnected = false;
    renderStatusHeader();
  };

  es.addEventListener('snapshot', (ev) => {
    try {
      const payload = JSON.parse((ev as MessageEvent<string>).data) as {
        sessions?: SessionSummary[];
        traces?: TraceEntry[];
      };
      if (Array.isArray(payload.sessions)) {
        state.sessions = payload.sessions;
        state.serverConnected = payload.sessions.length > 0;
        renderSessions();
      }
      if (Array.isArray(payload.traces)) {
        state.traces = payload.traces;
        renderTraces();
      }
      state.sseConnected = true;
      renderStatusHeader();
    } catch {
      // Ignore malformed SSE payload
    }
  });

  es.addEventListener('sessions', (ev) => {
    try {
      const sessions = JSON.parse((ev as MessageEvent<string>).data) as SessionSummary[];
      state.sessions = sessions;
      state.serverConnected = sessions.length > 0;
      renderSessions();
      renderStatusHeader();
    } catch {
      // Ignore malformed SSE payload
    }
  });

  es.addEventListener('trace', (ev) => {
    try {
      const trace = JSON.parse((ev as MessageEvent<string>).data) as TraceEntry;
      state.traces = prependTrace(state.traces, trace, 100);
      renderTraces();
    } catch {
      // Ignore malformed SSE payload
    }
  });
}

btnLangJa.addEventListener('click', () => setLocale('ja'));
btnLangEn.addEventListener('click', () => setLocale('en'));

btnToggleToken.addEventListener('click', () => {
  authTokenInput.type = authTokenInput.type === 'password' ? 'text' : 'password';
  renderLangButtons();
});

sessionSelect.addEventListener('change', () => {
  state.selectedSessionId = sessionSelect.value;
  renderSessions();
});

let authReconnectTimer: ReturnType<typeof setTimeout> | null = null;

authTokenInput.addEventListener('input', () => {
  state.authToken = authTokenInput.value;
  saveStoredAuthToken(state.authToken, storageRef);
  if (authReconnectTimer) {
    clearTimeout(authReconnectTimer);
  }
  authReconnectTimer = setTimeout(() => {
    authReconnectTimer = null;
    connectSse();
    void refreshSnapshotPolling();
    void refreshWorkflows();
  }, 300);
});

function triggerNavigate(): void {
  const url = navigateUrlInput.value.trim();
  if (url) {
    void executeStudioCommand('navigate', { url });
  }
}

byId<HTMLButtonElement>('btnNavigate').addEventListener('click', triggerNavigate);

navigateUrlInput.addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter') {
    ev.preventDefault();
    triggerNavigate();
  }
});

customActionInput.addEventListener('change', () => {
  applyCommandTemplateIfDefault(customActionInput.value);
});

snapshotFilterInput.addEventListener('input', () => {
  state.snapshotFilter = snapshotFilterInput.value;
  renderSnapshotElements();
});

snapshotFilterInput.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && snapshotFilterInput.value) {
    snapshotFilterInput.value = '';
    state.snapshotFilter = '';
    renderSnapshotElements();
  }
});

traceFilterInput.addEventListener('input', () => {
  state.traceFilter = traceFilterInput.value;
  renderTraces();
});

for (const btn of traceStatusButtons) {
  btn.addEventListener('click', () => {
    const next = btn.dataset.traceStatus as TraceStatusFilter | undefined;
    if (!next) return;
    state.traceStatusFilter = next;
    for (const b of traceStatusButtons) {
      const active = b === btn;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', String(active));
    }
    renderTraces();
  });
}

btnExportTraces.addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(state.traces, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `antigravity-traces-${Date.now()}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

btnClearTraces.addEventListener('click', () => {
  state.traces = [];
  renderTraces();
  renderKpiBar();
});

btnDownloadPreview.addEventListener('click', () => {
  if (!state.latestPreviewUrl) return;
  const link = document.createElement('a');
  link.href = state.latestPreviewUrl;
  link.download = `antigravity-capture-${Date.now()}.png`;
  link.click();
});

btnCopyJson.addEventListener('click', async () => {
  const text = commandOutputPre.textContent ?? '';
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    btnCopyJson.textContent = t(state.locale, 'btnCopied');
    setTimeout(() => {
      btnCopyJson.textContent = t(state.locale, 'btnCopyJson');
    }, 1500);
  } catch {
    // Ignore clipboard permission errors
  }
});

byId<HTMLButtonElement>('btnSnapshotOverlay').addEventListener('click', () => {
  void executeStudioCommand('snapshot', { interactiveOnly: true, markOverlay: true });
});

byId<HTMLButtonElement>('btnScreenshotViewport').addEventListener('click', () => {
  void executeStudioCommand('screenshot', { fullPage: false });
});

byId<HTMLButtonElement>('btnScreenshotFull').addEventListener('click', () => {
  void executeStudioCommand('screenshot', { fullPage: true });
});

byId<HTMLButtonElement>('btnConsoleLogs').addEventListener('click', () => {
  void executeStudioCommand('get_console_logs', {});
});

byId<HTMLButtonElement>('btnNetworkLogs').addEventListener('click', () => {
  void executeStudioCommand('get_network_logs', {});
});

customCommandForm.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const action = customActionInput.value.trim();
  if (!action) return;
  try {
    const params = parseJsonParams(customParamsInput.value);
    void executeStudioCommand(action, params);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    renderCommandOutput(action, { error: message }, false);
  }
});

workflowStepsInput.addEventListener('keydown', (ev) => {
  if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') {
    ev.preventDefault();
    createWorkflowForm.requestSubmit();
  }
});

createWorkflowForm.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  workflowFormMsg.textContent = '';

  const name = workflowNameInput.value.trim();
  const description = workflowDescInput.value.trim();
  if (!name) return;

  try {
    const steps = parseWorkflowSteps(workflowStepsInput.value);
    await api.saveWorkflow({
      name,
      ...(description ? { description } : {}),
      steps,
    });
    workflowNameInput.value = '';
    workflowDescInput.value = '';
    workflowFormMsg.textContent = t(state.locale, 'msgWorkflowSaved');
    await refreshWorkflows();
  } catch (err) {
    workflowFormMsg.textContent = err instanceof Error ? err.message : String(err);
  }
});

const THEME_STORAGE_KEY = 'agb_ui_theme';
let currentTheme: 'dark' | 'light' =
  storageRef?.getItem(THEME_STORAGE_KEY) === 'light' ? 'light' : 'dark';

function applyTheme(theme: 'dark' | 'light'): void {
  currentTheme = theme;
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.dataset.theme = theme;
  }
  btnThemeToggle.textContent = theme === 'light' ? '🌙' : '☀️';
  btnThemeToggle.title =
    theme === 'light' ? t(state.locale, 'themeDark') : t(state.locale, 'themeLight');
  try {
    storageRef?.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage errors
  }
}

btnThemeToggle.addEventListener('click', () => {
  applyTheme(currentTheme === 'dark' ? 'light' : 'dark');
});

applyTheme(currentTheme);
applyI18nToDom(state.locale);
renderLangButtons();
renderStatusHeader();
renderKpiBar();
snapshotCount.textContent = t(state.locale, 'countElements', { count: 0 });
commandStatusBadge.textContent = t(state.locale, 'statusIdle');
previewMeta.textContent = t(state.locale, 'previewNoCapture');
void refreshSnapshotPolling();
void refreshWorkflows();
connectSse();

function refreshSessionUptimes(): void {
  if (state.sessions.length === 0) return;
  const now = Date.now();
  for (const el of sessionsGrid.querySelectorAll<HTMLElement>('[data-session-uptime]')) {
    const connectedAt = Number(el.dataset.sessionUptime);
    if (Number.isFinite(connectedAt)) {
      el.textContent = formatUptime(connectedAt, now);
    }
  }
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      if (!state.sseConnected) {
        void refreshSnapshotPolling();
      } else {
        refreshSessionUptimes();
      }
    }
  });
}

setInterval(() => {
  if (typeof document !== 'undefined' && document.hidden) {
    return;
  }
  if (!state.sseConnected) {
    void refreshSnapshotPolling();
  } else {
    refreshSessionUptimes();
  }
}, 5000);
