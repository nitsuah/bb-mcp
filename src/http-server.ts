/** HTTP transport startup: configuration checks, TLS setup and listening. */

import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { readFileSync } from "fs";
import http from "http";
import https from "https";
import { pushMetrics } from "./metrics.js";
import { assertSafeMcpAuthConfig, resolveListenHost } from "./mcp-auth.js";
import { isOidcEnabled } from "./oidc-auth.js";
import { createRequestHandler } from "./http-request-handler.js";

// ── HTTP mode (default) ───────────────────────────────────────────────────

export async function startHttpServer(): Promise<void> {
  const { config } = await import("./config.js");

  const tlsConfigured = Boolean(
    config.server.tls.certPath && config.server.tls.keyPath,
  );

  if (config.oidc.mtlsMode !== "disabled" && !isOidcEnabled(config.oidc)) {
    throw new Error(
      "OIDC_MTLS_MODE requires OIDC_ISSUER, OIDC_AUDIENCE and OIDC_JWKS_URI to be configured.",
    );
  }

  if (
    isOidcEnabled(config.oidc) &&
    (!config.oidc.issuer || !config.oidc.audience || !config.oidc.jwksUri)
  ) {
    throw new Error(
      "OIDC is partially configured. Set OIDC_ISSUER, OIDC_AUDIENCE and OIDC_JWKS_URI together.",
    );
  }
  if (
    (config.oidc.mtlsMode === "optional" ||
      config.oidc.mtlsMode === "required") &&
    (!tlsConfigured || !config.oidc.mtlsCaPath)
  ) {
    throw new Error(
      "OIDC_MTLS_MODE=optional|required requires TLS_CERT_PATH, TLS_KEY_PATH and MTLS_CA_PATH (the trusted client-certificate CA bundle). Use OIDC_MTLS_MODE=trusted-proxy with TRUST_PROXY_TLS=true when mTLS terminates at a trusted proxy.",
    );
  }
  if (
    config.oidc.mtlsMode === "trusted-proxy" &&
    !config.server.trustProxyTls
  ) {
    throw new Error(
      "OIDC_MTLS_MODE=trusted-proxy requires TRUST_PROXY_TLS=true so the listener is restricted to loopback.",
    );
  }

  // TRUST_PROXY_TLS isn't just an assertion — it forces the actual listen
  // host to loopback, since a configured HOST would otherwise remain a
  // second, unprotected path straight to this plain-HTTP listener. Loopback
  // blocks remote access, but every process in the same network namespace can
  // still connect; trusted-proxy mode requires all such processes to be trusted.
  const listenHost = resolveListenHost(
    config.server.host,
    config.server.trustProxyTls,
  );
  if (config.server.trustProxyTls && listenHost !== config.server.host) {
    console.warn(
      `TRUST_PROXY_TLS=true overrides HOST ("${config.server.host}") — ` +
        `this server will bind to loopback ("${listenHost}") instead, so ` +
        "remote clients cannot reach it directly, but every process sharing " +
        "the network namespace can connect, so all such processes must be trusted.",
    );
  }

  // Fail closed: refuses to start rather than silently serving an
  // unauthenticated /mcp endpoint, or serving a real MCP_API_KEY over
  // plain HTTP, on a network-reachable host (CWE-306, CWE-319). Only a
  // server actually listening on loopback may skip both — nothing outside
  // the machine (or outside a trusted proxy's shared network namespace,
  // once TRUST_PROXY_TLS has forced the bind above) can reach it there.
  assertSafeMcpAuthConfig({
    host: listenHost,
    mcpApiKey: config.security.mcpApiKey,
    tlsConfigured,
    oidcConfigured:
      isOidcEnabled(config.oidc) &&
      Boolean(
        config.oidc.issuer && config.oidc.audience && config.oidc.jwksUri,
      ),
    trustProxyTls: config.server.trustProxyTls,
  });

  if (!config.security.mcpApiKey && !isOidcEnabled(config.oidc)) {
    console.warn(
      "WARNING: MCP_API_KEY is not set. This is only safe because this " +
        `server is listening on loopback ("${listenHost}"); on any other ` +
        "host this server refuses to start without a key. The /mcp " +
        "endpoint accepts requests from anyone who can reach this port " +
        "with no credential check; tool calls run as the operator-configured " +
        "local identity (BB_LOCAL_ROLE / BB_LOCAL_FERPA_AUTHORIZED, default " +
        "student without FERPA access), never as a caller-supplied identity.",
    );
  }

  // Per-session transports (stateful SSE / streamable HTTP)
  const transports = new Map<string, StreamableHTTPServerTransport>();

  const requestHandler = createRequestHandler(config, transports);

  const httpServer = tlsConfigured
    ? https.createServer(
        {
          cert: readFileSync(config.server.tls.certPath!),
          key: readFileSync(config.server.tls.keyPath!),
          ...(config.oidc.mtlsMode === "required"
            ? {
                requestCert: true,
                rejectUnauthorized: true,
                ca: readFileSync(config.oidc.mtlsCaPath!),
              }
            : config.oidc.mtlsMode === "optional"
              ? // Owner-approved: the request handler rejects unauthorized certificates before any route.
                // nosemgrep: problem-based-packs.insecure-transport.js-node.bypass-tls-verification.bypass-tls-verification
                {
                  requestCert: true,
                  // Complete the TLS handshake only to return a sanitized HTTP 401
                  // for absent/untrusted client certificates in requestHandler.
                  // codeql[js/disabling-certificate-validation]: certificate authorization is enforced before routes
                  rejectUnauthorized: false,
                  ca: readFileSync(config.oidc.mtlsCaPath!),
                }
              : {}),
        },
        requestHandler,
      )
    : http.createServer(requestHandler);

  const scheme = tlsConfigured ? "https" : "http";
  httpServer.listen(config.server.port, listenHost, () => {
    console.log(
      `blackboard-learn-mcp ${scheme.toUpperCase()} server listening on ${listenHost}:${config.server.port}`,
    );
    console.log(
      `  MCP endpoint : ${scheme}://localhost:${config.server.port}/mcp`,
    );
    console.log(
      `  Health       : ${scheme}://localhost:${config.server.port}/health`,
    );
    console.log(
      `  Metrics      : ${scheme}://localhost:${config.server.port}/metrics`,
    );
    console.log(
      `  Manifest     : ${scheme}://localhost:${config.server.port}/manifest`,
    );
  });

  // Push metrics every 60s if configured
  if (config.metrics.pushUrl) {
    setInterval(() => void pushMetrics(), 60_000);
  }
}
