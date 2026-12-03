import { HelloMessageSchema } from '@antigravity-bridge/protocol';
import type { WebSocket, WebSocketServer } from 'ws';
import type { Logger } from '../logger.js';
import {
  compileAllowedOrigins,
  isAllowedOrigin,
  tokensMatchBuffer,
} from '../middleware/security.js';
import type { SessionManager } from '../services/session-manager.js';

const BEARER_HEADER_RE = /^Bearer\s+(.+)$/i;
const DEFAULT_WS_AUTH_TIMEOUT_MS = 10_000;

function extractBearerToken(headerValue: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  if (!raw) return undefined;
  const match = BEARER_HEADER_RE.exec(raw.trim());
  return match?.[1]?.trim() || undefined;
}

export interface WsHubAuthOptions {
  authToken?: string;
  wsRequireToken?: boolean;
  allowedOrigins?: string[];
  authTimeoutMs?: number;
}

export function attachWsHub(
  wss: WebSocketServer,
  sessionManager: SessionManager,
  logger: Logger,
  authOptions: WsHubAuthOptions = {},
): void {
  const expectedToken = authOptions.authToken?.trim() || undefined;
  const expectedTokenBuf = expectedToken ? Buffer.from(expectedToken, 'utf8') : undefined;
  const requireToken = Boolean(authOptions.wsRequireToken && expectedTokenBuf);
  const compiledAllowedOrigins = compileAllowedOrigins(authOptions.allowedOrigins);
  const authTimeoutMs =
    authOptions.authTimeoutMs !== undefined &&
    Number.isFinite(authOptions.authTimeoutMs) &&
    authOptions.authTimeoutMs > 0
      ? Math.floor(authOptions.authTimeoutMs)
      : DEFAULT_WS_AUTH_TIMEOUT_MS;

  wss.on('connection', (ws: WebSocket, req) => {
    const clientIp = req.socket.remoteAddress;
    const origin = req.headers.origin;
    if (origin !== undefined && !isAllowedOrigin(origin, compiledAllowedOrigins)) {
      logger.warn(
        `Rejected WebSocket connection from ${clientIp ?? 'unknown'}: forbidden origin "${origin}"`,
      );
      ws.close(4003, 'Forbidden origin');
      return;
    }

    const headerToken = requireToken ? extractBearerToken(req.headers.authorization) : undefined;
    let queryToken: string | undefined;
    if (requireToken && !headerToken && req.url?.includes('token=')) {
      try {
        const reqUrl = new URL(req.url, 'http://localhost');
        queryToken = reqUrl.searchParams.get('token')?.trim() || undefined;
      } catch {
        queryToken = undefined;
      }
    }

    const handshakeToken = headerToken ?? queryToken;
    if (
      requireToken &&
      expectedTokenBuf &&
      handshakeToken &&
      !tokensMatchBuffer(expectedTokenBuf, handshakeToken)
    ) {
      logger.warn(`Rejected WebSocket connection from ${clientIp ?? 'unknown'}: invalid token`);
      ws.close(4001, 'Unauthorized');
      return;
    }

    let authenticated = !requireToken || Boolean(handshakeToken && expectedTokenBuf);
    let initialSession = authenticated
      ? sessionManager.registerConnection(ws, clientIp)
      : undefined;

    let authTimer: ReturnType<typeof setTimeout> | undefined;
    const clearAuthTimer = (): void => {
      if (authTimer !== undefined) {
        clearTimeout(authTimer);
        authTimer = undefined;
      }
    };

    if (!authenticated && requireToken && expectedTokenBuf) {
      authTimer = setTimeout(() => {
        authTimer = undefined;
        if (!authenticated && ws.readyState === ws.OPEN) {
          logger.warn(
            `Closing unauthenticated WebSocket connection from ${clientIp ?? 'unknown'}: auth timeout`,
          );
          ws.close(4001, 'Authentication timeout');
        }
      }, authTimeoutMs);
      authTimer.unref?.();
    }

    if (initialSession) {
      logger.ws(`Extension connected (${initialSession.sessionId}) from ${clientIp ?? 'unknown'}`);
      ws.send(
        JSON.stringify({
          type: 'bridge_ready',
          timestamp: Date.now(),
          sessionId: initialSession.sessionId,
        }),
      );
    }

    ws.on('message', (raw) => {
      const text = raw.toString();
      let data: Record<string, unknown>;
      try {
        const parsedJson: unknown = JSON.parse(text);
        if (typeof parsedJson !== 'object' || parsedJson === null || Array.isArray(parsedJson)) {
          logger.warn('Received non-object JSON message from extension');
          return;
        }
        data = parsedJson as Record<string, unknown>;
      } catch {
        logger.warn(`Received non-JSON message from extension: ${text.substring(0, 200)}`);
        return;
      }

      // Handle v2 hello handshake
      if (data.type === 'hello') {
        const parsed = HelloMessageSchema.safeParse(data);
        if (!parsed.success) {
          logger.warn(`Invalid hello payload: ${parsed.error.message}`);
          if (!authenticated) {
            clearAuthTimer();
            ws.close(4001, 'Unauthorized');
          }
          return;
        }

        if (!authenticated && requireToken && expectedTokenBuf) {
          if (!tokensMatchBuffer(expectedTokenBuf, parsed.data.token)) {
            logger.warn(
              `Rejected WebSocket hello from ${clientIp ?? 'unknown'}: invalid or missing token`,
            );
            clearAuthTimer();
            ws.close(4001, 'Unauthorized');
            return;
          }
          authenticated = true;
          clearAuthTimer();
          initialSession = sessionManager.registerConnection(ws, clientIp);
          logger.ws(
            `Extension connected (${initialSession.sessionId}) from ${clientIp ?? 'unknown'}`,
          );
        }

        sessionManager.touchSocket(ws);
        const updated = sessionManager.updateSessionMetadata(ws, {
          sessionId: parsed.data.sessionId,
          profile: parsed.data.profile,
          version: parsed.data.version,
        });
        logger.ws(
          `Handshake hello: session=${updated?.sessionId ?? 'unknown'} profile=${updated?.profile ?? 'default'}`,
        );
        ws.send(
          JSON.stringify({
            type: 'bridge_ready',
            timestamp: Date.now(),
            sessionId: updated?.sessionId,
          }),
        );
        return;
      }

      if (!authenticated) {
        logger.warn(
          `Rejected unauthenticated WebSocket message (${String(data.type ?? 'unknown')})`,
        );
        clearAuthTimer();
        ws.close(4001, 'Unauthorized');
        return;
      }

      sessionManager.touchSocket(ws);

      // Handle keepalive / ping
      if (data.type === 'ping' || data.type === 'keepalive') {
        ws.send(JSON.stringify({ type: 'pong', timestamp: Date.now() }));
        return;
      }

      // Handle command responses
      if (typeof data.id === 'string') {
        const matched = sessionManager.resolveCommandResponse(ws, data);
        if (matched) {
          logger.info(`Response received for command ${data.id}`);
          return;
        }
      }

      logger.warn(`Unhandled message from extension: ${JSON.stringify(data).substring(0, 300)}`);
    });

    ws.on('close', (code, reason) => {
      clearAuthTimer();
      const session = sessionManager.getSessionBySocket(ws);
      if (session) {
        logger.ws(
          `Extension disconnected (${session.sessionId}, code=${code}, reason=${reason.toString() || 'none'})`,
        );
        sessionManager.disconnectSocket(ws);
      }
    });

    ws.on('error', (err) => {
      logger.error(`WebSocket error: ${err.message}`);
    });
  });

  wss.on('error', (err) => {
    logger.error(`WebSocket server error: ${err.message}`);
  });
}
