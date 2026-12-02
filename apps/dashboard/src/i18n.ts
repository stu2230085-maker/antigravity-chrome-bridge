export type Locale = 'ja' | 'en';

export const LOCALE_STORAGE_KEY = 'agb_ui_locale';

export const DASHBOARD_MESSAGES = {
  ja: {
    appTitle: 'Antigravity Control Center',
    appSubtitle: 'Chrome Bridge v2.1 • リアルタイムブラウザ自動化',
    statusChecking: '確認中…',
    statusOnline: 'ブリッジ接続中 ({count} セッション)',
    statusWaiting: 'ブリッジ待機中',
    sseConnecting: 'SSE: 接続中',
    sseLive: 'SSE: ライブ',
    ssePolling: 'SSE: ポーリング',
    labelSession: 'セッション',
    sessionAuto: 'auto (デフォルト)',
    labelAuthToken: '認証トークン',
    placeholderAuthToken: 'Bearer トークン (任意)',
    toggleTokenShow: 'トークンを表示',
    toggleTokenHide: 'トークンを隠す',
    btnApiDocs: 'API ドキュメント',
    panelSessionsTitle: '接続中のブラウザプロファイル',
    panelSessionsSubtitle: 'WebSocket 接続中の Chrome 拡張セッション（クリックで操作対象を選択）',
    badgeActiveCount: '{count} 接続中',
    emptySessions: 'Chrome 拡張機能の接続を待機しています…',
    sessionActiveGroup: 'アクティブグループ',
    sessionConnected: '接続済み',
    sessionSelected: '選択中',
    metaSessionId: 'セッションID',
    metaVersion: 'バージョン',
    metaUptime: '稼働時間',
    metaLastSeen: '最終通信',
    panelStudioTitle: 'インタラクティブコマンド & AI スナップショット',
    panelStudioSubtitle: 'クイック実行、@eN 要素の検索・クリック、スクリーンショット確認',
    statusIdle: '待機中',
    statusRunning: '{action} を実行中…',
    statusRunningWorkflow: 'ワークフロー {name} を実行中…',
    statusOk: '{action} • 成功{duration}',
    statusFailed: '{action} • 失敗{duration}',
    btnNavigate: '移動',
    btnSnapshotOverlay: 'AI スナップショット (番号表示)',
    btnScreenshotViewport: 'スクショ (表示領域)',
    btnScreenshotFull: 'スクショ (ページ全体)',
    btnConsoleLogs: 'コンソールログ',
    btnNetworkLogs: 'ネットワークログ',
    labelAction: 'アクション',
    placeholderAction: '例: click, snapshot, evaluate',
    labelJsonParams: 'JSON パラメータ',
    btnRunCommand: 'コマンド実行',
    paneSnapshotTitle: 'インタラクティブ要素 (@eN)',
    placeholderSnapshotFilter: '@eN・役割・テキストで絞込…',
    countElements: '{count} 件',
    countElementsFiltered: '{filtered} / {total} 件',
    thRef: 'Ref',
    thRoleTag: 'ロール / タグ',
    thLabelText: 'ラベル / テキスト',
    thAction: '操作',
    emptySnapshotInit: 'AI スナップショットを実行すると要素一覧が表示されます',
    emptySnapshotNone: '最新の結果にインタラクティブ要素がありません',
    emptySnapshotFilter: '条件に一致する要素がありません',
    btnClickRef: '{ref} をクリック',
    panePreviewTitle: 'ライブプレビュー & JSON 出力',
    previewNoCapture: 'キャプチャ未取得',
    btnDownloadPng: 'PNG 保存',
    btnCopyJson: 'JSON コピー',
    btnCopied: 'コピー完了!',
    previewPlaceholder: 'スクリーンショットのプレビューがここに表示されます',
    panelWorkflowsTitle: '保存済みワークフロー',
    panelWorkflowsSubtitle: '再利用可能なマルチステップ自動化フロー',
    badgeSavedCount: '{count} 件保存',
    emptyWorkflows: '保存済みのワークフローはまだありません',
    workflowStepsCount: ' • {count} ステップ',
    btnRun: '実行',
    btnDelete: '削除',
    createWorkflowHeading: 'Batch JSON からワークフローを作成',
    labelWorkflowName: 'ワークフロー名',
    placeholderWorkflowName: '例: スモークテスト',
    labelWorkflowDesc: '説明 (任意)',
    placeholderWorkflowDesc: 'このワークフローで確認する内容',
    labelWorkflowSteps: 'ステップ JSON (BatchStep の配列・Ctrl+Enter で保存)',
    btnSaveWorkflow: 'ワークフローを保存',
    msgWorkflowSaved: 'ワークフローを保存しました',
    panelTracesTitle: 'ライブ実行トレース',
    panelTracesSubtitle: 'SSE (/api/v2/events) でリアルタイム配信・行クリックでアクション入力',
    badgeTracesCount: '{count} 件',
    badgeTracesFiltered: '{filtered} / {total} 件',
    placeholderTraceFilter: 'アクション・セッションで絞込…',
    filterAll: 'すべて',
    filterOk: '成功',
    filterErr: 'エラー',
    thTime: '時刻',
    thSession: 'セッション',
    thDuration: '所要時間',
    thStatusError: '結果 / エラー',
    emptyTraces: '実行トレースはまだ記録されていません',
    emptyTracesFilter: '条件に一致するトレースがありません',
    kpiSessions: 'アクティブセッション',
    kpiSuccessRate: '成功率',
    kpiAvgLatency: '平均 / P95 レイテンシ',
    kpiWorkflows: '保存ワークフロー',
    themeLight: 'ライト',
    themeDark: 'ダーク',
    recentCommands: '最近のコマンド:',
    btnClearTraces: 'クリア',
    btnExportTraces: 'JSON 保存',
    btnTypeRef: '入力',
  },
  en: {
    appTitle: 'Antigravity Control Center',
    appSubtitle: 'Chrome Bridge v2.1 • Real-Time Browser Automation',
    statusChecking: 'Checking…',
    statusOnline: 'Bridge Online ({count} sessions)',
    statusWaiting: 'Bridge Waiting',
    sseConnecting: 'SSE: Connecting',
    sseLive: 'SSE: Live',
    ssePolling: 'SSE: Polling',
    labelSession: 'Session',
    sessionAuto: 'auto (default)',
    labelAuthToken: 'Auth Token',
    placeholderAuthToken: 'Optional Bearer token',
    toggleTokenShow: 'Show token',
    toggleTokenHide: 'Hide token',
    btnApiDocs: 'API Docs',
    panelSessionsTitle: 'Connected Browser Profiles',
    panelSessionsSubtitle: 'Live Chrome extension sessions over WebSocket (click card to target)',
    badgeActiveCount: '{count} active',
    emptySessions: 'Waiting for Chrome extension connection…',
    sessionActiveGroup: 'Active Group',
    sessionConnected: 'Connected',
    sessionSelected: 'Selected',
    metaSessionId: 'Session ID',
    metaVersion: 'Version',
    metaUptime: 'Uptime',
    metaLastSeen: 'Last Seen',
    panelStudioTitle: 'Interactive Command & AI Snapshot Studio',
    panelStudioSubtitle: 'Run quick commands, filter & click @eN refs, and preview screenshots',
    statusIdle: 'Idle',
    statusRunning: 'Running {action}…',
    statusRunningWorkflow: 'Running workflow {name}…',
    statusOk: '{action} • OK{duration}',
    statusFailed: '{action} • Failed{duration}',
    btnNavigate: 'Navigate',
    btnSnapshotOverlay: 'AI Snapshot (Overlay)',
    btnScreenshotViewport: 'Screenshot (Viewport)',
    btnScreenshotFull: 'Screenshot (Full Page)',
    btnConsoleLogs: 'Console Logs',
    btnNetworkLogs: 'Network Logs',
    labelAction: 'Action',
    placeholderAction: 'e.g. click, snapshot, evaluate',
    labelJsonParams: 'JSON Params',
    btnRunCommand: 'Run Command',
    paneSnapshotTitle: 'Interactive Snapshot (@eN)',
    placeholderSnapshotFilter: 'Filter @eN, role, text…',
    countElements: '{count} elements',
    countElementsFiltered: '{filtered} / {total} elements',
    thRef: 'Ref',
    thRoleTag: 'Role / Tag',
    thLabelText: 'Label / Text',
    thAction: 'Action',
    emptySnapshotInit: 'Run AI Snapshot to inspect interactive elements',
    emptySnapshotNone: 'No interactive snapshot elements in latest result',
    emptySnapshotFilter: 'No matching elements for current filter',
    btnClickRef: 'Click {ref}',
    panePreviewTitle: 'Live Preview & JSON Output',
    previewNoCapture: 'No capture yet',
    btnDownloadPng: 'Save PNG',
    btnCopyJson: 'Copy JSON',
    btnCopied: 'Copied!',
    previewPlaceholder: 'Screenshot preview will appear here',
    panelWorkflowsTitle: 'Saved Workflows',
    panelWorkflowsSubtitle: 'Reusable multi-step batch automations',
    badgeSavedCount: '{count} saved',
    emptyWorkflows: 'No saved workflows yet',
    workflowStepsCount: ' • {count} steps',
    btnRun: 'Run',
    btnDelete: 'Delete',
    createWorkflowHeading: 'Create Workflow from Batch JSON',
    labelWorkflowName: 'Name',
    placeholderWorkflowName: 'e.g. Smoke Test Flow',
    labelWorkflowDesc: 'Description (optional)',
    placeholderWorkflowDesc: 'Short summary of what this workflow checks',
    labelWorkflowSteps: 'Steps JSON (array of BatchStep • Ctrl+Enter to save)',
    btnSaveWorkflow: 'Save Workflow',
    msgWorkflowSaved: 'Workflow saved',
    panelTracesTitle: 'Live Execution Trace Timeline',
    panelTracesSubtitle: 'Streamed via SSE (/api/v2/events) • click a row to load its action',
    badgeTracesCount: '{count} traces',
    badgeTracesFiltered: '{filtered} / {total} traces',
    placeholderTraceFilter: 'Filter action, session…',
    filterAll: 'All',
    filterOk: 'OK',
    filterErr: 'Error',
    thTime: 'Time',
    thSession: 'Session',
    thDuration: 'Duration',
    thStatusError: 'Status / Error',
    emptyTraces: 'No command traces recorded yet',
    emptyTracesFilter: 'No traces match current filter',
    kpiSessions: 'Active Sessions',
    kpiSuccessRate: 'Success Rate',
    kpiAvgLatency: 'Avg / P95 Latency',
    kpiWorkflows: 'Saved Workflows',
    themeLight: 'Light',
    themeDark: 'Dark',
    recentCommands: 'Recent:',
    btnClearTraces: 'Clear',
    btnExportTraces: 'Export JSON',
    btnTypeRef: 'Type',
  },
} as const;

export type DashboardMessageKey = keyof typeof DASHBOARD_MESSAGES.en;

export function detectDefaultLocale(navLang?: string): Locale {
  if (typeof navLang === 'string' && navLang.toLowerCase().startsWith('ja')) {
    return 'ja';
  }
  return 'en';
}

export function loadStoredLocale(storage?: Pick<Storage, 'getItem'>, navLang?: string): Locale {
  try {
    const saved = storage?.getItem(LOCALE_STORAGE_KEY);
    if (saved === 'ja' || saved === 'en') {
      return saved;
    }
  } catch {
    // Ignore storage access errors
  }
  return detectDefaultLocale(navLang);
}

export function saveStoredLocale(locale: Locale, storage?: Pick<Storage, 'setItem'>): void {
  try {
    storage?.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function t(
  locale: Locale,
  key: DashboardMessageKey,
  params?: Record<string, string | number>,
): string {
  const template: string = DASHBOARD_MESSAGES[locale][key] ?? DASHBOARD_MESSAGES.en[key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, name: string) =>
    params[name] !== undefined ? String(params[name]) : `{${name}}`,
  );
}

export function applyI18nToDom(locale: Locale, root: ParentNode = document): void {
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = locale;
  }

  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n]')) {
    const key = el.dataset.i18n as DashboardMessageKey | undefined;
    if (key && key in DASHBOARD_MESSAGES.en) {
      el.textContent = t(locale, key);
    }
  }

  for (const el of root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
    '[data-i18n-placeholder]',
  )) {
    const key = el.dataset.i18nPlaceholder as DashboardMessageKey | undefined;
    if (key && key in DASHBOARD_MESSAGES.en) {
      el.placeholder = t(locale, key);
    }
  }
}
