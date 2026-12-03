import { DEFAULT_WS_URL } from '@antigravity-bridge/protocol/constants';
import {
  applyI18nToDom,
  deriveDashboardUrl,
  detectDefaultLocale,
  type Locale,
  t,
  UI_LOCALE_STORAGE_KEY,
} from '../shared/i18n.js';

interface StatusPayload {
  connected?: boolean;
  groupId?: number | null;
  profileName?: string;
}

function $<T extends Element>(sel: string): T {
  const el = document.querySelector<T>(sel);
  if (!el) throw new Error(`Missing DOM element: ${sel}`);
  return el;
}

const statusCard = $<HTMLDivElement>('#statusCard');
const statusDot = $<HTMLDivElement>('#statusDot');
const statusLabel = $<HTMLSpanElement>('#statusLabel');
const statusDetails = $<HTMLDivElement>('#statusDetails');
const profileBadge = $<HTMLDivElement>('#profileBadge');
const serverUrlInput = $<HTMLInputElement>('#serverUrl');
const profileNameInput = $<HTMLInputElement>('#profileName');
const authTokenInput = $<HTMLInputElement>('#authToken');
const toggleTokenBtn = $<HTMLButtonElement>('#toggleTokenBtn');
const themeToggleBtn = $<HTMLButtonElement>('#themeToggleBtn');
const langToggleBtn = $<HTMLButtonElement>('#langToggleBtn');
const connectBtn = $<HTMLButtonElement>('#connectBtn');
const connectBtnLabel = $<HTMLSpanElement>('#connectBtnLabel');
const disconnectBtn = $<HTMLButtonElement>('#disconnectBtn');
const openSidePanelBtn = $<HTMLButtonElement>('#openSidePanelBtn');
const openDashboardBtn = $<HTMLButtonElement>('#openDashboardBtn');
const groupInfo = $<HTMLDivElement>('#groupInfo');
const groupText = $<HTMLParagraphElement>('#groupText');

let currentWindowId: number | undefined;
let currentLocale: Locale = detectDefaultLocale(
  typeof navigator !== 'undefined' ? navigator.language : undefined,
);
let lastStatus: StatusPayload | undefined;
let isConnecting = false;

function applyLocale(locale: Locale): void {
  currentLocale = locale;
  applyI18nToDom(locale);
  langToggleBtn.textContent = locale === 'ja' ? 'EN' : '日本語';
  if (lastStatus) {
    updateUI(lastStatus);
  }
}

function updateUI(status?: StatusPayload): void {
  lastStatus = status;
  const connected = Boolean(status?.connected);
  if (connected) {
    isConnecting = false;
  }

  statusCard.className = `status-card ${connected ? 'connected' : 'disconnected'}`;
  statusDot.className = `status-dot ${connected ? 'connected' : 'disconnected'}`;
  statusLabel.textContent = connected
    ? t(currentLocale, 'statusConnected')
    : t(currentLocale, 'statusDisconnected');
  statusDetails.textContent = connected
    ? t(currentLocale, 'statusDetailsConnected')
    : t(currentLocale, 'statusDetailsDisconnected');

  if (status?.profileName) {
    profileBadge.style.display = 'block';
    profileBadge.textContent = t(currentLocale, 'profileBadge', { name: status.profileName });
  } else {
    profileBadge.style.display = 'none';
  }

  connectBtn.disabled = connected || isConnecting;
  connectBtnLabel.textContent = isConnecting
    ? t(currentLocale, 'btnConnecting')
    : t(currentLocale, 'btnConnect');
  disconnectBtn.disabled = !connected;

  if (status?.groupId) {
    groupInfo.style.display = 'block';
    groupText.textContent = t(currentLocale, 'tabGroupId', { id: status.groupId });
  } else {
    groupInfo.style.display = connected ? 'block' : 'none';
    groupText.textContent = t(currentLocale, 'tabGroupAuto');
  }
}

function refreshStatus(): void {
  chrome.runtime.sendMessage({ type: 'get_status' }, (response: StatusPayload | undefined) => {
    if (chrome.runtime.lastError) {
      updateUI({ connected: false });
      return;
    }
    updateUI(response);
  });
}

function triggerConnect(): void {
  if (connectBtn.disabled || isConnecting) return;
  const url = serverUrlInput.value.trim();
  if (!url) {
    serverUrlInput.focus();
    return;
  }
  const profileName = profileNameInput.value.trim() || 'default';
  const authToken = authTokenInput.value.trim();

  isConnecting = true;
  connectBtn.disabled = true;
  connectBtnLabel.textContent = t(currentLocale, 'btnConnecting');

  chrome.runtime.sendMessage(
    {
      type: 'connect',
      serverUrl: url,
      profileName,
      authToken,
    },
    () => {
      void chrome.runtime.lastError;
      setTimeout(() => {
        isConnecting = false;
        refreshStatus();
      }, 400);
    },
  );
}

async function init(): Promise<void> {
  const footerVersion = document.querySelector<HTMLSpanElement>('.footer span');
  const manifestVersion = chrome.runtime.getManifest?.().version;
  if (footerVersion && manifestVersion) {
    footerVersion.textContent = `v${manifestVersion}`;
  }

  const stored = await chrome.storage.local.get({
    serverUrl: DEFAULT_WS_URL,
    profileName: 'default',
    authToken: '',
    [UI_LOCALE_STORAGE_KEY]: '',
    [UI_THEME_STORAGE_KEY]: 'dark',
  });
  applyTheme(stored[UI_THEME_STORAGE_KEY] === 'light' ? 'light' : 'dark');
  serverUrlInput.value =
    typeof stored.serverUrl === 'string' && stored.serverUrl ? stored.serverUrl : DEFAULT_WS_URL;
  profileNameInput.value =
    typeof stored.profileName === 'string' && stored.profileName ? stored.profileName : 'default';
  authTokenInput.value = typeof stored.authToken === 'string' ? stored.authToken : '';

  const savedLocale = stored[UI_LOCALE_STORAGE_KEY];
  applyLocale(savedLocale === 'ja' || savedLocale === 'en' ? savedLocale : currentLocale);

  try {
    const win = await chrome.windows?.getCurrent();
    currentWindowId = win?.id;
  } catch {
    currentWindowId = undefined;
  }

  refreshStatus();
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

toggleTokenBtn.addEventListener('click', () => {
  const show = authTokenInput.type === 'password';
  authTokenInput.type = show ? 'text' : 'password';
  toggleTokenBtn.setAttribute('aria-pressed', String(show));
});

connectBtn.addEventListener('click', triggerConnect);

for (const input of [serverUrlInput, profileNameInput, authTokenInput]) {
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      triggerConnect();
    }
  });
}

disconnectBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'disconnect' }, () => {
    setTimeout(refreshStatus, 300);
  });
});

openSidePanelBtn.addEventListener('click', () => {
  if (chrome.sidePanel?.open && currentWindowId !== undefined) {
    void chrome.sidePanel.open({ windowId: currentWindowId });
    return;
  }
  chrome.windows?.getCurrent((win) => {
    if (win?.id !== undefined && chrome.sidePanel?.open) {
      void chrome.sidePanel.open({ windowId: win.id });
    } else {
      chrome.runtime.sendMessage({ type: 'open_side_panel', windowId: win?.id });
    }
  });
});

openDashboardBtn.addEventListener('click', () => {
  const dashboardUrl = deriveDashboardUrl(serverUrlInput.value || DEFAULT_WS_URL);
  void chrome.tabs.create({ url: dashboardUrl });
});

serverUrlInput.addEventListener('change', () => {
  const url = serverUrlInput.value.trim();
  if (url) {
    chrome.runtime.sendMessage({ type: 'update_server_url', serverUrl: url });
  }
});

profileNameInput.addEventListener('change', () => {
  const profileName = profileNameInput.value.trim() || 'default';
  chrome.runtime.sendMessage({ type: 'update_profile_name', profileName });
});

authTokenInput.addEventListener('change', () => {
  const authToken = authTokenInput.value.trim();
  chrome.runtime.sendMessage({ type: 'update_auth_token', authToken });
});

chrome.runtime.onMessage.addListener((message: { type?: string } & StatusPayload) => {
  if (message.type === 'status_update') {
    updateUI(message);
  }
});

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

void init();
