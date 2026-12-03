import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

export function resolveDashboardDistDir(explicitDir?: string): string {
  if (explicitDir && explicitDir.trim().length > 0) {
    return resolve(explicitDir.trim());
  }

  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    resolve(here, '../../../dashboard/dist'),
    resolve(here, '../../dashboard/dist'),
    resolve(process.cwd(), 'apps/dashboard/dist'),
  ];

  for (const candidate of candidates) {
    if (existsSync(resolve(candidate, 'index.html'))) {
      return candidate;
    }
  }

  return candidates[0] as string;
}

export interface DashboardAsset {
  content: Buffer;
  bytes: Uint8Array<ArrayBuffer>;
  contentType: string;
  etag: string;
  cacheControl: string;
}

interface CachedDashboardAsset extends DashboardAsset {
  filePath: string;
  mtimeMs: number;
  size: number;
  checkedAt: number;
}

const MAX_CACHED_ASSETS = 128;
const STAT_REVALIDATE_MS = 1000;
const assetCache = new Map<string, CachedDashboardAsset>();

export function clearDashboardAssetCache(): void {
  assetCache.clear();
}

function touchCacheEntry(key: string, entry: CachedDashboardAsset): void {
  if (assetCache.size > 1) {
    assetCache.delete(key);
    assetCache.set(key, entry);
  }
}

export function readDashboardAsset(
  dashboardDir: string,
  requestPath: string,
): DashboardAsset | null {
  const queryIdx = requestPath.indexOf('?');
  const pathWithoutQuery = queryIdx === -1 ? requestPath : requestPath.slice(0, queryIdx);
  const cacheKey = `${dashboardDir}\0${pathWithoutQuery}`;
  const now = Date.now();
  const cached = assetCache.get(cacheKey);
  if (cached) {
    if (now - cached.checkedAt < STAT_REVALIDATE_MS) {
      touchCacheEntry(cacheKey, cached);
      return cached;
    }
    try {
      const stat = statSync(cached.filePath);
      if (!stat.isDirectory() && stat.mtimeMs === cached.mtimeMs && stat.size === cached.size) {
        cached.checkedAt = now;
        touchCacheEntry(cacheKey, cached);
        return cached;
      }
    } catch {
      assetCache.delete(cacheKey);
    }
  }

  const normalizedSubPath = pathWithoutQuery.replace(/^\/ui\/?/, '').replace(/^\/+/, '');
  const relativeTarget = normalizedSubPath.length === 0 ? 'index.html' : normalizedSubPath;

  const rootDir = resolve(dashboardDir);

  const candidate = resolve(rootDir, relativeTarget);
  if (candidate !== rootDir && !candidate.startsWith(`${rootDir}${sep}`)) {
    return null;
  }

  let fileToServe = candidate;
  let stat: ReturnType<typeof statSync> | null = null;
  try {
    stat = statSync(fileToServe);
  } catch {
    stat = null;
  }

  let isSpaFallback = false;
  if (!stat || stat.isDirectory()) {
    // Fallback to index.html for SPA subpaths without file extension
    if (!relativeTarget.includes('.')) {
      fileToServe = resolve(rootDir, 'index.html');
      isSpaFallback = true;
      try {
        stat = statSync(fileToServe);
      } catch {
        return null;
      }
    } else {
      return null;
    }
  }

  if (stat.isDirectory()) {
    return null;
  }

  const content = readFileSync(fileToServe);
  const bytes = new Uint8Array(content.byteLength);
  bytes.set(content);
  const ext = extname(fileToServe).toLowerCase();
  const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
  const etag = `W/"${stat.size.toString(16)}-${Math.trunc(stat.mtimeMs).toString(16)}"`;
  const isHashedAsset = !isSpaFallback && relativeTarget.startsWith('assets/');
  const cacheControl = isHashedAsset ? 'public, max-age=31536000, immutable' : 'no-cache';

  const entry: CachedDashboardAsset = {
    content,
    bytes,
    contentType,
    etag,
    cacheControl,
    filePath: fileToServe,
    mtimeMs: stat.mtimeMs,
    size: stat.size,
    checkedAt: now,
  };

  if (assetCache.size >= MAX_CACHED_ASSETS) {
    const oldestKey = assetCache.keys().next().value;
    if (oldestKey !== undefined) {
      assetCache.delete(oldestKey);
    }
  }
  assetCache.set(cacheKey, entry);

  return entry;
}
