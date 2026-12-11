/** HTTP response for a failed OIDC authentication. */

import type { ServerResponse } from "node:http";
import { OidcProviderUnavailableError } from "./oidc-auth.js";

/**
 * Respond consistently to OIDC failures without disclosing provider details.
 * Provider/JWKS outages are service failures, not invalid bearer credentials.
 */
export function respondToOidcAuthFailure(
  res: ServerResponse,
  error: unknown,
): void {
  const unavailable = error instanceof OidcProviderUnavailableError;
  const detail = error instanceof Error ? error.message : "Unknown OIDC error";
  console.error(
    JSON.stringify({
      event: "oidc.authentication_failure",
      category: unavailable ? "provider_unavailable" : "invalid_credentials",
      detail,
    }),
  );

  if (unavailable) {
    res.writeHead(503, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        error: "temporarily_unavailable",
        message: "The identity provider is temporarily unavailable.",
      }),
    );
    return;
  }

  res.writeHead(401, {
    "Content-Type": "application/json",
    "WWW-Authenticate": 'Bearer realm="bb-mcp", error="invalid_token"',
  });
  res.end(
    JSON.stringify({
      error: "unauthorized",
      message: "A valid OIDC access token is required.",
    }),
  );
}
