import type { CommandFeedItem, ExportFormat, RecordedStep } from '../recorder/types.js';
import {
  applyI18nToDom,
  detectDefaultLocale,
  type Locale,
  t,
  UI_LOCALE_STORAGE_KEY,
} from '../shared/i18n.js';

interface StatusPayload {
  connected?: boolean;
  groupId?: number | null;
  profileName?: string;
  sessionId?: string | null;
}

interface RecorderPayload {
  ok?: boolean;
  isRecording?: boolean;
  recordingTabId?: number | null;
  steps?: RecordedStep[];
  error?: string;
}

interface CommandFeedPayload {
  ok?: boolean;
  history?: CommandFeedItem[];
}

interface ExportPayload {
  ok?: boolean;
  format?: ExportFormat;
  code?: string;
}

function $<T extends Element>(selector: string): T {
  const el = document.querySelector<T>(selector);
  if (!el) throw new Error(`Missing DOM element: ${selector}`);
  return el;
}

const themeToggleBtn = $<HTMLButtonElement>('#themeToggleBtn');
const langToggleBtn = $<HTMLButtonElement>('#langToggleBtn');
const statusPill = $<HTMLDivElement>('#statusPill');
const statusText = $<HTMLSpanElement>('#statusText');
const profileMeta = $<HTMLSpanElement>('#profileMeta');
const sessionMeta = $<HTMLSpanElement>('#sessionMeta');

const tabButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.tab-btn'));
const tabPanels = Array.from(document.querySelectorAll<HTMLElement>('.tab-panel'));

const btnSnapOverlay = $<HTMLButtonElement>('#btnSnapOverlay');
const btnClearMarks = $<HTMLButtonElement>('#btnClearMarks');
const feedFeedback = $<HTMLDivElement>('#feedFeedback');
const feedFilterInput = $<HTMLInputElement>('#feedFilterInput');
const btnClearFeed = $<HTMLButtonElement>('#btnClearFeed');
const feedCount = $<HTMLSpanElement>('#feedCount');
const feedList = $<HTMLUListElement>('#feedList');

const recIndicator = $<HTMLSpanElement>('#recIndicator');
const btnRecordStart = $<HTMLButtonElement>('#btnRecordStart');
const btnRecordStop = $<HTMLButtonElement>('#btnRecordStop');
const btnRecordClear = $<HTMLButtonElement>('#btnRecordClear');
const stepCount = $<HTMLSpanElement>('#stepCount');
const stepList = $<HTMLOListElement>('#stepList');
const exportFormatSelect = $<HTMLSelectElement>('#exportFormat');
const exportPreview = $<HTMLTextAreaElement>('#exportPreview');
const btnCopyCode = $<HTMLButtonElement>('#btnCopyCode');
const copyStatus = $<HTMLSpanElement>('#copyStatus');

const runnerActionSelect = $<HTMLSelectElement>('#runnerAction');
const runnerInputGroup = $<HTMLDivElement>('#runnerInputGroup');
const runnerInputLabel = $<HTMLLabelElement>('#runnerInputLabel');
const runnerInput = $<HTMLTextAreaElement>('#runnerInput');
const btnRunQuick = $<HTMLButtonElement>('#btnRunQuick');
const runnerStatus = $<HTMLSpanElement>('#runnerStatus');
const runnerOutput = $<HTMLPreElement>('#runnerOutput');

let currentLocale: Locale = detectDefaultLocale(
  typeof navigator !== 'undefined' ? navigator.language : undefined,
);
let lastStatus: StatusPayload | undefined;
let lastFeedHistory: CommandFeedItem[] = [];
let lastRecorderState: RecorderPayload | undefined;
let currentSteps: RecordedStep[] = [];
let isQuickRunning = false;
let hasRunnerResult = false;
let activeTabName = 'feed';
let exportPreviewDirty = true;

function applyLocale(locale: Locale): void {
  currentLocale = locale;
  applyI18nToDom(locale);
  langToggleBtn.textContent = locale === 'ja' ? 'EN' : '日本語';
  syncRunnerInputs(false);
  if (!hasRunnerResult) {
    runnerOutput.textContent = t(locale, 'outputReady');
  }
  if (lastStatus) {
    updateStatusUI(lastStatus);
  }
  renderCommandFeed(lastFeedHistory);
  if (lastRecorderState) {
    renderRecorderState(lastRecorderState);
  }
}

function formatTime(ts: number): string {
  const d = new Date(ts);
  return d.toTimeString().slice(0, 8);
}

function describeStep(step: RecordedStep): string {
  switch (step.action) {
    case 'navigate':
      return step.url ?? '';
    case 'click':
      return step.selector ?? '';
    case 'type':
      return `${step.selector ?? ''} ← "${step.text ?? ''}"`;
    case 'select':
      return `${step.selector ?? ''} = "${step.value ?? ''}"`;
    case 'press_key':
      return step.selector ? `${step.key ?? ''} (${step.selector})` : (step.key ?? '');
  }
}

function updateStatusUI(status?: StatusPayload): void {
  lastStatus = status;
  const connected = Boolean(status?.connected);
  statusPill.className = `status-pill ${connected ? 'connected' : 'disconnected'}`;
  statusText.textContent = connected
    ? t(currentLocale, 'statusConnected')
    : t(currentLocale, 'statusDisconnected');
  profileMeta.textContent = t(currentLocale, 'metaProfile', {
    name: status?.profileName || 'default',
  });
  sessionMeta.textContent = t(currentLocale, 'metaSession', {
    id: status?.sessionId ? status.sessionId.slice(0, 16) : '-',
  });
}

function renderCommandFeed(history: CommandFeedItem[]): void {
  lastFeedHistory = history;
  const query = feedFilterInput.value.trim().toLowerCase();
  const filtered = query
    ? history.filter((item) =>
        `${item.action} ${item.source ?? ''} ${item.error ?? ''}`.toLowerCase().includes(query),
      )
    : history;

  feedCount.textContent = query ? `${filtered.length}/${history.length}` : String(history.length);
  feedList.replaceChildren();

  if (filtered.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'empty-state';
    empty.textContent =
      history.length === 0 ? t(currentLocale, 'emptyFeed') : t(currentLocale, 'emptyFeedFilter');
    feedList.appendChild(empty);
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const item of filtered) {
    const li = document.createElement('li');
    li.className = 'feed-item';

    const top = document.createElement('div');
    top.className = 'feed-item-top';

    const actionSpan = document.createElement('span');
    actionSpan.className = 'feed-action';
    actionSpan.textContent = item.action;

    const statusBadge = document.createElement('span');
    statusBadge.className = item.success ? 'badge-ok' : 'badge-err';
    statusBadge.textContent = item.success
      ? `OK · ${item.durationMs}ms`
      : `ERR · ${item.durationMs}ms`;

    top.append(actionSpan, statusBadge);

    const meta = document.createElement('div');
    meta.className = 'feed-meta';
    meta.textContent = `${formatTime(item.timestamp)} · ${item.source ?? 'ws'}${item.error ? ` · ${item.error}` : ''}`;

    li.append(top, meta);
    fragment.appendChild(li);
  }
  feedList.appendChild(fragment);
}

function refreshExportPreview(): void {
  const format = exportFormatSelect.value as ExportFormat;
  chrome.runtime.sendMessage(
    { type: 'recorder_export', format },
    (response: ExportPayload | undefined) => {
      if (chrome.runtime.lastError || !response?.ok) {
        exportPreview.value = '';
        return;
      }
      exportPreview.value = response.code ?? '';
    },
  );
}

function renderRecorderState(state?: RecorderPayload): void {
  lastRecorderState = state;
  const isRecording = Boolean(state?.isRecording);
  currentSteps = Array.isArray(state?.steps) ? state.steps : [];

  recIndicator.textContent = isRecording ? 'REC ●' : 'IDLE';
  recIndicator.className = `rec-indicator ${isRecording ? 'active' : ''}`;
  btnRecordStart.disabled = isRecording;
  btnRecordStop.disabled = !isRecording;
  stepCount.textContent = String(currentSteps.length);

  stepList.replaceChildren();
  if (currentSteps.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'empty-state';
    empty.textContent = t(currentLocale, 'emptySteps');
    stepList.appendChild(empty);
  } else {
    const fragment = document.createDocumentFragment();
    currentSteps.forEach((step, idx) => {
      const li = document.createElement('li');
      li.className = 'step-item';

      const top = document.createElement('div');
      top.className = 'step-item-top';

      const actionEl = document.createElement('span');
      actionEl.className = 'step-action';
      actionEl.textContent = `#${idx + 1} ${step.action}`;

      const timeEl = document.createElement('span');
      timeEl.className = 'feed-meta';
      timeEl.textContent = formatTime(step.timestamp);

      top.append(actionEl, timeEl);

      const detail = document.createElement('div');
      detail.className = 'step-detail';
      detail.textContent = describeStep(step);

      li.append(top, detail);
      fragment.appendChild(li);
    });
    stepList.appendChild(fragment);
  }

  if (activeTabName === 'recorder') {
    exportPreviewDirty = false;
    refreshExportPreview();
  } else {
    exportPreviewDirty = true;
  }
}

function switchTab(tabName: string): void {
  activeTabName = tabName;
  for (const btn of tabButtons) {
    const active = btn.dataset.tab === tabName;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  }
  for (const panel of tabPanels) {
    panel.classList.toggle('active', panel.id === `tab-${tabName}`);
  }
  if (tabName === 'recorder' && exportPreviewDirty) {
    exportPreviewDirty = false;
    refreshExportPreview();
  }
}

function syncRunnerInputs(resetValue = false): void {
  const action = runnerActionSelect.value;
  if (action === 'snapshot' || action === 'get_url' || action === 'screenshot') {
    runnerInputGroup.style.display = 'none';
  } else if (action === 'navigate') {
    runnerInputGroup.style.display = 'flex';
    runnerInputLabel.textContent = t(currentLocale, 'labelTargetUrl');
    runnerInput.placeholder = 'https://example.com';
    if (resetValue && !runnerInput.value.trim()) {
      runnerInput.value = 'https://example.com';
    }
  } else if (action === 'click') {
    runnerInputGroup.style.display = 'flex';
    runnerInputLabel.textContent = t(currentLocale, 'labelClickRef');
    runnerInput.placeholder = t(currentLocale, 'placeholderClickRef');
    if (
      resetValue &&
      (!runnerInput.value.trim() ||
        runnerInput.value.trim().startsWith('http') ||
        runnerInput.value.trim() === 'document.title')
    ) {
      runnerInput.value = '@e1';
    }
  } else {
    runnerInputGroup.style.display = 'flex';
    runnerInputLabel.textContent = t(currentLocale, 'labelJsExpr');
    runnerInput.placeholder = 'document.title';
    if (
      resetValue &&
      (!runnerInput.value.trim() ||
        runnerInput.value.trim().startsWith('http') ||
        runnerInput.value.trim().startsWith('@e'))
    ) {
      runnerInput.value = 'document.title';
    }
  }
}

function runBridgeCommand(
  action: string,
  params: Record<string, unknown>,
  onDone: (res: Record<string, unknown>) => void,
): void {
  chrome.runtime.sendMessage(
    { type: 'run_command', action, params },
    (response: Record<string, unknown> | undefined) => {
      if (chrome.runtime.lastError) {
        onDone({ success: false, error: chrome.runtime.lastError.message });
        return;
      }
      onDone(response ?? { success: false, error: 'No response from background' });
    },
  );
}

function executeQuickRunner(): void {
  if (isQuickRunning) return;
  const action = runnerActionSelect.value;
  const rawInput = runnerInput.value.trim();

  let params: Record<string, unknown> = {};
  if (action === 'navigate') {
    if (!rawInput) {
      runnerOutput.textContent = t(currentLocale, 'errEnterUrl');
      return;
    }
    params = { url: rawInput };
  } else if (action === 'snapshot') {
    params = { interactiveOnly: true, markOverlay: false };
  } else if (action === 'screenshot') {
    params = { fullPage: false };
  } else if (action === 'click') {
    if (!rawInput) {
      runnerOutput.textContent = t(currentLocale, 'errEnterTarget');
      return;
    }
    params = rawInput.startsWith('@') ? { ref: rawInput } : { selector: rawInput };
  } else if (action === 'evaluate') {
    if (!rawInput) {
      runnerOutput.textContent = t(currentLocale, 'errEnterJs');
      return;
    }
    params = { code: rawInput };
  }

  isQuickRunning = true;
  btnRunQuick.disabled = true;
  runnerStatus.textContent = t(currentLocale, 'statusRunning');

  runBridgeCommand(action, params, (res) => {
    isQuickRunning = false;
    hasRunnerResult = true;
    btnRunQuick.disabled = false;
    runnerStatus.textContent =
      res.success === false ? t(currentLocale, 'statusFailed') : t(currentLocale, 'statusSuccess');
    runnerOutput.textContent = JSON.stringify(res, null, 2);
  });
}

const UI_THEME_STORAGE_KEY = 'agb_ui_theme';
let currentTheme: 'dark' | 'light' = 'dark';

function applyTheme(theme: 'dark' | 'light'): void {
  currentTheme = theme;
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.dataset.theme = theme;
  }
  themeToggleBtn.textContent = theme === 'light' ? '🌙' : '☀️';
}

themeToggleBtn.addEventListener('click', () => {
  const next = currentTheme === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  void chrome.storage.local.set({ [UI_THEME_STORAGE_KEY]: next });
});

langToggleBtn.addEventListener('click', () => {
  const next: Locale = currentLocale === 'ja' ? 'en' : 'ja';
  applyLocale(next);
  void chrome.storage.local.set({ [UI_LOCALE_STORAGE_KEY]: next });
});

for (const [idx, btn] of tabButtons.entries()) {
  btn.addEventListener('click', () => {
    if (btn.dataset.tab) {
      switchTab(btn.dataset.tab);
    }
  });
  btn.addEventListener('keydown', (ev) => {
    if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
    ev.preventDefault();
    const nextIdx =
      ev.key === 'ArrowRight'
        ? (idx + 1) % tabButtons.length
        : (idx - 1 + tabButtons.length) % tabButtons.length;
    const nextBtn = tabButtons[nextIdx];
    if (nextBtn?.dataset.tab) {
      switchTab(nextBtn.dataset.tab);
      nextBtn.focus();
    }
  });
}

feedFilterInput.addEventListener('input', () => {
  renderCommandFeed(lastFeedHistory);
});

btnClearFeed.addEventListener('click', () => {
  renderCommandFeed([]);
  chrome.runtime.sendMessage({ type: 'clear_command_feed' }, () => {
    void chrome.runtime.lastError;
  });
});

btnSnapOverlay.addEventListener('click', () => {
  btnSnapOverlay.disabled = true;
  feedFeedback.textContent = t(currentLocale, 'feedbackCapturing');
  runBridgeCommand('snapshot', { interactiveOnly: true, markOverlay: true }, (res) => {
    btnSnapOverlay.disabled = false;
    if (res.success === false) {
      feedFeedback.textContent = t(currentLocale, 'feedbackSnapFailed', {
        error: String(res.error ?? 'Unknown error'),
      });
    } else {
      feedFeedback.textContent = t(currentLocale, 'feedbackSnapOk', {
        count: String(res.count ?? 0),
      });
    }
  });
});

btnClearMarks.addEventListener('click', () => {
  btnClearMarks.disabled = true;
  runBridgeCommand('clear_marks', {}, (res) => {
    btnClearMarks.disabled = false;
    feedFeedback.textContent =
      res.success === false
        ? t(currentLocale, 'feedbackClearFailed', {
            error: String(res.error ?? 'Unknown error'),
          })
        : t(currentLocale, 'feedbackClearOk');
  });
});

btnRecordStart.addEventListener('click', () => {
  chrome.runtime.sendMessage(
    { type: 'recorder_start' },
    (response: RecorderPayload | undefined) => {
      if (chrome.runtime.lastError || !response?.ok) {
        recIndicator.textContent = 'ERROR';
        return;
      }
      renderRecorderState(response);
    },
  );
});

btnRecordStop.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'recorder_stop' }, (response: RecorderPayload | undefined) => {
    if (!chrome.runtime.lastError && response?.ok) {
      renderRecorderState(response);
    }
  });
});

btnRecordClear.addEventListener('click', () => {
  chrome.runtime.sendMessage(
    { type: 'recorder_clear' },
    (response: RecorderPayload | undefined) => {
      if (!chrome.runtime.lastError && response?.ok) {
        renderRecorderState(response);
      }
    },
  );
});

exportFormatSelect.addEventListener('change', () => {
  refreshExportPreview();
});

btnCopyCode.addEventListener('click', () => {
  const text = exportPreview.value;
  if (!text) return;
  void navigator.clipboard
    .writeText(text)
    .then(() => {
      copyStatus.textContent = t(currentLocale, 'copied');
      setTimeout(() => {
        copyStatus.textContent = '';
      }, 1800);
    })
    .catch(() => {
      copyStatus.textContent = 'Copy failed';
    });
});

runnerActionSelect.addEventListener('change', () => syncRunnerInputs(true));
btnRunQuick.addEventListener('click', executeQuickRunner);

runnerInput.addEventListener('keydown', (ev) => {
  if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') {
    ev.preventDefault();
    executeQuickRunner();
  }
});

chrome.runtime.onMessage.addListener(
  (
    message: {
      type?: string;
      history?: CommandFeedItem[];
      isRecording?: boolean;
      recordingTabId?: number | null;
      steps?: RecordedStep[];
    } & StatusPayload,
  ) => {
    if (message.type === 'status_update') {
      updateStatusUI(message);
    } else if (message.type === 'command_feed_update' && Array.isArray(message.history)) {
      renderCommandFeed(message.history);
    } else if (message.type === 'recorder_update') {
      renderRecorderState(message);
    }
  },
);

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local') return;
  const next = changes[UI_LOCALE_STORAGE_KEY]?.newValue;
  if (next === 'ja' || next === 'en') {
    applyLocale(next);
  }
  const nextTheme = changes[UI_THEME_STORAGE_KEY]?.newValue;
  if (nextTheme === 'dark' || nextTheme === 'light') {
    applyTheme(nextTheme);
  }
});

async function init(): Promise<void> {
  try {
    const stored = await chrome.storage.local.get({
      [UI_LOCALE_STORAGE_KEY]: '',
      [UI_THEME_STORAGE_KEY]: 'dark',
    });
    applyTheme(stored[UI_THEME_STORAGE_KEY] === 'light' ? 'light' : 'dark');
    const saved = stored[UI_LOCALE_STORAGE_KEY];
    applyLocale(saved === 'ja' || saved === 'en' ? saved : currentLocale);
  } catch {
    applyLocale(currentLocale);
  }

  chrome.runtime.sendMessage({ type: 'get_status' }, (response: StatusPayload | undefined) => {
    if (!chrome.runtime.lastError) {
      updateStatusUI(response);
    }
  });

  chrome.runtime.sendMessage(
    { type: 'get_command_feed' },
    (response: CommandFeedPayload | undefined) => {
      if (!chrome.runtime.lastError && Array.isArray(response?.history)) {
        renderCommandFeed(response.history);
      }
    },
  );

  chrome.runtime.sendMessage(
    { type: 'recorder_get_state' },
    (response: RecorderPayload | undefined) => {
      if (!chrome.runtime.lastError && response?.ok) {
        renderRecorderState(response);
      }
    },
  );
}

void init();
