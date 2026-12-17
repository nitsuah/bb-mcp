import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const ENV_KEYS = [
  "BB_LOCAL_ROLE",
  "BB_LOCAL_USER_ID",
  "BB_LOCAL_FERPA_AUTHORIZED",
  "OIDC_ISSUER",
  "OIDC_AUDIENCE",
  "OIDC_JWKS_URI",
  "OIDC_ROLE_MAP",
];

beforeAll(() => {
  process.env.BB_CLIENT_ID ??= "test-client-id";
  process.env.BB_CLIENT_SECRET ??= "test-client-secret";
});

beforeEach(() => {
  vi.resetModules();
  for (const key of ENV_KEYS) delete process.env[key];
});

afterEach(() => {
  for (const key of ENV_KEYS) delete process.env[key];
  vi.restoreAllMocks();
});

// Forged privilege claims with no userId: those must be ignored, not trusted.
const forged = {
  role: "admin",
  ferpa_authorized: true,
  clientApp: "test",
};

describe("server-asserted identity without OIDC", () => {
  it("ignores forged admin/FERPA claims and uses least privilege", async () => {
    const { parseIdentity } = await import("../src/auth.js");
    const identity = parseIdentity(forged);
    expect(identity.role).toBe("student");
    expect(identity.ferpa_authorized).toBe(false);
    expect(identity.userId).toBe("local-operator");
  });

  it("refuses a userId that names someone other than the server-asserted user", async () => {
    const { parseIdentity, AuthorizationError } =
      await import("../src/auth.js");
    let err: unknown;
    try {
      parseIdentity({ ...forged, userId: "attacker" });
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(AuthorizationError);
    expect(String((err as Error).message)).toContain("BB_LOCAL_USER_ID");
    expect(String((err as Error).message)).not.toContain("attacker");
    expect(String((err as Error).message)).not.toContain("local-operator");
  });

  it("accepts a userId that matches the operator-configured user", async () => {
    process.env.BB_LOCAL_USER_ID = "bbuser123";
    const { parseIdentity } = await import("../src/auth.js");
    expect(parseIdentity({ userId: "bbuser123", role: "admin" })).toMatchObject(
      {
        userId: "bbuser123",
        role: "student",
      },
    );
  });

  it("does not require caller_identity to be well-formed", async () => {
    const { parseIdentity } = await import("../src/auth.js");
    expect(parseIdentity(undefined).role).toBe("student");
    expect(parseIdentity({ role: "nonsense" }).role).toBe("student");
  });

  it("logs ignored identity fields without echoing their values", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { parseIdentity } = await import("../src/auth.js");
    parseIdentity(forged);
    expect(warn).toHaveBeenCalled();
    const logged = warn.mock.calls.flat().join(" ");
    expect(logged).toContain("role");
    expect(logged).toContain("ferpa_authorized");
    expect(logged).not.toContain("attacker");
    expect(logged).not.toContain("admin");
  });

  it("refuses FERPA-gated tools for a forged FERPA claim", async () => {
    const { parseIdentity, checkAuthorization, AuthorizationError } =
      await import("../src/auth.js");
    const identity = parseIdentity(forged);
    expect(() =>
      checkAuthorization({ identity, toolName: "get_grade_distribution" }),
    ).toThrow(AuthorizationError);
    expect(() =>
      checkAuthorization({ identity, toolName: "list_users" }),
    ).toThrow(AuthorizationError);
  });

  it("honours the operator's local role and FERPA opt-in from env", async () => {
    process.env.BB_LOCAL_ROLE = "admin";
    process.env.BB_LOCAL_USER_ID = "operator-1";
    process.env.BB_LOCAL_FERPA_AUTHORIZED = "true";
    const { parseIdentity, checkAuthorization } =
      await import("../src/auth.js");
    const identity = parseIdentity({ userId: "operator-1", role: "student" });
    expect(identity).toMatchObject({
      userId: "operator-1",
      role: "admin",
      ferpa_authorized: true,
    });
    expect(() =>
      checkAuthorization({ identity, toolName: "list_users" }),
    ).not.toThrow();
  });

  it("keeps FERPA off when only the role is configured", async () => {
    process.env.BB_LOCAL_ROLE = "instructor";
    const { parseIdentity } = await import("../src/auth.js");
    const identity = parseIdentity(forged);
    expect(identity.role).toBe("instructor");
    expect(identity.ferpa_authorized).toBe(false);
  });

  it("fails closed on an invalid BB_LOCAL_ROLE", async () => {
    process.env.BB_LOCAL_ROLE = "superuser";
    await expect(import("../src/config.js")).rejects.toThrow(/BB_LOCAL_ROLE/);
  });
});

describe("server-asserted identity with OIDC", () => {
  const verified = {
    userId: "oidc-sub-1",
    role: "student" as const,
    ferpa_authorized: false,
  };

  it("body claims cannot override verified token claims", async () => {
    const { parseIdentity } = await import("../src/auth.js");
    const { runWithVerifiedIdentity } =
      await import("../src/request-identity.js");
    const identity = runWithVerifiedIdentity(verified, () =>
      parseIdentity(forged),
    );
    expect(identity).toMatchObject(verified);
  });

  it("refuses a body userId that differs from the verified token subject", async () => {
    const { parseIdentity, AuthorizationError } =
      await import("../src/auth.js");
    const { runWithVerifiedIdentity } =
      await import("../src/request-identity.js");
    expect(() =>
      runWithVerifiedIdentity(verified, () =>
        parseIdentity({ userId: "someone-else", role: "student" }),
      ),
    ).toThrow(AuthorizationError);
    expect(
      runWithVerifiedIdentity(verified, () =>
        parseIdentity({ userId: "oidc-sub-1", role: "admin" }),
      ),
    ).toMatchObject(verified);
  });

  it("ignores conflicting body claims instead of trusting them, even if they match nothing", async () => {
    const { parseIdentity } = await import("../src/auth.js");
    const { runWithVerifiedIdentity } =
      await import("../src/request-identity.js");
    expect(() =>
      runWithVerifiedIdentity(verified, () => parseIdentity({ role: "admin" })),
    ).not.toThrow();
  });

  it("does not fall back to local operator identity when OIDC is enabled but unverified", async () => {
    process.env.OIDC_ISSUER = "https://issuer.example";
    process.env.OIDC_AUDIENCE = "bb-mcp";
    process.env.OIDC_JWKS_URI = "https://issuer.example/jwks";
    process.env.OIDC_ROLE_MAP = "staff=instructor";
    process.env.BB_LOCAL_ROLE = "admin";
    const { parseIdentity, AuthorizationError } =
      await import("../src/auth.js");
    expect(() => parseIdentity(forged)).toThrow(AuthorizationError);
  });
});
