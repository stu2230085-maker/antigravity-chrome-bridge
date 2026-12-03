import { timingSafeEqual } from 'node:crypto';
import type { Context, MiddlewareHandler } from 'hono';
import type { ServerConfig } from '../config.js';

export type SecurityConfig = Pick<
  ServerConfig,
  | 'authToken'
  | 'allowedDomains'
  | 'blockedDomains'
  | 'allowFileUrls'
  | 'rateLimitPerMin'
  | 'trustProxy'
  | 'allowedOrigins'
>;

export type PolicyCheckResult = { allowed: true } | { allowed: false; reason: string };

const BLOCKED_SCHEMES = new Set([
  'chrome:',
  'chrome-extension:',
  'javascript:',
  'vbscript:',
  'devtools:',
  'edge:',
  'data:',
  'blob:',
  'view-source:',
  'filesystem:',
]);

const LOOPBACK_HTTP_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

const SIMPLE_CSRF_MEDIA_TYPES = new Set([
  'text/plain',
  'application/x-www-form-urlencoded',
  'multipart/form-data',
]);

const CHROME_EXTENSION_ORIGIN_RE = /^chrome-extension:\/\/[a-z0-9_-]+$/;
const BEARER_HEADER_RE = /^Bearer\s+(.+)$/i;

export function tokensMatchBuffer(expectedBuf: Buffer, actual: string | undefined | null): boolean {
  if (!actual) return false;
  if (Buffer.byteLength(actual, 'utf8') !== expectedBuf.length) return false;
  const actualBuf = Buffer.from(actual, 'utf8');
  return timingSafeEqual(expectedBuf, actualBuf);
}

export function tokensMatch(expected: string, actual: string | undefined | null): boolean {
  if (!actual) return false;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(actual, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function extractBearerToken(headerValue: string | undefined): string | undefined {
  if (!headerValue) return undefined;
  const match = BEARER_HEADER_RE.exec(headerValue.trim());
  return match?.[1]?.trim() || undefined;
}

export function compileAllowedOrigins(allowedOrigins?: string[]): ReadonlySet<string> | undefined {
  if (!allowedOrigins || allowedOrigins.length === 0) {
    return undefined;
  }
  const set = new Set<string>();
  for (const allowed of allowedOrigins) {
    const normalizedAllowed = allowed.trim().replace(/\/+$/, '').toLowerCase();
    if (normalizedAllowed && normalizedAllowed !== 'null') {
      set.add(normalizedAllowed);
    }
  }
  return set.size > 0 ? set : undefined;
}

export function isAllowedOrigin(
  origin: string,
  allowedOrigins?: string[] | ReadonlySet<string>,
): boolean {
  const normalized = origin.trim().toLowerCase();
  if (!normalized || normalized === 'null') {
    return false;
  }

  if (allowedOrigins) {
    if (Array.isArray(allowedOrigins)) {
      if (allowedOrigins.length > 0) {
        for (const allowed of allowedOrigins) {
          const normalizedAllowed = allowed.trim().replace(/\/+$/, '').toLowerCase();
          if (
            normalizedAllowed &&
            normalizedAllowed !== 'null' &&
            normalized === normalizedAllowed
          ) {
            return true;
          }
        }
      }
    } else if (allowedOrigins.has(normalized)) {
      return true;
    }
  }

  if (CHROME_EXTENSION_ORIGIN_RE.test(normalized)) {
    return true;
  }

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return false;
  }

  if (
    parsed.username !== '' ||
    parsed.password !== '' ||
    parsed.pathname !== '/' ||
    parsed.search !== '' ||
    parsed.hash !== '' ||
    normalized.endsWith('/')
  ) {
    return false;
  }

  if (parsed.protocol === 'http:' && LOOPBACK_HTTP_HOSTS.has(parsed.hostname)) {
    return true;
  }

  return false;
}

const MAX_ORIGIN_CACHE_ENTRIES = 256;

export function createCsrfAndOriginMiddleware(config: SecurityConfig = {}): MiddlewareHandler {
  const compiledAllowedOrigins = compileAllowedOrigins(config.allowedOrigins);
  const originDecisionCache = new Map<string, boolean>();

  return async (c, next) => {
    const origin = c.req.header('origin');
    if (origin !== undefined) {
      let allowed = originDecisionCache.get(origin);
      if (allowed === undefined) {
        allowed = isAllowedOrigin(origin, compiledAllowedOrigins);
        if (originDecisionCache.size >= MAX_ORIGIN_CACHE_ENTRIES) {
          const oldest = originDecisionCache.keys().next().value;
          if (oldest !== undefined) {
            originDecisionCache.delete(oldest);
          }
        }
        originDecisionCache.set(origin, allowed);
      }
      if (!allowed) {
        return c.json({ error: `Forbidden origin: ${origin}` }, 403);
      }
    }

    const method = c.req.method;
    if (method === 'POST' || (method.length === 4 && method.toUpperCase() === 'POST')) {
      const contentType = c.req.header('content-type');
      if (contentType !== undefined) {
        const semiIdx = contentType.indexOf(';');
        const mediaType = (semiIdx === -1 ? contentType : contentType.slice(0, semiIdx))
          .trim()
          .toLowerCase();
        if (SIMPLE_CSRF_MEDIA_TYPES.has(mediaType)) {
          return c.json({ error: 'Unsupported Media Type: application/json is required' }, 415);
        }
      }
    }

    await next();
  };
}

export function createAuthMiddleware(config: Pick<ServerConfig, 'authToken'>): MiddlewareHandler {
  const configuredToken = config.authToken?.trim();
  if (!configuredToken) {
    return async (_c, next) => {
      await next();
    };
  }

  const expectedTokenBuf = Buffer.from(configuredToken, 'utf8');

  return async (c, next) => {
    const bearer = extractBearerToken(c.req.header('authorization'));
    const queryToken = c.req.path === '/api/v2/events' ? c.req.query('token')?.trim() : undefined;
    const provided = bearer ?? queryToken;

    if (!tokensMatchBuffer(expectedTokenBuf, provided)) {
      c.header('WWW-Authenticate', 'Bearer');
      return c.json({ error: 'Unauthorized: invalid or missing Bearer token' }, 401);
    }

    await next();
  };
}

function normalizeHostname(hostname: string): string {
  const lower = hostname.trim().toLowerCase();
  return lower.endsWith('.') ? lower.replace(/\.+$/, '') : lower;
}

export function matchesDomainPattern(hostname: string, pattern: string): boolean {
  const host = normalizeHostname(hostname);
  const normalizedPattern = normalizeHostname(pattern);
  if (!normalizedPattern) return false;

  if (normalizedPattern.startsWith('*.')) {
    const suffix = normalizedPattern.slice(2);
    if (!suffix) return false;
    return host === suffix || host.endsWith(`.${suffix}`);
  }

  return host === normalizedPattern;
}

interface CompiledDomainRule {
  exact: Map<string, string>;
  suffixes: Array<{ suffix: string; dotSuffix: string; pattern: string }>;
  hasRules: boolean;
}

export interface CompiledUrlPolicy {
  allowFileUrls: boolean;
  blocked: CompiledDomainRule;
  allowed: CompiledDomainRule;
}

function compileDomainRule(patterns?: string[]): CompiledDomainRule {
  const exact = new Map<string, string>();
  const suffixes: Array<{ suffix: string; dotSuffix: string; pattern: string }> = [];

  if (patterns) {
    for (const pattern of patterns) {
      const normalized = normalizeHostname(pattern);
      if (!normalized) continue;
      if (normalized.startsWith('*.')) {
        const suffix = normalized.slice(2);
        if (suffix) {
          suffixes.push({ suffix, dotSuffix: `.${suffix}`, pattern });
        }
      } else {
        exact.set(normalized, pattern);
      }
    }
  }

  return {
    exact,
    suffixes,
    hasRules: exact.size > 0 || suffixes.length > 0,
  };
}

function matchCompiledDomain(hostname: string, rule: CompiledDomainRule): string | undefined {
  const exactMatch = rule.exact.get(hostname);
  if (exactMatch !== undefined) {
    return exactMatch;
  }
  for (let i = 0; i < rule.suffixes.length; i++) {
    const entry = rule.suffixes[i];
    if (entry && (hostname === entry.suffix || hostname.endsWith(entry.dotSuffix))) {
      return entry.pattern;
    }
  }
  return undefined;
}

export function compileUrlPolicy(
  config: Pick<ServerConfig, 'allowedDomains' | 'blockedDomains' | 'allowFileUrls'> = {},
): CompiledUrlPolicy {
  return {
    allowFileUrls: Boolean(config.allowFileUrls),
    blocked: compileDomainRule(config.blockedDomains),
    allowed: compileDomainRule(config.allowedDomains),
  };
}

export function validateUrlPolicyWithCompiled(
  rawUrl: string,
  compiled: CompiledUrlPolicy,
): PolicyCheckResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { allowed: false, reason: 'URL cannot be empty' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { allowed: false, reason: `Invalid URL "${trimmed}"` };
  }

  const protocol = parsed.protocol.toLowerCase();

  if (BLOCKED_SCHEMES.has(protocol)) {
    return { allowed: false, reason: `Blocked URL scheme "${protocol}"` };
  }

  if (protocol === 'file:' && !compiled.allowFileUrls) {
    return { allowed: false, reason: 'Blocked URL scheme "file:" (AGB_ALLOW_FILE_URLS is false)' };
  }

  if (
    protocol !== 'http:' &&
    protocol !== 'https:' &&
    protocol !== 'file:' &&
    compiled.allowed.hasRules
  ) {
    return {
      allowed: false,
      reason: `Blocked URL scheme "${protocol}" under allowedDomains policy`,
    };
  }

  if (
    (protocol === 'http:' || protocol === 'https:') &&
    (compiled.blocked.hasRules || compiled.allowed.hasRules)
  ) {
    const hostname = normalizeHostname(parsed.hostname);

    if (compiled.blocked.hasRules) {
      const blockedPattern = matchCompiledDomain(hostname, compiled.blocked);
      if (blockedPattern !== undefined) {
        return {
          allowed: false,
          reason: `Domain "${hostname}" is blocked by policy (${blockedPattern})`,
        };
      }
    }

    if (compiled.allowed.hasRules) {
      const allowedPattern = matchCompiledDomain(hostname, compiled.allowed);
      if (allowedPattern === undefined) {
        return {
          allowed: false,
          reason: `Domain "${hostname}" is not in allowedDomains`,
        };
      }
    }
  }

  return { allowed: true };
}

export function validateUrlPolicy(
  rawUrl: string,
  config: Pick<ServerConfig, 'allowedDomains' | 'blockedDomains' | 'allowFileUrls'>,
): PolicyCheckResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { allowed: false, reason: 'URL cannot be empty' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { allowed: false, reason: `Invalid URL "${trimmed}"` };
  }

  const protocol = parsed.protocol.toLowerCase();

  if (BLOCKED_SCHEMES.has(protocol)) {
    return { allowed: false, reason: `Blocked URL scheme "${protocol}"` };
  }

  if (protocol === 'file:' && !config.allowFileUrls) {
    return { allowed: false, reason: 'Blocked URL scheme "file:" (AGB_ALLOW_FILE_URLS is false)' };
  }

  if (
    protocol !== 'http:' &&
    protocol !== 'https:' &&
    protocol !== 'file:' &&
    config.allowedDomains &&
    config.allowedDomains.length > 0
  ) {
    return {
      allowed: false,
      reason: `Blocked URL scheme "${protocol}" under allowedDomains policy`,
    };
  }

  if (protocol === 'http:' || protocol === 'https:') {
    const hostname = normalizeHostname(parsed.hostname);

    if (config.blockedDomains && config.blockedDomains.length > 0) {
      for (const pattern of config.blockedDomains) {
        if (matchesDomainPattern(hostname, pattern)) {
          return {
            allowed: false,
            reason: `Domain "${hostname}" is blocked by policy (${pattern})`,
          };
        }
      }
    }

    if (config.allowedDomains && config.allowedDomains.length > 0) {
      const matched = config.allowedDomains.some((pattern) =>
        matchesDomainPattern(hostname, pattern),
      );
      if (!matched) {
        return {
          allowed: false,
          reason: `Domain "${hostname}" is not in allowedDomains`,
        };
      }
    }
  }

  return { allowed: true };
}

export function validateCommandPolicyWithCompiled(
  action: string,
  params: Record<string, unknown> = {},
  compiled: CompiledUrlPolicy,
): PolicyCheckResult {
  if (action !== 'navigate' && action !== 'new_tab') {
    return { allowed: true };
  }

  const rawUrl = params.url;
  if (action === 'new_tab' && (rawUrl === undefined || rawUrl === '')) {
    return { allowed: true };
  }

  if (typeof rawUrl !== 'string') {
    return { allowed: true };
  }

  return validateUrlPolicyWithCompiled(rawUrl, compiled);
}

export function validateCommandPolicy(
  action: string,
  params: Record<string, unknown> = {},
  config: Pick<ServerConfig, 'allowedDomains' | 'blockedDomains' | 'allowFileUrls'> = {},
): PolicyCheckResult {
  if (action !== 'navigate' && action !== 'new_tab') {
    return { allowed: true };
  }

  const rawUrl = params.url;
  if (action === 'new_tab' && (rawUrl === undefined || rawUrl === '')) {
    return { allowed: true };
  }

  if (typeof rawUrl !== 'string') {
    return { allowed: true };
  }

  return validateUrlPolicy(rawUrl, config);
}

export function getClientIp(c: Context, trustProxy = false): string {
  if (trustProxy === true) {
    const xff = c.req.header('x-forwarded-for');
    if (xff) {
      const commaIdx = xff.indexOf(',');
      const first = (commaIdx === -1 ? xff : xff.slice(0, commaIdx)).trim();
      if (first) return first;
    }

    const realIp = c.req.header('x-real-ip')?.trim();
    if (realIp) return realIp;
  }

  const incoming = (c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined)
    ?.incoming;
  return incoming?.socket?.remoteAddress ?? 'local';
}

interface RateBucket {
  count: number;
  windowStart: number;
}

export function createRateLimitMiddleware(
  config: Pick<ServerConfig, 'rateLimitPerMin' | 'trustProxy'>,
  windowMs = 60_000,
): MiddlewareHandler {
  const limit = config.rateLimitPerMin;
  if (!limit || limit <= 0) {
    return async (_c, next) => {
      await next();
    };
  }

  const trustProxy = config.trustProxy === true;
  const limitHeader = String(limit);
  const buckets = new Map<string, RateBucket>();

  return async (c, next) => {
    const now = Date.now();
    const ip = getClientIp(c, trustProxy);

    // Prevent unbounded growth on long-lived servers
    if (buckets.size >= 10_000) {
      for (const [key, entry] of buckets) {
        if (now - entry.windowStart >= windowMs) {
          buckets.delete(key);
        }
      }
      if (buckets.size >= 10_000 && !buckets.has(ip)) {
        const oldestKey = buckets.keys().next().value;
        if (oldestKey !== undefined) {
          buckets.delete(oldestKey);
        }
      }
    }

    let bucket = buckets.get(ip);
    if (!bucket || now - bucket.windowStart >= windowMs) {
      bucket = { count: 0, windowStart: now };
      buckets.set(ip, bucket);
    }

    if (bucket.count >= limit) {
      const retryAfterSec = Math.max(1, Math.ceil((bucket.windowStart + windowMs - now) / 1000));
      c.header('Retry-After', String(retryAfterSec));
      c.header('X-RateLimit-Limit', limitHeader);
      c.header('X-RateLimit-Remaining', '0');
      return c.json({ error: 'Too Many Requests: rate limit exceeded' }, 429);
    }

    bucket.count += 1;
    c.header('X-RateLimit-Limit', limitHeader);
    c.header('X-RateLimit-Remaining', String(Math.max(0, limit - bucket.count)));
    await next();
  };
}
