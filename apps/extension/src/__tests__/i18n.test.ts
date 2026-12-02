import { describe, expect, it } from 'vitest';
import { deriveDashboardUrl, detectDefaultLocale, EXTENSION_MESSAGES, t } from '../shared/i18n.js';

describe('@antigravity-bridge/extension shared i18n helpers', () => {
  it('maintains complete key parity between ja and en dictionaries', () => {
    expect(Object.keys(EXTENSION_MESSAGES.ja).sort()).toEqual(
      Object.keys(EXTENSION_MESSAGES.en).sort(),
    );
  });

  it('detects default locale and interpolates message parameters', () => {
    expect(detectDefaultLocale('ja')).toBe('ja');
    expect(detectDefaultLocale('ja-JP')).toBe('ja');
    expect(detectDefaultLocale('en-US')).toBe('en');
    expect(detectDefaultLocale(undefined)).toBe('en');

    expect(t('ja', 'profileBadge', { name: 'work' })).toBe('プロファイル: work');
    expect(t('en', 'profileBadge', { name: 'work' })).toBe('Profile: work');
    expect(t('ja', 'feedbackSnapOk', { count: 12 })).toBe('取得完了 (12 要素に番号付与)');
    expect(t('ja', 'btnClearFeed')).toBe('履歴クリア');
    expect(t('en', 'btnClearFeed')).toBe('Clear');
  });

  it('derives the Web Control Center (/ui) URL from WebSocket URLs', () => {
    expect(deriveDashboardUrl('ws://127.0.0.1:8767')).toBe('http://127.0.0.1:8766/ui');
    expect(deriveDashboardUrl('wss://bridge.local:9001')).toBe('https://bridge.local:9000/ui');
    expect(deriveDashboardUrl('invalid-url')).toBe('http://127.0.0.1:8766/ui');
  });
});
