/**
 * Characterization tests for the server entry point: the registered tools and
 * the HTTP routes of a real server process. Expected values were recorded from
 * src/index.ts before it was split into modules.
 *
 * Blackboard is never contacted: BB_BASE_URL points at a closed loopback port.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ENTRY = ["--import", "tsx", "src/index.ts"];
const KEY = "characterization-test-key";
/** Committed empty file so child processes never load a developer's `.env`. */
const EMPTY_DOTENV = fileURLToPath(
  new URL("./fixtures/empty.env", import.meta.url),
);
/** How long a child expected to fail at startup may run before it is killed. */
const STARTUP_FAILURE_DEADLINE_MS = 30_000;

function baseEnv(extra: Record<string, string> = {}): Record<string, string> {
  return {
    PATH: process.env.PATH ?? "",
    BB_CLIENT_ID: "test-client-id",
    BB_CLIENT_SECRET: "test-client-secret",
    BB_BASE_URL: "http://127.0.0.1:1",
    HOST: "127.0.0.1",
    DOTENV_PATH: EMPTY_DOTENV,
    ...extra,
  };
}

const sha = (value: unknown): string =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 16);

describe("registered MCP tools (stdio)", () => {
  const client = new Client({ name: "characterization", version: "0.0.0" });

  beforeAll(async () => {
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [...ENTRY, "--stdio"],
        env: baseEnv(),
      }),
    );
  }, 60_000);

  afterAll(async () => {
    await client.close();
  });

  it("lists the same tools, descriptions and schemas in the same order", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((tool) => `${tool.name} ${sha(tool)}`))
      .toMatchInlineSnapshot(`
        [
          "get_my_courses b815914990623b20",
          "list_courses 06c26e6bc0e70268",
          "get_upcoming_assignments ec0bfe64fd298a97",
          "get_my_grades d4dddedae3788afb",
          "get_course_content 4820f4f1158008f7",
          "get_course_contents 5dba4d640e242e62",
          "get_assignment_feedback c45e90ac7f9657eb",
          "get_announcements 879a012ca905678d",
          "create_assignment_submission 14e5295a35fca230",
          "list_roster 144d34902ff67b6b",
          "get_grades 778b19694da02e56",
          "get_submission_status 8795aa0ba19fd602",
          "get_grade_distribution 7ec4f66c7efa66ae",
          "get_discussion_summary 6b2301b4f9c6f1a6",
          "get_at_risk_students 910aae21f2aeb245",
          "draft_announcement d9d724a6c435f079",
          "search_course_materials cfb1a80f34b0fad9",
          "list_users f6e39209bdc3ff59",
          "get_user 39810077f4e7962f",
          "list_enrollments 4c31a25819961046",
          "create_enrollment b9ecfd77fa0aaf5c",
          "update_enrollment 07d484961707001a",
          "delete_enrollment 4defb379e85bb57f",
          "list_audit_logs 7ed82a55ee3405e4",
          "get_my_children e049a5490305321f",
          "get_children_courses b8e822c081a4b921",
          "get_children_grades 801d02fb47a9d935",
          "get_children_upcoming_assignments 6c86dc42c7094d09",
          "get_children_announcements e91fe1ca3a0e9197",
          "create_assignment 1ca9e7cd81b7d9f1",
          "create_grade_column d00e7562286c79b6",
          "update_grade e8d4c8c3feaf2b08",
          "delete_grade 4a81963200c41038",
          "exempt_grade 175417e5a87e8f40",
          "get_grade_column c111bb681f02dc25",
          "list_webhook_subscriptions 765d3d792be71c8d",
          "get_webhook_subscription 3db5c99e749517c8",
          "create_webhook_subscription 9e33595f15b120ac",
          "update_webhook_subscription 4a7e0420f51940ea",
          "delete_webhook_subscription ec68f3dfcf3bd4dc",
        ]
      `);
    expect(sha(tools)).toMatchInlineSnapshot(`"605daba504e62acc"`);
  });

  it("registers the course resource", async () => {
    const { resources } = await client.listResources();
    expect(resources).toMatchInlineSnapshot(`
      [
        {
          "name": "course",
          "uri": "course://{courseId}",
        },
      ]
    `);
    const { resourceTemplates } = await client.listResourceTemplates();
    expect(resourceTemplates).toMatchInlineSnapshot(`[]`);
  });
});

async function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const probe = createServer();
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => resolve(port));
    });
  });
}

interface HttpServer {
  base: string;
  port: number;
  child: ChildProcess;
  output: () => string;
}

async function startHttp(extra: Record<string, string>): Promise<HttpServer> {
  const port = await freePort();
  const child: ChildProcess = spawn(process.execPath, ENTRY, {
    env: baseEnv({ PORT: String(port), ...extra }),
  });
  let output = "";
  child.stdout!.on("data", (d) => (output += d));
  child.stderr!.on("data", (d) => (output += d));
  const base = `http://127.0.0.1:${port}`;
  for (let attempt = 0; attempt < 200; attempt++) {
    try {
      await fetch(`${base}/health`);
      return { base, port, child, output: () => output };
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  child.kill();
  throw new Error(`server did not start: ${output}`);
}

interface Snapshot {
  status: number;
  headers: Record<string, string>;
  body: string;
}

async function snap(
  base: string,
  path: string,
  init: RequestInit = {},
): Promise<Snapshot> {
  const res = await fetch(base + path, { redirect: "manual", ...init });
  const headers: Record<string, string> = {};
  for (const name of ["content-type", "www-authenticate", "retry-after"]) {
    const value = res.headers.get(name);
    if (value) headers[name] = value;
  }
  return { status: res.status, headers, body: await res.text() };
}

const INITIALIZE = JSON.stringify({
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "characterization", version: "0.0.0" },
  },
});

describe("HTTP routes with an API key", () => {
  let server: Awaited<ReturnType<typeof startHttp>>;
  const auth = { Authorization: `Bearer ${KEY}` };

  beforeAll(async () => {
    server = await startHttp({ MCP_API_KEY: KEY });
  }, 60_000);

  afterAll(() => {
    server.child.kill();
  });

  it("answers the utility and unknown routes", async () => {
    const results = {
      health: await snap(server.base, "/health"),
      unknown: await snap(server.base, "/nope"),
      postHealth: await snap(server.base, "/health", { method: "POST" }),
    };
    expect(results).toMatchInlineSnapshot(`
      {
        "health": {
          "body": "{"status":"ok"}",
          "headers": {
            "content-type": "application/json",
          },
          "status": 200,
        },
        "postHealth": {
          "body": "Not Found",
          "headers": {},
          "status": 404,
        },
        "unknown": {
          "body": "Not Found",
          "headers": {},
          "status": 404,
        },
      }
    `);
    const metrics = await snap(server.base, "/metrics");
    expect([metrics.status, metrics.headers]).toMatchInlineSnapshot(`
      [
        200,
        {
          "content-type": "text/plain; version=0.0.4",
        },
      ]
    `);
    const manifest = await snap(server.base, "/manifest");
    expect(manifest.status).toBe(200);
    expect(JSON.parse(manifest.body).tools.length).toMatchInlineSnapshot(`40`);
  });

  it("handles OAuth authorize and callback", async () => {
    const redirect = await fetch(`${server.base}/oauth/authorize`, {
      redirect: "manual",
    });
    expect(redirect.status).toBe(302);
    // The browser flow starts on the host the callback returns to; this
    // request used another host, so it is sent there first.
    expect(new URL(redirect.headers.get("location")!).pathname).toBe(
      "/oauth/authorize",
    );
    const json = await snap(server.base, "/oauth/authorize?format=json");
    expect(
      JSON.parse(json.body).authorizationUrl.split("?")[0],
    ).toMatchInlineSnapshot(
      `"http://127.0.0.1:1/learn/api/public/v1/oauth2/authorizationcode"`,
    );
    expect(Object.keys(JSON.parse(json.body))).toMatchInlineSnapshot(`
      [
        "authorizationUrl",
        "state",
        "redirectUri",
      ]
    `);
    expect({
      denied: await snap(server.base, "/oauth/callback?error=access_denied"),
      missing: await snap(server.base, "/oauth/callback"),
      badState: await snap(server.base, "/oauth/callback?code=a&state=b"),
    }).toMatchInlineSnapshot(`
      {
        "badState": {
          "body": "{"error":"oauth_exchange_failed"}",
          "headers": {
            "content-type": "application/json",
          },
          "status": 400,
        },
        "denied": {
          "body": "{"error":"access_denied","message":"OAuth authorization was denied by the provider."}",
          "headers": {
            "content-type": "application/json",
          },
          "status": 400,
        },
        "missing": {
          "body": "{"error":"invalid_request","message":"Missing OAuth code or state."}",
          "headers": {
            "content-type": "application/json",
          },
          "status": 400,
        },
      }
    `);
  });

  it("gates /mcp and the SSE search route", async () => {
    expect({
      mcpNoKey: await snap(server.base, "/mcp", { method: "POST" }),
      mcpBadKey: await snap(server.base, "/mcp", {
        method: "POST",
        headers: { Authorization: "Bearer wrong" },
      }),
      sseNoKey: await snap(server.base, "/sse/search-course-materials?query=x"),
      sseNoQuery: await snap(server.base, "/sse/search-course-materials", {
        headers: auth,
      }),
    }).toMatchInlineSnapshot(`
      {
        "mcpBadKey": {
          "body": "{"error":"unauthorized","message":"Missing or invalid Authorization: Bearer <MCP_API_KEY> header."}",
          "headers": {
            "content-type": "application/json",
          },
          "status": 401,
        },
        "mcpNoKey": {
          "body": "{"error":"unauthorized","message":"Missing or invalid Authorization: Bearer <MCP_API_KEY> header."}",
          "headers": {
            "content-type": "application/json",
          },
          "status": 401,
        },
        "sseNoKey": {
          "body": "{"error":"unauthorized","message":"Missing or invalid Authorization: Bearer <MCP_API_KEY> header."}",
          "headers": {
            "content-type": "application/json",
          },
          "status": 401,
        },
        "sseNoQuery": {
          "body": "{"error":"Missing required query parameter: query","example":"/sse/search-course-materials?query=syllabus"}",
          "headers": {
            "content-type": "application/json",
          },
          "status": 400,
        },
      }
    `);
  });

  it("streams an SSE search, ignoring query-supplied identity (least-privileged local role)", async () => {
    const res = await snap(
      server.base,
      "/sse/search-course-materials?query=syllabus&role=admin&userId=s1&ferpa_authorized=true",
      { headers: auth },
    );
    expect(res).toMatchInlineSnapshot(`
      {
        "body": "event: start
      data: {"tool":"search_course_materials","query":"syllabus","role":"student"}

      event: status
      data: {"step":"authorizing"}

      event: error
      data: {"success":false,"message":"Could not reach Blackboard (network error, DNS failure, or timeout): connect ECONNREFUSED 127.0.0.1:1"}

      ",
        "headers": {
          "content-type": "text/event-stream",
        },
        "status": 200,
      }
    `);
  }, 60_000);

  it("manages /mcp sessions", async () => {
    expect({
      getUnknown: await snap(server.base, "/mcp?sessionId=nope", {
        headers: auth,
      }),
      remove: await snap(server.base, "/mcp?sessionId=nope", {
        method: "DELETE",
        headers: auth,
      }),
      put: await snap(server.base, "/mcp", { method: "PUT", headers: auth }),
    }).toMatchInlineSnapshot(`
      {
        "getUnknown": {
          "body": "Session not found",
          "headers": {},
          "status": 404,
        },
        "put": {
          "body": "Method Not Allowed",
          "headers": {},
          "status": 405,
        },
        "remove": {
          "body": "OK",
          "headers": {},
          "status": 200,
        },
      }
    `);

    const headers = {
      ...auth,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    };
    const init = await fetch(`${server.base}/mcp`, {
      method: "POST",
      headers,
      body: INITIALIZE,
    });
    expect(init.status).toBe(200);
    const sessionId = init.headers.get("mcp-session-id")!;
    await init.text();
    const list = await fetch(`${server.base}/mcp`, {
      method: "POST",
      headers: { ...headers, "mcp-session-id": sessionId },
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }),
    });
    const data = (await list.text())
      .split("\n")
      .find((line) => line.startsWith("data:"))!;
    expect(sha(JSON.parse(data.slice(5)).result.tools)).toMatchInlineSnapshot(
      `"f6e051adf33edfc2"`,
    );
  });
});

describe("HTTP routes with OIDC", () => {
  let server: Awaited<ReturnType<typeof startHttp>>;

  beforeAll(async () => {
    server = await startHttp({
      OIDC_ISSUER: "https://issuer.invalid",
      OIDC_AUDIENCE: "bb-mcp",
      OIDC_JWKS_URI: "http://127.0.0.1:1/jwks",
      OIDC_ROLE_MAP: "teacher=instructor",
    });
  }, 60_000);

  afterAll(() => {
    server.child.kill();
  });

  it("rejects requests without a valid token", async () => {
    expect({
      mcp: await snap(server.base, "/mcp", { method: "POST" }),
      sse: await snap(server.base, "/sse/search-course-materials?query=x"),
      malformed: await snap(server.base, "/mcp", {
        method: "POST",
        headers: { Authorization: "Bearer not-a-jwt" },
      }),
    }).toMatchInlineSnapshot(`
      {
        "malformed": {
          "body": "{"error":"unauthorized","message":"A valid OIDC access token is required."}",
          "headers": {
            "content-type": "application/json",
            "www-authenticate": "Bearer realm="bb-mcp", error="invalid_token"",
          },
          "status": 401,
        },
        "mcp": {
          "body": "{"error":"unauthorized","message":"A valid OIDC access token is required."}",
          "headers": {
            "content-type": "application/json",
            "www-authenticate": "Bearer realm="bb-mcp", error="invalid_token"",
          },
          "status": 401,
        },
        "sse": {
          "body": "{"error":"unauthorized","message":"A valid OIDC access token is required."}",
          "headers": {
            "content-type": "application/json",
            "www-authenticate": "Bearer realm="bb-mcp", error="invalid_token"",
          },
          "status": 401,
        },
      }
    `);
  });
});

/** Run the server until it exits and return its exit code and fatal message. */
async function startupFailure(
  extra: Record<string, string>,
): Promise<{ code: number | null; message: string | undefined }> {
  const child = spawn(process.execPath, ENTRY, {
    env: baseEnv({ PORT: String(await freePort()), ...extra }),
  });
  let stderr = "";
  let stdout = "";
  child.stderr.on("data", (d) => (stderr += d));
  child.stdout.on("data", (d) => (stdout += d));
  const exited = new Promise<number | null>((resolve) =>
    child.on("close", (exitCode: number | null) => resolve(exitCode)),
  );
  let timedOut = false;
  const deadline = setTimeout(() => {
    timedOut = true;
    child.kill();
  }, STARTUP_FAILURE_DEADLINE_MS);
  const code = await exited.finally(() => clearTimeout(deadline));
  if (timedOut) {
    throw new Error(
      `server did not exit within ${STARTUP_FAILURE_DEADLINE_MS}ms: ${stdout}${stderr}`,
    );
  }
  return {
    code,
    message: stderr.split("\n").find((line) => line.includes("Error:")),
  };
}

describe("startup refuses unsafe configuration", () => {
  it("fails closed for each unsafe combination", async () => {
    const oidc = {
      OIDC_ISSUER: "https://issuer.invalid",
      OIDC_AUDIENCE: "bb-mcp",
      OIDC_JWKS_URI: "http://127.0.0.1:1/jwks",
      OIDC_ROLE_MAP: "teacher=instructor",
    };
    expect({
      mtlsWithoutOidc: await startupFailure({ OIDC_MTLS_MODE: "required" }),
      partialOidc: await startupFailure({
        OIDC_ISSUER: "https://issuer.invalid",
        OIDC_ROLE_MAP: "teacher=instructor",
      }),
      mtlsWithoutTls: await startupFailure({
        ...oidc,
        OIDC_MTLS_MODE: "required",
      }),
      proxyMtlsWithoutTrust: await startupFailure({
        ...oidc,
        OIDC_MTLS_MODE: "trusted-proxy",
      }),
      publicWithoutKey: await startupFailure({ HOST: "0.0.0.0" }),
      trustedProxyWithoutOidc: await startupFailure({
        HOST: "0.0.0.0",
        TRUST_PROXY_TLS: "true",
        MCP_API_KEY: KEY,
      }),
    }).toMatchInlineSnapshot(`
      {
        "mtlsWithoutOidc": {
          "code": 1,
          "message": "Fatal: Error: OIDC_MTLS_MODE requires OIDC_ISSUER, OIDC_AUDIENCE and OIDC_JWKS_URI to be configured.",
        },
        "mtlsWithoutTls": {
          "code": 1,
          "message": "Fatal: Error: OIDC_MTLS_MODE=optional|required requires TLS_CERT_PATH, TLS_KEY_PATH and MTLS_CA_PATH (the trusted client-certificate CA bundle). Use OIDC_MTLS_MODE=trusted-proxy with TRUST_PROXY_TLS=true when mTLS terminates at a trusted proxy.",
        },
        "partialOidc": {
          "code": 1,
          "message": "Fatal: Error: OIDC is partially configured. Set OIDC_ISSUER, OIDC_AUDIENCE and OIDC_JWKS_URI together.",
        },
        "proxyMtlsWithoutTrust": {
          "code": 1,
          "message": "Fatal: Error: OIDC_MTLS_MODE=trusted-proxy requires TRUST_PROXY_TLS=true so the listener is restricted to loopback.",
        },
        "publicWithoutKey": {
          "code": 1,
          "message": "Fatal: Error: OIDC_ISSUER, OIDC_AUDIENCE and OIDC_JWKS_URI are required when HOST ("0.0.0.0") is not loopback — a shared API key authenticates the client application but cannot verify caller_identity.userId, role, or FERPA authorization. Configure OIDC for end-user authentication, or bind to loopback for local-only use.",
        },
        "trustedProxyWithoutOidc": {
          "code": 1,
          "message": "Fatal: Error: OIDC_ISSUER, OIDC_AUDIENCE and OIDC_JWKS_URI are required when HOST ("127.0.0.1") is not loopback — a shared API key authenticates the client application but cannot verify caller_identity.userId, role, or FERPA authorization. Configure OIDC for end-user authentication, or bind to loopback for local-only use.",
        },
      }
    `);
  }, 60_000);
});

describe("loopback server without a key", () => {
  it("warns on startup and logs the listening address", async () => {
    const server = await startHttp({});
    await new Promise((r) => setTimeout(r, 300));
    server.child.kill();
    expect(server.output().replaceAll(String(server.port), "PORT"))
      .toMatchInlineSnapshot(`
      "WARNING: MCP_API_KEY is not set. This is only safe because this server is listening on loopback ("127.0.0.1"); on any other host this server refuses to start without a key. The /mcp endpoint accepts requests from anyone who can reach this port with no credential check; tool calls run as the operator-configured local identity (BB_LOCAL_ROLE / BB_LOCAL_FERPA_AUTHORIZED, default student without FERPA access), never as a caller-supplied identity.
      blackboard-learn-mcp HTTP server listening on 127.0.0.1:PORT
        MCP endpoint : http://localhost:PORT/mcp
        Health       : http://localhost:PORT/health
        Metrics      : http://localhost:PORT/metrics
        Manifest     : http://localhost:PORT/manifest
      "
    `);
  }, 60_000);
});
