import type { SnapshotElement } from '@antigravity-bridge/protocol';
import { resolveTab } from '../../background/tab-group.js';
import type { CommandResult } from '../scripting/types.js';

export function resolveSelector(
  params: Record<string, unknown>,
  selectorKey = 'selector',
  refKey = 'ref',
): string | undefined {
  const selector = params[selectorKey];
  if (typeof selector === 'string' && selector.trim()) {
    return selector;
  }
  const ref = params[refKey];
  if (typeof ref === 'string' && ref.trim()) {
    const escaped = ref.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    return `[data-agb-ref="${escaped}"]`;
  }
  return undefined;
}

interface SnapshotScriptResult {
  url: string;
  title: string;
  elements: SnapshotElement[];
  overlayRendered: boolean;
}

export async function cmdSnapshot(params: Record<string, unknown>): Promise<CommandResult> {
  const interactiveOnly =
    params.interactiveOnly === undefined ? true : Boolean(params.interactiveOnly);
  const markOverlay = Boolean(params.markOverlay);
  const maxElements =
    typeof params.maxElements === 'number' && params.maxElements > 0
      ? Math.floor(params.maxElements)
      : 150;
  const includeShadowDom =
    params.includeShadowDom === undefined ? true : Boolean(params.includeShadowDom);
  const allFrames = Boolean(params.allFrames);

  const tab = await resolveTab(params);
  if (tab.id === undefined) return { success: false, error: 'Resolved tab has no ID' };

  const results = await chrome.scripting.executeScript({
    target: { tabId: tab.id, ...(allFrames ? { allFrames: true } : {}) },
    func: (
      onlyInteractive: boolean,
      renderOverlay: boolean,
      limit: number,
      withShadowDom: boolean,
    ): SnapshotScriptResult => {
      const OVERLAY_ID = '__agb_som_overlay__';
      const existingOverlay = document.getElementById(OVERLAY_ID);
      if (existingOverlay) {
        existingOverlay.remove();
      }

      const rawElements: HTMLElement[] = [];
      const staleRefElements: Element[] = [];
      const labelMapByRoot = new Map<Document | ShadowRoot, Map<string, string>>();
      const whitespaceRe = /\s+/g;

      const isCandidate = (node: Element): boolean => {
        const tag = node.tagName;
        if (
          tag === 'BUTTON' ||
          tag === 'INPUT' ||
          tag === 'SELECT' ||
          tag === 'TEXTAREA' ||
          tag === 'SUMMARY'
        ) {
          return true;
        }
        if (tag === 'A' && node.hasAttribute('href')) {
          return true;
        }
        if (
          !onlyInteractive &&
          tag.length === 2 &&
          tag.charCodeAt(0) === 72 &&
          tag.charCodeAt(1) >= 49 &&
          tag.charCodeAt(1) <= 54
        ) {
          return true;
        }
        return (
          node.hasAttribute('role') ||
          node.getAttribute('contenteditable') === 'true' ||
          node.hasAttribute('onclick')
        );
      };

      const readPlainText = (node: HTMLElement): string => {
        if (node.childElementCount === 0) {
          return node.textContent || '';
        }
        return node.innerText || node.textContent || '';
      };

      const indexLabelsForRoot = (root: Document | ShadowRoot): Map<string, string> => {
        let map = labelMapByRoot.get(root);
        if (map) return map;
        map = new Map<string, string>();
        const labels = root.querySelectorAll<HTMLLabelElement>('label[for]');
        for (let i = 0; i < labels.length; i++) {
          const lbl = labels[i];
          if (!lbl) continue;
          const forId = lbl.getAttribute('for');
          if (forId && !map.has(forId)) {
            const text = readPlainText(lbl).trim();
            if (text) {
              map.set(forId, text);
            }
          }
        }
        labelMapByRoot.set(root, map);
        return map;
      };

      // Single-pass collection (and deferred stale-ref clearing to avoid mid-read DOM writes)
      const collectElements = (root: Document | ShadowRoot): void => {
        if (!withShadowDom) {
          const interactiveSelectors =
            'a[href], button, input, select, textarea, summary, [role], [contenteditable="true"], [onclick]';
          const query = onlyInteractive
            ? interactiveSelectors
            : `${interactiveSelectors}, h1, h2, h3, h4, h5, h6`;
          const prevRefs = root.querySelectorAll('[data-agb-ref]');
          for (let i = 0; i < prevRefs.length; i++) {
            const el = prevRefs[i];
            if (el) staleRefElements.push(el);
          }
          const matched = root.querySelectorAll<HTMLElement>(query);
          for (let i = 0; i < matched.length; i++) {
            const el = matched[i];
            if (el) rawElements.push(el);
          }
          return;
        }

        const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
        let node = walker.nextNode() as Element | null;
        while (node) {
          if (node.hasAttribute('data-agb-ref')) {
            staleRefElements.push(node);
          }
          if (isCandidate(node)) {
            rawElements.push(node as HTMLElement);
          }
          if (node.shadowRoot) {
            collectElements(node.shadowRoot);
          }
          node = walker.nextNode() as Element | null;
        }
      };
      collectElements(document);

      const inferRole = (el: HTMLElement, tag: string): string => {
        const explicitRole = el.getAttribute('role');
        if (explicitRole) return explicitRole;
        if (tag === 'a') return 'link';
        if (tag === 'button') return 'button';
        if (tag === 'select') return 'combobox';
        if (tag === 'textarea') return 'textbox';
        if (tag === 'summary') return 'button';
        if (tag === 'input') {
          const inputType = (el as HTMLInputElement).type?.toLowerCase() || 'text';
          if (inputType === 'checkbox') return 'checkbox';
          if (inputType === 'radio') return 'radio';
          if (inputType === 'submit' || inputType === 'button' || inputType === 'reset') {
            return 'button';
          }
          return 'textbox';
        }
        if (tag.length === 2 && tag[0] === 'h' && tag >= 'h1' && tag <= 'h6') return 'heading';
        if (el.isContentEditable) return 'textbox';
        return tag;
      };

      const inferLabel = (el: HTMLElement, normalizedText: string): string => {
        const ariaLabel = el.getAttribute('aria-label')?.trim();
        if (ariaLabel) return ariaLabel;

        const rootNode = el.getRootNode();
        const scope =
          rootNode instanceof Document || rootNode instanceof ShadowRoot ? rootNode : document;

        const labelledBy = el.getAttribute('aria-labelledby');
        if (labelledBy) {
          const labelText = labelledBy
            .split(/\s+/)
            .map((id) => {
              const refEl =
                scope.querySelector<HTMLElement>(`#${CSS.escape(id)}`) ??
                document.getElementById(id);
              return refEl ? readPlainText(refEl).trim() : '';
            })
            .filter(Boolean)
            .join(' ');
          if (labelText) return labelText;
        }

        if (el.id) {
          const labelMap = indexLabelsForRoot(scope);
          const explicitText = labelMap.get(el.id);
          if (explicitText) return explicitText;
        }

        const parentLabel = el.closest('label');
        if (parentLabel) {
          const text = readPlainText(parentLabel).trim();
          if (text) return text;
        }

        const title = el.getAttribute('title')?.trim();
        if (title) return title;

        const alt = el.getAttribute('alt')?.trim();
        if (alt) return alt;

        const placeholder = (el as Partial<HTMLInputElement>).placeholder?.trim();
        if (placeholder) return placeholder;

        return normalizedText.slice(0, 120);
      };

      // Phase 1: Pure READ pass (no DOM mutations — zero forced synchronous reflows)
      const seen = new Set<HTMLElement>();
      const collected: SnapshotElement[] = [];
      const refTargets: Array<{ el: HTMLElement; ref: string; left: number; top: number }> = [];

      let refCounter = 0;
      for (let i = 0; i < rawElements.length; i++) {
        const el = rawElements[i];
        if (!el || seen.has(el)) continue;
        seen.add(el);
        if (collected.length >= limit) break;

        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;

        const style = window.getComputedStyle(el);
        if (style.visibility === 'hidden' || style.display === 'none' || style.opacity === '0') {
          continue;
        }

        refCounter += 1;
        const ref = `@e${refCounter}`;
        refTargets.push({ el, ref, left: rect.left, top: rect.top });

        const tagName = el.tagName.toLowerCase();
        const inputEl = el as Partial<HTMLInputElement & HTMLAnchorElement>;
        const textSource = tagName === 'input' ? '' : readPlainText(el);
        const rawText = textSource ? textSource.replace(whitespaceRe, ' ').trim() : '';
        const text = rawText.slice(0, 200);
        const label = inferLabel(el, rawText);

        const item: SnapshotElement = {
          ref,
          role: inferRole(el, tagName),
          tagName,
          label,
          text,
          visible: true,
          rect: {
            x: Math.round(rect.x),
            y: Math.round(rect.y),
            width: Math.round(rect.width),
            height: Math.round(rect.height),
          },
        };

        if (typeof inputEl.value === 'string' && inputEl.value.length > 0) {
          item.value = inputEl.value;
        }
        if (typeof inputEl.placeholder === 'string' && inputEl.placeholder.length > 0) {
          item.placeholder = inputEl.placeholder;
        }
        if (tagName === 'a' && typeof inputEl.href === 'string' && inputEl.href.length > 0) {
          item.href = inputEl.href;
        }
        if (
          typeof inputEl.checked === 'boolean' &&
          (inputEl.type === 'checkbox' || inputEl.type === 'radio')
        ) {
          item.checked = inputEl.checked;
        }
        if (typeof inputEl.disabled === 'boolean' && inputEl.disabled) {
          item.disabled = true;
        }

        collected.push(item);
      }

      // Phase 2: Pure WRITE pass (batch remove stale refs, assign new refs, build overlay)
      const assignedElements = new Set<Element>();
      for (let i = 0; i < refTargets.length; i++) {
        const entry = refTargets[i];
        if (!entry) continue;
        assignedElements.add(entry.el);
        entry.el.setAttribute('data-agb-ref', entry.ref);
      }
      for (let i = 0; i < staleRefElements.length; i++) {
        const staleEl = staleRefElements[i];
        if (staleEl && !assignedElements.has(staleEl)) {
          staleEl.removeAttribute('data-agb-ref');
        }
      }

      let overlayRendered = false;
      if (renderOverlay) {
        const overlayContainer = document.createElement('div');
        overlayContainer.id = OVERLAY_ID;
        overlayContainer.style.cssText =
          'pointer-events: none; position: fixed; inset: 0; z-index: 2147483647;';
        const fragment = document.createDocumentFragment();
        for (let i = 0; i < refTargets.length; i++) {
          const entry = refTargets[i];
          if (!entry) continue;
          const badge = document.createElement('div');
          badge.textContent = entry.ref;
          badge.style.cssText = `position:fixed;left:${Math.max(0, Math.round(entry.left))}px;top:${Math.max(0, Math.round(entry.top))}px;background:#1a73e8;color:#ffffff;font:bold 11px/1.2 monospace;padding:1px 4px;border-radius:3px;box-shadow:0 1px 3px rgba(0,0,0,0.4);z-index:2147483647`;
          fragment.appendChild(badge);
        }
        overlayContainer.appendChild(fragment);
        (document.body || document.documentElement).appendChild(overlayContainer);
        overlayRendered = true;
      }

      return {
        url: location.href,
        title: document.title,
        elements: collected,
        overlayRendered,
      };
    },
    args: [interactiveOnly, markOverlay, maxElements, includeShadowDom],
  });

  let result: SnapshotScriptResult | undefined;
  if (allFrames) {
    const frameResults = results
      .map((r) => r.result as SnapshotScriptResult | undefined)
      .filter((r): r is SnapshotScriptResult => Boolean(r));
    if (frameResults.length > 0) {
      const mergedElements: SnapshotElement[] = [];
      let overlayRendered = false;
      let nextIndex = 1;
      for (const frameRes of frameResults) {
        overlayRendered = overlayRendered || frameRes.overlayRendered;
        for (const el of frameRes.elements) {
          if (mergedElements.length >= maxElements) break;
          mergedElements.push({
            ...el,
            ref: frameResults.length > 1 ? `@e${nextIndex++}` : el.ref,
          });
        }
        if (mergedElements.length >= maxElements) break;
      }
      const topFrame = frameResults[0];
      if (topFrame) {
        result = {
          url: topFrame.url,
          title: topFrame.title,
          elements: mergedElements,
          overlayRendered,
        };
      }
    }
  } else {
    result = results[0]?.result as SnapshotScriptResult | undefined;
  }

  if (!result) {
    return { success: false, error: 'Snapshot failed' };
  }

  let image: string | undefined;
  if (markOverlay && typeof chrome.tabs.captureVisibleTab === 'function') {
    try {
      await chrome.tabs.update(tab.id, { active: true });
      image = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
    } catch {
      // Screenshot capture is optional if tab is not capturable in current context
    }
  }

  return {
    success: true,
    tabId: tab.id,
    url: result.url,
    title: result.title,
    count: result.elements.length,
    elements: result.elements,
    overlayRendered: result.overlayRendered,
    ...(image ? { image } : {}),
  };
}

export async function cmdClearMarks(params: Record<string, unknown>): Promise<CommandResult> {
  const tab = await resolveTab(params);
  if (tab.id === undefined) return { success: false, error: 'Resolved tab has no ID' };

  const results = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: (): { removed: boolean } => {
      const overlay = document.getElementById('__agb_som_overlay__');
      if (overlay) {
        overlay.remove();
        return { removed: true };
      }
      return { removed: false };
    },
  });

  const res = results[0]?.result as { removed: boolean } | undefined;
  return {
    success: true,
    tabId: tab.id,
    removed: res?.removed ?? false,
  };
}
