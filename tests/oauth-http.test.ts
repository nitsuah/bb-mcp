import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

// Runs the built server (dist/index.js) against a fake Blackboard token
// endpoint, so the callback exercises the real HTTP handlers.
let fake: Server;
let child: ChildProcess;
let port = 0;
let origin = "";

async function freePort(): Promise<number> {
  const s = createServer();
  await new Promise<void>((r) => s.listen(0, "127.0.0.1", r));
  const p = (s.address() as AddressInfo).port;
  await new Promise((r) => s.close(r));
  return p;
}

beforeAll(async () => {
  fake = createServer((req, res) => {
    req.resume();
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({ access_token: "t", expires_in: 3600, token_type: "Bearer" }),
    );
  });
  await new Promise<void>((r) => fake.listen(0, "127.0.0.1", r));
  const fakePort = (fake.address() as AddressInfo).port;
  port = await freePort();
  origin = `http://localhost:${port}`;
  child = spawn(process.execPath, ["dist/index.js"], {
    env: {
      PATH: process.env.PATH ?? "",
      BB_CLIENT_ID: "test-client",
      BB_CLIENT_SECRET: "test-secret",
      BB_BASE_URL: `http://127.0.0.1:${fakePort}`,
      HOST: "127.0.0.1",
      PORT: String(port),
      PUBLIC_BASE_URL: origin,
    },
    stdio: "ignore",
  });
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(`http://127.0.0.1:${port}/health`)).ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not start");
}, 30_000);

afterAll(async () => {
  child?.kill();
  await new Promise((r) => fake?.close(r));
});

async function authorize(base = origin) {
  const res = await fetch(`${base}/oauth/authorize`, { redirect: "manual" });
  const cookie = (res.headers.get("set-cookie") ?? "").split(";")[0];
  const state = new URL(res.headers.get("location") ?? "").searchParams.get("state") ?? "";
  return { res, cookie, state };
}

const callback = (state: string, cookie?: string) =>
  fetch(`${origin}/oauth/callback?code=c&state=${state}`, {
    headers: cookie ? { cookie } : {},
  });

describe("oauth callback over HTTP", () => {
  it("lets two concurrent flows from one browser both complete", async () => {
    const a = await authorize();
    const b = await authorize();
    expect(a.res.status).toBe(302);
    expect(a.cookie.split("=")[0]).not.toBe(b.cookie.split("=")[0]);
    const jar = `${a.cookie}; ${b.cookie}`;
    expect((await callback(b.state, jar)).status).toBe(200);
    expect((await callback(a.state, jar)).status).toBe(200);
  });

  it("rejects a callback without the cookie", async () => {
    const a = await authorize();
    expect((await callback(a.state)).status).toBe(400);
  });

  it("does not clear a pending flow's cookie on a bare or unknown-state callback", async () => {
    const a = await authorize();
    const bare = await fetch(`${origin}/oauth/callback`);
    expect(bare.status).toBe(400);
    expect(bare.headers.get("set-cookie")).toBeNull();
    const unknown = await callback("not-a-state", a.cookie);
    expect(unknown.status).toBe(400);
    expect(unknown.headers.get("set-cookie")).toBeNull();
    const ok = await callback(a.state, a.cookie);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("set-cookie")).toContain("Max-Age=0");
  });

  it("moves the browser to the callback host before setting the cookie", async () => {
    const res = await fetch(`http://127.0.0.1:${port}/oauth/authorize?x=1`, {
      redirect: "manual",
    });
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(`${origin}/oauth/authorize?x=1`);
    expect(res.headers.get("set-cookie")).toBeNull();
    // On the callback host it proceeds (no redirect loop) and sets the cookie.
    const again = await authorize();
    expect(again.res.headers.get("set-cookie")).toContain("HttpOnly");
    expect(again.res.headers.get("location")).toContain("/oauth2/authorizationcode");
  });
});
