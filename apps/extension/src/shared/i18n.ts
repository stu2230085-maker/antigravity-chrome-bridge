import { DEFAULT_HTTP_PORT } from '@antigravity-bridge/protocol/constants';

export type Locale = 'ja' | 'en';

export const UI_LOCALE_STORAGE_KEY = 'agb_ui_locale';

export const EXTENSION_MESSAGES = {
  ja: {
    // Popup
    statusChecking: '確認中...',
    statusConnected: '接続中',
    statusDisconnected: '未接続',
    statusDetailsConnected: 'サーバーに接続済み',
    statusDetailsDisconnected: 'ブリッジサーバーに接続していません',
    profileBadge: 'プロファイル: {name}',
    labelServerUrl: 'サーバーURL',
    labelProfileName: 'プロファイル名',
    labelAuthToken: '認証トークン (任意)',
    placeholderAuthToken: 'AGB_AUTH_TOKEN (未設定なら空欄)',
    ariaToggleToken: 'トークンの表示を切り替え',
    ariaSwitchLang: '言語を切り替え',
    btnConnect: '接続',
    btnConnecting: '接続中...',
    btnDisconnect: '切断',
    btnOpenSidePanel: 'サイドパネルを開く',
    btnOpenDashboard: 'ダッシュボード (/ui)',
    tabGroupTitle: 'タブグループ',
    tabGroupId: 'グループID: {id}',
    tabGroupAuto: '操作開始時に自動作成されます',
    helpToggle: '使い方',
    helpStep1: 'pnpm start でブリッジサーバーを起動',
    helpStep2: '「接続」ボタンをクリック',
    helpStep3: 'Antigravity からコマンドを送信',
    helpNote: '操作は自動的に「🤖 Antigravity」タブグループ内で行われます。',

    // Side Panel
    spSubtitle: 'サイドパネル v2.1',
    metaProfile: 'プロファイル: {name}',
    metaSession: 'セッション: {id}',
    tabFeed: 'ライブ履歴',
    tabRecorder: '操作レコーダー',
    tabRunner: 'クイック実行',
    cardQuickActions: 'クイック AI アクション',
    btnSnapOverlay: 'AI スナップショット (番号表示)',
    btnClearMarks: '番号表示をクリア',
    cardLiveFeed: 'コマンド実行履歴',
    emptyFeed: '実行されたコマンドはここに表示されます',
    feedbackCapturing: 'AI スナップショットを取得中...',
    feedbackSnapFailed: 'スナップショット失敗: {error}',
    feedbackSnapOk: '取得完了 ({count} 要素に番号付与)',
    feedbackClearFailed: 'クリア失敗: {error}',
    feedbackClearOk: '番号オーバーレイをクリアしました',
    cardRecorderControls: 'レコーダー操作',
    btnRecord: '記録開始',
    btnStop: '停止',
    btnClear: 'クリア',
    cardRecordedSteps: '記録されたステップ',
    emptySteps: '「記録開始」を押してブラウザ操作を記録してください',
    cardWorkflowExporter: 'ワークフロー出力',
    btnCopyCode: 'クリップボードにコピー',
    copied: 'コピーしました!',
    cardQuickRunner: 'クイックコマンド実行',
    labelAction: 'アクション',
    labelTargetUrl: '移動先 URL',
    labelJsExpr: 'JavaScript 式',
    labelClickRef: '要素 Ref または CSS セレクタ',
    placeholderClickRef: '@e1 または button.submit',
    btnExecute: 'コマンドを実行 (Ctrl+Enter)',
    cardOutput: '出力結果',
    outputReady: '待機中',
    statusRunning: '実行中...',
    statusSuccess: '成功',
    statusFailed: '失敗',
    errEnterUrl: 'URL を入力してください。',
    errEnterJs: 'JavaScript コードを入力してください。',
    errEnterTarget: 'Ref (@e1 など) または CSS セレクタを入力してください。',
    ariaToggleTheme: 'テーマを切り替え',
    placeholderFeedFilter: '履歴を検索…',
    btnClearFeed: '履歴クリア',
    emptyFeedFilter: '一致する履歴がありません',
  },
  en: {
    // Popup
    statusChecking: 'Checking...',
    statusConnected: 'Connected',
    statusDisconnected: 'Disconnected',
    statusDetailsConnected: 'Connected to bridge server',
    statusDetailsDisconnected: 'Not connected to bridge server',
    profileBadge: 'Profile: {name}',
    labelServerUrl: 'Server URL',
    labelProfileName: 'Profile Name',
    labelAuthToken: 'Auth Token (optional)',
    placeholderAuthToken: 'AGB_AUTH_TOKEN (leave blank if unset)',
    ariaToggleToken: 'Toggle token visibility',
    ariaSwitchLang: 'Switch language',
    btnConnect: 'Connect',
    btnConnecting: 'Connecting...',
    btnDisconnect: 'Disconnect',
    btnOpenSidePanel: 'Side Panel',
    btnOpenDashboard: 'Dashboard (/ui)',
    tabGroupTitle: 'Tab Group',
    tabGroupId: 'Group ID: {id}',
    tabGroupAuto: 'Created automatically when automation starts',
    helpToggle: 'Quick Help',
    helpStep1: 'Start the bridge server with pnpm start',
    helpStep2: 'Click the Connect button',
    helpStep3: 'Send commands from Antigravity',
    helpNote: 'Actions run automatically inside the "🤖 Antigravity" tab group.',

    // Side Panel
    spSubtitle: 'Side Panel v2.1',
    metaProfile: 'Profile: {name}',
    metaSession: 'Session: {id}',
    tabFeed: 'Live Feed',
    tabRecorder: 'Recorder',
    tabRunner: 'Quick Runner',
    cardQuickActions: 'Quick AI Actions',
    btnSnapOverlay: 'AI Snapshot (Overlay)',
    btnClearMarks: 'Clear Marks',
    cardLiveFeed: 'Live Command Feed',
    emptyFeed: 'Executed commands will appear here',
    feedbackCapturing: 'Capturing AI Snapshot...',
    feedbackSnapFailed: 'Snapshot failed: {error}',
    feedbackSnapOk: 'Snapshot captured ({count} refs marked)',
    feedbackClearFailed: 'Clear failed: {error}',
    feedbackClearOk: 'Overlay marks cleared',
    cardRecorderControls: 'Recorder Controls',
    btnRecord: 'Record',
    btnStop: 'Stop',
    btnClear: 'Clear',
    cardRecordedSteps: 'Recorded Steps',
    emptySteps: 'Press Record to capture browser actions',
    cardWorkflowExporter: 'Workflow Exporter',
    btnCopyCode: 'Copy to Clipboard',
    copied: 'Copied!',
    cardQuickRunner: 'Quick Command Runner',
    labelAction: 'Action',
    labelTargetUrl: 'Target URL',
    labelJsExpr: 'JavaScript Expression',
    labelClickRef: 'Element Ref or CSS Selector',
    placeholderClickRef: '@e1 or button.submit',
    btnExecute: 'Execute Command (Ctrl+Enter)',
    cardOutput: 'Output',
    outputReady: 'Ready.',
    statusRunning: 'Running...',
    statusSuccess: 'Success',
    statusFailed: 'Failed',
    errEnterUrl: 'Please enter a URL.',
    errEnterJs: 'Please enter JavaScript code.',
    errEnterTarget: 'Please enter a ref (e.g. @e1) or CSS selector.',
    ariaToggleTheme: 'Toggle theme',
    placeholderFeedFilter: 'Filter feed…',
    btnClearFeed: 'Clear',
    emptyFeedFilter: 'No matching feed items',
  },
} as const;

export type ExtensionMessageKey = keyof typeof EXTENSION_MESSAGES.en;

export function detectDefaultLocale(navLang?: string): Locale {
  if (typeof navLang === 'string' && navLang.toLowerCase().startsWith('ja')) {
    return 'ja';
  }
  return 'en';
}

export function t(
  locale: Locale,
  key: ExtensionMessageKey,
  params?: Record<string, string | number>,
): string {
  const template: string = EXTENSION_MESSAGES[locale][key] ?? EXTENSION_MESSAGES.en[key];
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
    const key = el.dataset.i18n as ExtensionMessageKey | undefined;
    if (key && key in EXTENSION_MESSAGES.en) {
      el.textContent = t(locale, key);
    }
  }

  for (const el of root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
    '[data-i18n-placeholder]',
  )) {
    const key = el.dataset.i18nPlaceholder as ExtensionMessageKey | undefined;
    if (key && key in EXTENSION_MESSAGES.en) {
      el.placeholder = t(locale, key);
    }
  }

  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n-aria-label]')) {
    const key = el.dataset.i18nAriaLabel as ExtensionMessageKey | undefined;
    if (key && key in EXTENSION_MESSAGES.en) {
      el.setAttribute('aria-label', t(locale, key));
    }
  }
}

export function deriveDashboardUrl(wsUrl: string): string {
  try {
    const parsed = new URL(wsUrl.trim());
    const protocol = parsed.protocol === 'wss:' ? 'https:' : 'http:';
    const wsPort = parsed.port ? Number.parseInt(parsed.port, 10) : NaN;
    const httpPort = Number.isFinite(wsPort) && wsPort > 1 ? wsPort - 1 : DEFAULT_HTTP_PORT;
    return `${protocol}//${parsed.hostname}:${httpPort}/ui`;
  } catch {
    return `http://127.0.0.1:${DEFAULT_HTTP_PORT}/ui`;
  }
}
