/**
 * OAuth authorization-code flow helpers with PKCE and managed in-memory sessions.
 */
import axios from "axios";
import { createHash, randomBytes, timingSafeEqual } from "crypto";
import { config } from "./config.js";

export interface OAuthPendingFlow {
  state: string;
  codeVerifier: string;
  createdAt: number;
  redirectUri: string;
  /** Who started the flow (client address); used for the per-client cap. */
  client?: string;
  /**
   * sha256 (hex) of a nonce handed to the browser that started the flow as a
   * cookie. When present, the callback must present the same nonce.
   */
  browserBinding?: string;
}

export interface OAuthTokenSet {
  accessToken: string;
  refreshToken: string | null;
  tokenType: string;
  expiresAt: number;
  scope: string | null;
}

export interface OAuthSessionRecord {
  sessionId: string;
  state: string;
  createdAt: number;
  redirectUri: string;
  token: OAuthTokenSet;
}

interface OAuthTokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  token_type?: string;
  scope?: string;
}

const AUTH_FLOW_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_FLOWS = 100;
// One client may not hold more than this many pending flows, so it cannot
// use up the global capacity on its own.
const MAX_PENDING_FLOWS_PER_CLIENT = 10;
export const pendingFlows = new Map<string, OAuthPendingFlow>();
const oauthSessions = new Map<string, OAuthSessionRecord>();

function toBase64Url(value: Buffer): string {
  return value
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function sha256Base64Url(value: string): string {
  return createHash("sha256").update(value).digest("base64url");
}

function now(): number {
  return Date.now();
}

function getAuthorizationEndpoint(): string {
  return `${config.bb.baseUrl}${config.oauth.authorizationPath}`;
}

function getTokenEndpoint(): string {
  return `${config.bb.baseUrl}${config.oauth.tokenPath}`;
}

function getRedirectUri(): string {
  return (
    config.oauth.redirectUri ??
    `${config.server.publicBaseUrl ?? `http://localhost:${config.server.port}`}/oauth/callback`
  );
}

function cleanupExpiredPendingFlows(): void {
  const cutoff = now() - AUTH_FLOW_TTL_MS;
  for (const [state, flow] of pendingFlows.entries()) {
    if (flow.createdAt < cutoff) {
      pendingFlows.delete(state);
    }
  }
}

function mapTokenResponse(data: OAuthTokenResponse): OAuthTokenSet {
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? null,
    tokenType: data.token_type ?? "Bearer",
    expiresAt: now() + data.expires_in * 1000,
    scope: data.scope ?? null,
  };
}

export class OAuthFlowLimitError extends Error {
  constructor() {
    super("Too many pending authorization flows. Retry later.");
    this.name = "OAuthFlowLimitError";
  }
}

export function isOAuthConfigured(): boolean {
  return Boolean(config.oauth.redirectUri || config.server.publicBaseUrl);
}

const FLOW_BINDING_COOKIE_PREFIX = "bb_oauth_bind_";

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** Per-flow cookie name, so concurrent flows in one browser do not collide. */
export function bindingCookieName(state: string): string {
  return `${FLOW_BINDING_COOKIE_PREFIX}${sha256Hex(state).slice(0, 16)}`;
}

/** The redirect URI the authorization server sends the browser back to. */
export function getOAuthRedirectUri(): string {
  return getRedirectUri();
}

/**
 * Whether the binding cookie should carry Secure: the public URL is https, or
 * this server terminates TLS itself and its redirect URI is https. Plain-HTTP
 * local development stays non-Secure.
 */
export function bindingCookieSecure(): boolean {
  if (config.server.publicBaseUrl?.startsWith("https://")) return true;
  const { certPath, keyPath } = config.server.tls;
  return Boolean(
    certPath && keyPath && getRedirectUri().startsWith("https://"),
  );
}

function bindingCookieAttributes(): string {
  return `Path=/oauth/callback; HttpOnly; SameSite=Lax${bindingCookieSecure() ? "; Secure" : ""}`;
}

/** Set-Cookie value that ties a pending flow to the browser that started it. */
export function buildBindingCookie(state: string, nonce: string): string {
  return `${bindingCookieName(state)}=${nonce}; ${bindingCookieAttributes()}; Max-Age=${AUTH_FLOW_TTL_MS / 1000}`;
}

/** Set-Cookie value that removes the binding cookie of one flow. */
export function buildClearBindingCookie(state: string): string {
  return `${bindingCookieName(state)}=; ${bindingCookieAttributes()}; Max-Age=0`;
}

/** Whether a pending flow exists for this state. */
export function hasPendingFlow(state: string): boolean {
  return pendingFlows.has(state);
}

/** Extract the binding nonce for one flow from a Cookie request header. */
export function readBindingCookie(
  cookieHeader: string | string[] | undefined,
  state: string,
): string | null {
  const raw = Array.isArray(cookieHeader)
    ? cookieHeader.join(";")
    : cookieHeader;
  if (!raw) return null;
  const name = bindingCookieName(state);
  for (const part of raw.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) {
      return part.slice(index + 1).trim() || null;
    }
  }
  return null;
}

export function startAuthorizationCodeFlow(
  client?: string,
  options: { bindToBrowser?: boolean } = {},
): {
  authorizationUrl: string;
  state: string;
  redirectUri: string;
  /** Present only for browser-bound flows; send it to the browser as a cookie. */
  bindingNonce?: string;
} {
  cleanupExpiredPendingFlows();
  if (pendingFlows.size >= MAX_PENDING_FLOWS) {
    throw new OAuthFlowLimitError();
  }
  if (client) {
    let mine = 0;
    for (const flow of pendingFlows.values()) {
      if (flow.client === client) mine += 1;
    }
    if (mine >= MAX_PENDING_FLOWS_PER_CLIENT) {
      throw new OAuthFlowLimitError();
    }
  }

  const state = toBase64Url(randomBytes(24));
  const codeVerifier = toBase64Url(randomBytes(48));
  const redirectUri = getRedirectUri();
  const codeChallenge = sha256Base64Url(codeVerifier);

  const bindingNonce = options.bindToBrowser
    ? toBase64Url(randomBytes(16))
    : undefined;

  pendingFlows.set(state, {
    state,
    codeVerifier,
    createdAt: now(),
    redirectUri,
    client,
    browserBinding: bindingNonce ? sha256Hex(bindingNonce) : undefined,
  });

  const url = new URL(getAuthorizationEndpoint());
  url.searchParams.set("client_id", config.bb.clientId);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");

  if (config.oauth.scope) {
    url.searchParams.set("scope", config.oauth.scope);
  }

  return {
    authorizationUrl: url.toString(),
    state,
    redirectUri,
    bindingNonce,
  };
}

export async function completeAuthorizationCodeFlow(params: {
  code: string;
  state: string;
  /** Nonce read from the binding cookie of the callback request. */
  bindingNonce?: string | null;
}): Promise<OAuthSessionRecord> {
  cleanupExpiredPendingFlows();

  const pendingFlow = pendingFlows.get(params.state);
  if (!pendingFlow) {
    throw new Error(
      "Invalid or expired OAuth state. Start the authorization flow again.",
    );
  }

  // A pending flow is single-use whether or not the binding check passes.
  pendingFlows.delete(params.state);

  if (pendingFlow.browserBinding) {
    const presented = Buffer.from(sha256Hex(params.bindingNonce ?? ""), "hex");
    const expected = Buffer.from(pendingFlow.browserBinding, "hex");
    if (
      !params.bindingNonce ||
      presented.length !== expected.length ||
      !timingSafeEqual(presented, expected)
    ) {
      throw new Error(
        "OAuth callback does not match the browser that started the flow. Start the authorization flow again.",
      );
    }
  }

  const form = new URLSearchParams();
  form.set("grant_type", "authorization_code");
  form.set("code", params.code);
  form.set("redirect_uri", pendingFlow.redirectUri);
  form.set("client_id", config.bb.clientId);
  form.set("code_verifier", pendingFlow.codeVerifier);

  if (config.bb.clientSecret) {
    form.set("client_secret", config.bb.clientSecret);
  }

  const response = await axios.post<OAuthTokenResponse>(
    getTokenEndpoint(),
    form.toString(),
    {
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      timeout: 10_000,
    },
  );

  const sessionId = toBase64Url(randomBytes(24));
  const record: OAuthSessionRecord = {
    sessionId,
    state: params.state,
    createdAt: now(),
    redirectUri: pendingFlow.redirectUri,
    token: mapTokenResponse(response.data),
  };

  oauthSessions.set(sessionId, record);
  return record;
}

export async function refreshOAuthSession(
  sessionId: string,
): Promise<OAuthSessionRecord> {
  const session = oauthSessions.get(sessionId);
  if (!session) {
    throw new Error(
      "OAuth session not found. Complete the authorization flow again.",
    );
  }

  if (!session.token.refreshToken) {
    throw new Error(
      "OAuth session does not include a refresh token. Re-authorize required.",
    );
  }

  const form = new URLSearchParams();
  form.set("grant_type", "refresh_token");
  form.set("refresh_token", session.token.refreshToken);
  form.set("client_id", config.bb.clientId);

  if (config.bb.clientSecret) {
    form.set("client_secret", config.bb.clientSecret);
  }

  const response = await axios.post<OAuthTokenResponse>(
    getTokenEndpoint(),
    form.toString(),
    {
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      timeout: 10_000,
    },
  );

  const refreshed: OAuthSessionRecord = {
    ...session,
    token: mapTokenResponse({
      ...response.data,
      refresh_token:
        response.data.refresh_token ?? session.token.refreshToken ?? undefined,
    }),
  };

  oauthSessions.set(sessionId, refreshed);
  return refreshed;
}

export function getOAuthSession(sessionId: string): OAuthSessionRecord | null {
  return oauthSessions.get(sessionId) ?? null;
}

export function __resetOAuthStateForTests(): void {
  pendingFlows.clear();
  oauthSessions.clear();
}
