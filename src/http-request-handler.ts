/** Request routing and authentication for the HTTP transport. */

import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { randomUUID } from "crypto";
import http from "http";
import tls from "tls";
import type { IncomingMessage } from "node:http";
import { getMetricsText } from "./metrics.js";
import { buildProviderManifest } from "./manifest.js";
import {
  completeAuthorizationCodeFlow,
  getOAuthSession,
  buildBindingCookie,
  buildClearBindingCookie,
  getOAuthRedirectUri,
  hasPendingFlow,
  OAuthFlowLimitError,
  readBindingCookie,
  startAuthorizationCodeFlow,
} from "./oauth.js";
import {
  isAuthorizedMcpRequest,
  isAuthorizedMcpApiKeyHeader,
  isUtilityRouteAuthorized,
} from "./mcp-auth.js";
import { authenticateOidcRequest, isOidcEnabled } from "./oidc-auth.js";
import { respondToOidcAuthFailure } from "./oidc-failure-response.js";
import { runWithVerifiedIdentity } from "./request-identity.js";
import { chunkText, writeSseEvent, isTruthy } from "./http-utils.js";
import { searchCourseMaterialsHandler } from "./tools/shared.js";
import { buildServer } from "./server.js";

// Type-only: config.ts reads the environment on import, so the caller loads it.
type Config = (typeof import("./config.js"))["config"];

// Identifies who started an OAuth flow, for the per-client pending cap.
// Behind the trusted TLS proxy every socket is the proxy, so use the address
// it appended last to X-Forwarded-For; otherwise the socket address.
function oauthClientKey(req: IncomingMessage, trustProxyTls: boolean): string {
  if (trustProxyTls) {
    const forwarded = req.headers["x-forwarded-for"];
    const list = (
      Array.isArray(forwarded) ? forwarded.join(",") : (forwarded ?? "")
    )
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    if (list.length) return list[list.length - 1];
  }
  return req.socket.remoteAddress ?? "unknown";
}

function parseUrlOrNull(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

// The host the browser used. Behind the trusted TLS proxy that is the
// forwarded host; without it we cannot tell, so no host redirect happens.
function requestHostOf(
  req: IncomingMessage,
  trustProxyTls: boolean,
): string | null {
  const raw = trustProxyTls
    ? req.headers["x-forwarded-host"]
    : req.headers.host;
  const first = (Array.isArray(raw) ? raw[0] : raw)?.split(",")[0];
  return first?.trim().toLowerCase() || null;
}

/** Build the listener for every HTTP route; `transports` holds live sessions. */
export function createRequestHandler(
  config: Config,
  transports: Map<string, StreamableHTTPServerTransport>,
): http.RequestListener {
  const requestHandler: http.RequestListener = async (req, res) => {
    // Optional mode permits the TLS handshake to complete so clients receive
    // a useful HTTP error. It still requires a trusted client certificate;
    // neither an absent nor an unauthorized certificate may reach handlers.
    if (
      config.oidc.mtlsMode === "optional" &&
      req.socket instanceof tls.TLSSocket
    ) {
      const peerCertificate = req.socket.getPeerCertificate();
      if (!peerCertificate.raw || !req.socket.authorized) {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            error: "client_certificate_required",
            message:
              "A trusted client certificate is required because mTLS is enabled.",
          }),
        );
        return;
      }
    }

    const url = new URL(
      req.url ?? "/",
      `http://localhost:${config.server.port}`,
    );

    // On network-reachable deployments, operational and OAuth-initiation
    // routes require the same credentials as /mcp. Loopback-only deployments
    // keep them open for local tooling.
    const gateUtilityRoute = async (): Promise<boolean> => {
      try {
        const allowed = await isUtilityRouteAuthorized(req, {
          host: config.server.host,
          trustProxyTls: config.server.trustProxyTls,
          mcpApiKey: config.security.mcpApiKey,
          oidcEnabled: isOidcEnabled(config.oidc),
          authenticateOidc: (r) => authenticateOidcRequest(r, config.oidc),
        });
        if (!allowed) {
          res.writeHead(401, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "unauthorized" }));
        }
        return allowed;
      } catch (authError) {
        respondToOidcAuthFailure(res, authError);
        return false;
      }
    };

    // ── Liveness probe (no auth, for container health checks) ──
    if (req.method === "GET" && url.pathname === "/health/live") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ status: "ok" }));
      return;
    }

    // ── Health (auth-gated for external access) ──
    if (req.method === "GET" && url.pathname === "/health") {
      if (!(await gateUtilityRoute())) return;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ status: "ok" }));
      return;
    }

    // ── Prometheus metrics ──
    if (req.method === "GET" && url.pathname === "/metrics") {
      if (!(await gateUtilityRoute())) return;
      res.writeHead(200, { "Content-Type": "text/plain; version=0.0.4" });
      res.end(getMetricsText());
      return;
    }

    // ── Provider manifest ──
    if (req.method === "GET" && url.pathname === "/manifest") {
      if (!(await gateUtilityRoute())) return;
      const baseUrl =
        config.server.publicBaseUrl ?? `http://localhost:${config.server.port}`;
      const manifest = buildProviderManifest(baseUrl);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(manifest));
      return;
    }

    // ── OAuth authorization code flow ──
    if (req.method === "GET" && url.pathname === "/oauth/authorize") {
      // Browser-initiated flow: allow without API auth for browser navigation.
      // JSON format (programmatic) still requires utility route auth.
      const format = url.searchParams.get("format");
      const bindToBrowser = format !== "json";

      if (!bindToBrowser && !(await gateUtilityRoute())) return;

      if (bindToBrowser) {
        // The cookie is host-only, so start the flow on the host the
        // authorization server will send the browser back to.
        const requestHost = requestHostOf(req, config.server.trustProxyTls);
        const callbackOrigin = parseUrlOrNull(getOAuthRedirectUri());
        if (
          requestHost &&
          callbackOrigin &&
          requestHost !== callbackOrigin.host.toLowerCase()
        ) {
          res.writeHead(302, {
            Location: `${callbackOrigin.origin}${url.pathname}${url.search}`,
          });
          res.end();
          return;
        }
      }
      let flow: ReturnType<typeof startAuthorizationCodeFlow>;
      try {
        flow = startAuthorizationCodeFlow(
          oauthClientKey(req, config.server.trustProxyTls),
          { bindToBrowser },
        );
      } catch (flowError) {
        if (flowError instanceof OAuthFlowLimitError) {
          res.writeHead(429, {
            "Content-Type": "application/json",
            "Retry-After": "60",
          });
          res.end(JSON.stringify({ error: "too_many_requests" }));
          return;
        }
        throw flowError;
      }

      if (format === "json") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            authorizationUrl: flow.authorizationUrl,
            state: flow.state,
            redirectUri: flow.redirectUri,
          }),
        );
        return;
      }

      const redirectHeaders: Record<string, string> = {
        Location: flow.authorizationUrl,
      };
      if (flow.bindingNonce) {
        redirectHeaders["Set-Cookie"] = buildBindingCookie(
          flow.state,
          flow.bindingNonce,
        );
      }
      res.writeHead(302, redirectHeaders);
      res.end();
      return;
    }

    // ── OAuth callback ──
    if (req.method === "GET" && url.pathname === "/oauth/callback") {
      // Browser callback (from Blackboard redirect) must work without API auth.
      // The state+cookie binding provides CSRF protection for browser flows.
      // JSON programmatic flow still requires utility route auth (handled above).
      const format = url.searchParams.get("format");
      const isBrowserCallback = format !== "json";

      if (!isBrowserCallback && !(await gateUtilityRoute())) return;

      const error = url.searchParams.get("error");
      const code = url.searchParams.get("code");
      const state = url.searchParams.get("state");

      if (error) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            error,
            message: "OAuth authorization was denied by the provider.",
          }),
        );
        return;
      }

      if (!code || !state) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            error: "invalid_request",
            message: "Missing OAuth code or state.",
          }),
        );
        return;
      }

      // The binding cookie is single-use; clear only this flow's cookie, and
      // only when the state names a pending flow.
      if (hasPendingFlow(state)) {
        res.setHeader("Set-Cookie", buildClearBindingCookie(state));
      }

      try {
        const session = await completeAuthorizationCodeFlow({
          code,
          state,
          bindingNonce: readBindingCookie(req.headers.cookie, state),
        });
        const stored = getOAuthSession(session.sessionId);

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            success: true,
            sessionId: session.sessionId,
            tokenType: stored?.token.tokenType ?? session.token.tokenType,
            expiresAt: stored?.token.expiresAt ?? session.token.expiresAt,
            scope: stored?.token.scope ?? session.token.scope,
            refreshable: Boolean(
              stored?.token.refreshToken ?? session.token.refreshToken,
            ),
          }),
        );
      } catch {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "oauth_exchange_failed" }));
      }

      return;
    }

    // ── Dedicated SSE endpoint: search_course_materials ──
    if (
      req.method === "GET" &&
      url.pathname === "/sse/search-course-materials"
    ) {
      // Same gate as /mcp — this route builds caller_identity straight from
      // query parameters with no other verification, so without this check
      // it would accept forged identity claims from anyone who can reach it.
      let verifiedIdentity:
        Awaited<ReturnType<typeof authenticateOidcRequest>> | undefined;
      if (isOidcEnabled(config.oidc)) {
        try {
          verifiedIdentity = await authenticateOidcRequest(req, config.oidc);
        } catch (authError) {
          respondToOidcAuthFailure(res, authError);
          return;
        }
        if (!isAuthorizedMcpApiKeyHeader(req, config.security.mcpApiKey)) {
          res.writeHead(401, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              error: "unauthorized",
              message: "Missing or invalid X-MCP-API-Key header.",
            }),
          );
          return;
        }
      } else if (!isAuthorizedMcpRequest(req, config.security.mcpApiKey)) {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            error: "unauthorized",
            message:
              "Missing or invalid Authorization: Bearer <MCP_API_KEY> header.",
          }),
        );
        return;
      }

      const query = url.searchParams.get("query")?.trim();
      if (!query) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            error: "Missing required query parameter: query",
            example:
              "/sse/search-course-materials?query=syllabus&userId=student-1&role=student",
          }),
        );
        return;
      }

      const roleRaw = (
        verifiedIdentity?.role ??
        url.searchParams.get("role") ??
        "student"
      ).toLowerCase();
      const role =
        roleRaw === "instructor" || roleRaw === "admin" || roleRaw === "parent"
          ? roleRaw
          : "student";

      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      });

      writeSseEvent(res, "start", {
        tool: "search_course_materials",
        query,
        role,
      });

      try {
        writeSseEvent(res, "status", { step: "authorizing" });

        const invoke = (): ReturnType<typeof searchCourseMaterialsHandler> =>
          searchCourseMaterialsHandler({
            caller_identity: verifiedIdentity ?? {
              userId: url.searchParams.get("userId") ?? "sse-user",
              role,
              ferpa_authorized: isTruthy(
                url.searchParams.get("ferpa_authorized"),
              ),
              clientApp: url.searchParams.get("clientApp") ?? "bb-mcp-sse",
            },
            query,
            courseId: url.searchParams.get("courseId") ?? undefined,
          });
        const result = verifiedIdentity
          ? await runWithVerifiedIdentity(verifiedIdentity, invoke)
          : await invoke();

        const textResult =
          result.content[0]?.type === "text"
            ? result.content[0].text
            : JSON.stringify(result);

        const chunks = chunkText(textResult);
        writeSseEvent(res, "status", {
          step: "streaming",
          chunks: chunks.length,
        });

        chunks.forEach((chunk, index) => {
          writeSseEvent(res, "chunk", {
            index,
            total: chunks.length,
            text: chunk,
          });
        });

        writeSseEvent(res, "complete", {
          success: true,
          chunks: chunks.length,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        writeSseEvent(res, "error", {
          success: false,
          message,
        });
      }

      res.end();
      return;
    }

    // ── MCP endpoint ──
    if (url.pathname === "/mcp") {
      let verifiedIdentity:
        Awaited<ReturnType<typeof authenticateOidcRequest>> | undefined;
      if (isOidcEnabled(config.oidc)) {
        try {
          verifiedIdentity = await authenticateOidcRequest(req, {
            ...config.oidc,
            trustProxyTls: config.server.trustProxyTls,
          });
        } catch (authError) {
          respondToOidcAuthFailure(res, authError);
          return;
        }
        if (!isAuthorizedMcpApiKeyHeader(req, config.security.mcpApiKey)) {
          res.writeHead(401, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              error: "unauthorized",
              message: "Missing or invalid X-MCP-API-Key header.",
            }),
          );
          return;
        }
      } else if (!isAuthorizedMcpRequest(req, config.security.mcpApiKey)) {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            error: "unauthorized",
            message:
              "Missing or invalid Authorization: Bearer <MCP_API_KEY> header.",
          }),
        );
        return;
      }

      // GET → SSE stream for existing session
      if (req.method === "GET") {
        const sessionId = url.searchParams.get("sessionId");
        if (!sessionId || !transports.has(sessionId)) {
          res.writeHead(404);
          res.end("Session not found");
          return;
        }
        const transport = transports.get(sessionId)!;
        if (verifiedIdentity) {
          await runWithVerifiedIdentity(verifiedIdentity, () =>
            transport.handleRequest(req, res),
          );
        } else {
          await transport.handleRequest(req, res);
        }
        return;
      }

      // DELETE → cleanup session
      if (req.method === "DELETE") {
        const sessionId = url.searchParams.get("sessionId");
        if (sessionId && transports.has(sessionId)) {
          transports.delete(sessionId);
        }
        res.writeHead(200);
        res.end("OK");
        return;
      }

      // POST → new session or message on existing session
      if (req.method === "POST") {
        const sessionId =
          url.searchParams.get("sessionId") ??
          (req.headers["mcp-session-id"] as string | undefined);

        if (sessionId && transports.has(sessionId)) {
          // Existing session
          const transport = transports.get(sessionId)!;
          if (verifiedIdentity) {
            await runWithVerifiedIdentity(verifiedIdentity, () =>
              transport.handleRequest(req, res),
            );
          } else {
            await transport.handleRequest(req, res);
          }
          return;
        }

        // New session
        const newSessionId = randomUUID();
        const transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: () => newSessionId,
          onsessioninitialized: (id) => {
            transports.set(id, transport);
          },
        });

        transport.onclose = () => {
          transports.delete(newSessionId);
        };

        const mcpServer = buildServer();
        await mcpServer.connect(transport);
        if (verifiedIdentity) {
          await runWithVerifiedIdentity(verifiedIdentity, () =>
            transport.handleRequest(req, res),
          );
        } else {
          await transport.handleRequest(req, res);
        }
        return;
      }

      res.writeHead(405);
      res.end("Method Not Allowed");
      return;
    }

    res.writeHead(404);
    res.end("Not Found");
  };

  return requestHandler;
}
