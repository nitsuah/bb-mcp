import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ORIGINAL_ENV = { ...process.env };

vi.mock('axios', () => ({
  default: {
    post: vi.fn(),
    create: vi.fn(() => ({
      interceptors: {
        request: { use: vi.fn() },
        response: { use: vi.fn() },
      },
    })),
  },
}));

beforeEach(() => {
  process.env.BB_CLIENT_ID = 'test-client-id';
  process.env.BB_CLIENT_SECRET = 'test-client-secret';
  process.env.BB_BASE_URL = 'https://blackboard.example.edu';
  process.env.PUBLIC_BASE_URL = 'https://mcp.example.edu';
  delete process.env.BB_OAUTH_REDIRECT_URI;
  delete process.env.BB_OAUTH_SCOPE;
});

afterEach(async () => {
  const { __resetOAuthStateForTests } = await import('../src/oauth.js');
  __resetOAuthStateForTests();
  process.env = { ...ORIGINAL_ENV };
  vi.resetModules();
});

describe('oauth authorization code flow', () => {
  it('builds a PKCE authorization URL and stores pending state', async () => {
    const { startAuthorizationCodeFlow } = await import('../src/oauth.js');

    const flow = startAuthorizationCodeFlow();
    const authorizationUrl = new URL(flow.authorizationUrl);

    expect(authorizationUrl.origin).toBe('https://blackboard.example.edu');
    expect(authorizationUrl.pathname).toBe('/learn/api/public/v1/oauth2/authorizationcode');
    expect(authorizationUrl.searchParams.get('client_id')).toBe('test-client-id');
    expect(authorizationUrl.searchParams.get('response_type')).toBe('code');
    expect(authorizationUrl.searchParams.get('redirect_uri')).toBe('https://mcp.example.edu/oauth/callback');
    expect(authorizationUrl.searchParams.get('state')).toBe(flow.state);
    expect(authorizationUrl.searchParams.get('code_challenge_method')).toBe('S256');
    expect(authorizationUrl.searchParams.get('code_challenge')).toBeTruthy();
  });

  it('exchanges the code for tokens and stores an oauth session', async () => {
    const axios = (await import('axios')).default as { post: ReturnType<typeof vi.fn> };
    axios.post.mockResolvedValue({
      data: {
        access_token: 'access-token-123',
        refresh_token: 'refresh-token-123',
        expires_in: 3600,
        token_type: 'Bearer',
        scope: 'read',
      },
    });

    const {
      completeAuthorizationCodeFlow,
      getOAuthSession,
      startAuthorizationCodeFlow,
    } = await import('../src/oauth.js');

    const flow = startAuthorizationCodeFlow();
    const session = await completeAuthorizationCodeFlow({
      code: 'auth-code-123',
      state: flow.state,
    });

    expect(axios.post).toHaveBeenCalledOnce();
    expect(session.token.accessToken).toBe('access-token-123');
    expect(session.token.refreshToken).toBe('refresh-token-123');
    expect(getOAuthSession(session.sessionId)?.token.scope).toBe('read');
  });

  it('rejects invalid oauth state values', async () => {
    const { completeAuthorizationCodeFlow } = await import('../src/oauth.js');

    await expect(
      completeAuthorizationCodeFlow({ code: 'auth-code-123', state: 'bad-state' }),
    ).rejects.toThrow(/Invalid or expired OAuth state/);
  });
});
describe("oauth pending flow cap", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("admits exactly 100 pending flows and recovers once they expire", async () => {
    vi.useFakeTimers();
    const { startAuthorizationCodeFlow, OAuthFlowLimitError } = await import("../src/oauth.js");
    for (let i = 0; i < 100; i++) {
      expect(() => startAuthorizationCodeFlow(`10.0.${i >> 8}.${i & 255}`)).not.toThrow();
    }
    expect(() => startAuthorizationCodeFlow("10.9.9.9")).toThrow(OAuthFlowLimitError);
    vi.advanceTimersByTime(10 * 60 * 1000 + 1);
    expect(() => startAuthorizationCodeFlow("10.9.9.9")).not.toThrow();
  });

  it("caps pending flows per client without blocking other clients", async () => {
    const { startAuthorizationCodeFlow, OAuthFlowLimitError } = await import("../src/oauth.js");
    for (let i = 0; i < 10; i++) {
      expect(() => startAuthorizationCodeFlow("203.0.113.7")).not.toThrow();
    }
    expect(() => startAuthorizationCodeFlow("203.0.113.7")).toThrow(OAuthFlowLimitError);
    expect(() => startAuthorizationCodeFlow("203.0.113.8")).not.toThrow();
  });
});

describe("oauth browser binding", () => {
  const exchangeOk = async () => {
    const axios = (await import("axios")).default as { post: ReturnType<typeof vi.fn> };
    axios.post.mockResolvedValue({
      data: { access_token: "a", expires_in: 3600, token_type: "Bearer" },
    });
    return axios;
  };

  it("issues a nonce only for browser-bound flows", async () => {
    const { startAuthorizationCodeFlow } = await import("../src/oauth.js");
    expect(startAuthorizationCodeFlow("c1", { bindToBrowser: true }).bindingNonce).toBeTruthy();
    expect(startAuthorizationCodeFlow("c2").bindingNonce).toBeUndefined();
  });

  it("rejects a callback with no binding cookie and consumes the flow", async () => {
    const axios = await exchangeOk();
    const { completeAuthorizationCodeFlow, startAuthorizationCodeFlow } = await import("../src/oauth.js");
    const flow = startAuthorizationCodeFlow("c1", { bindToBrowser: true });
    await expect(
      completeAuthorizationCodeFlow({ code: "x", state: flow.state }),
    ).rejects.toThrow(/does not match the browser/);
    expect(axios.post).not.toHaveBeenCalled();
    // The flow is single-use: the right nonce no longer works either.
    await expect(
      completeAuthorizationCodeFlow({ code: "x", state: flow.state, bindingNonce: flow.bindingNonce }),
    ).rejects.toThrow(/Invalid or expired OAuth state/);
  });

  it("rejects a callback with the wrong binding cookie", async () => {
    const axios = await exchangeOk();
    const { completeAuthorizationCodeFlow, startAuthorizationCodeFlow } = await import("../src/oauth.js");
    const flow = startAuthorizationCodeFlow("c1", { bindToBrowser: true });
    await expect(
      completeAuthorizationCodeFlow({ code: "x", state: flow.state, bindingNonce: "not-the-nonce" }),
    ).rejects.toThrow(/does not match the browser/);
    expect(axios.post).not.toHaveBeenCalled();
  });

  it("completes a callback that presents the matching binding cookie", async () => {
    const axios = await exchangeOk();
    const { completeAuthorizationCodeFlow, startAuthorizationCodeFlow } = await import("../src/oauth.js");
    const flow = startAuthorizationCodeFlow("c1", { bindToBrowser: true });
    const session = await completeAuthorizationCodeFlow({
      code: "x",
      state: flow.state,
      bindingNonce: flow.bindingNonce,
    });
    expect(axios.post).toHaveBeenCalledOnce();
    expect(session.token.accessToken).toBe("a");
  });

  it("keeps concurrent flows in one browser independent", async () => {
    await exchangeOk();
    const { buildBindingCookie, completeAuthorizationCodeFlow, readBindingCookie, startAuthorizationCodeFlow } =
      await import("../src/oauth.js");
    const a = startAuthorizationCodeFlow("c1", { bindToBrowser: true });
    const b = startAuthorizationCodeFlow("c1", { bindToBrowser: true });
    const cookieOf = (f: typeof a) => buildBindingCookie(f.state, f.bindingNonce!).split(";")[0];
    expect(cookieOf(a).split("=")[0]).not.toBe(cookieOf(b).split("=")[0]);
    const jar = `${cookieOf(a)}; ${cookieOf(b)}`;
    await expect(
      completeAuthorizationCodeFlow({ code: "x", state: b.state, bindingNonce: readBindingCookie(jar, b.state) }),
    ).resolves.toBeTruthy();
    await expect(
      completeAuthorizationCodeFlow({ code: "x", state: a.state, bindingNonce: readBindingCookie(jar, a.state) }),
    ).resolves.toBeTruthy();
  });

  it("builds, reads and clears a per-flow binding cookie", async () => {
    const { buildBindingCookie, buildClearBindingCookie, readBindingCookie, bindingCookieName, hasPendingFlow, startAuthorizationCodeFlow } =
      await import("../src/oauth.js");
    const set = buildBindingCookie("state-1", "abc123");
    expect(set).toContain(`${bindingCookieName("state-1")}=abc123`);
    expect(bindingCookieName("state-1")).toMatch(/^bb_oauth_bind_[0-9a-f]{16}$/);
    expect(bindingCookieName("state-1")).not.toBe(bindingCookieName("state-2"));
    expect(set).toContain("HttpOnly");
    expect(set).toContain("SameSite=Lax");
    expect(set).toContain("Path=/oauth/callback");
    expect(set).toContain("Secure"); // PUBLIC_BASE_URL is https in this suite
    expect(set).toContain("Max-Age=600");
    expect(buildClearBindingCookie("state-1")).toContain("Max-Age=0");
    expect(readBindingCookie(`a=1; ${bindingCookieName("state-1")}=abc123; b=2`, "state-1")).toBe("abc123");
    expect(readBindingCookie(`${bindingCookieName("state-1")}=abc123`, "state-2")).toBeNull();
    expect(readBindingCookie("a=1", "state-1")).toBeNull();
    expect(readBindingCookie(undefined, "state-1")).toBeNull();
    expect(hasPendingFlow("nope")).toBe(false);
    expect(hasPendingFlow(startAuthorizationCodeFlow("c9").state)).toBe(true);
  });
});

describe("binding cookie Secure flag", () => {
  it("is set for an https public URL and for direct TLS with an https redirect URI", async () => {
    const { bindingCookieSecure } = await import("../src/oauth.js");
    expect(bindingCookieSecure()).toBe(true);
    vi.resetModules();
    process.env.PUBLIC_BASE_URL = "";
    delete process.env.PUBLIC_BASE_URL;
    process.env.TLS_CERT_PATH = "/tmp/cert.pem";
    process.env.TLS_KEY_PATH = "/tmp/key.pem";
    process.env.BB_OAUTH_REDIRECT_URI = "https://mcp.example.edu/oauth/callback";
    const direct = await import("../src/oauth.js");
    expect(direct.bindingCookieSecure()).toBe(true);
    expect(direct.buildBindingCookie("s", "n")).toContain("; Secure");
  });

  it("stays off for plain-HTTP local development", async () => {
    vi.resetModules();
    process.env.PUBLIC_BASE_URL = "http://localhost:3100";
    delete process.env.TLS_CERT_PATH;
    delete process.env.TLS_KEY_PATH;
    const { bindingCookieSecure, buildBindingCookie } = await import("../src/oauth.js");
    expect(bindingCookieSecure()).toBe(false);
    expect(buildBindingCookie("s", "n")).not.toContain("Secure");
    vi.resetModules();
    process.env.TLS_CERT_PATH = "/tmp/cert.pem";
    process.env.TLS_KEY_PATH = "/tmp/key.pem";
    const tlsHttpRedirect = await import("../src/oauth.js");
    expect(tlsHttpRedirect.bindingCookieSecure()).toBe(false);
  });
});
