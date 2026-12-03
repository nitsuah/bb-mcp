import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

beforeAll(() => {
  process.env.BB_CLIENT_ID ??= "test-client-id";
  process.env.BB_CLIENT_SECRET ??= "test-client-secret";
});

vi.mock("../src/bb-client.js", () => ({ bbClient: {} }));

// The real schemas and inputs, with only the handlers replaced.
vi.mock("../src/tools/webhook-tools.js", async (importOriginal) => {
  const real = await importOriginal<Record<string, unknown>>();
  return Object.fromEntries(
    Object.entries(real).map(([key, value]) => [
      key,
      key.endsWith("Handler") ? vi.fn(() => `${key} result`) : value,
    ]),
  );
});

// Recorded from src/index.ts before the move: the order, and which schema, input and handler belong together.
const TOOLS = [
  ["list_webhook_subscriptions", "ListWebhookSubscriptions"],
  ["get_webhook_subscription", "GetWebhookSubscription"],
  ["create_webhook_subscription", "CreateWebhookSubscription"],
  ["update_webhook_subscription", "UpdateWebhookSubscription"],
  ["delete_webhook_subscription", "DeleteWebhookSubscription"],
] as const;

async function load() {
  const { WEBHOOK_TOOL_REGISTRATIONS } = await import(
    "../src/tool-registrations/webhook.js"
  );
  const tools = (await import("../src/tools/webhook-tools.js")) as Record<
    string,
    any
  >;
  return { registrations: WEBHOOK_TOOL_REGISTRATIONS, tools };
}

describe("WEBHOOK_TOOL_REGISTRATIONS", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("lists the five tools in their original order", async () => {
    const { registrations } = await load();
    expect(registrations.map((tool) => tool.name)).toEqual(
      TOOLS.map(([name]) => name),
    );
  });

  it.each(TOOLS)(
    "%s uses its own schema, input and handler",
    async (name, base) => {
      const { registrations, tools } = await load();
      const camel = base[0].toLowerCase() + base.slice(1);
      const tool = registrations.find((entry) => entry.name === name)!;

      expect(tool.description).toBe(tools[`${camel}Schema`].description);
      expect(tool.description).toMatch(/Requires admin role/);
      expect(tool.inputSchema).toBe(tools[`${base}Input`].shape);

      const args = { requested_by: name };
      expect(tool.handler(args)).toBe(`${camel}Handler result`);
      expect(tools[`${camel}Handler`]).toHaveBeenCalledExactlyOnceWith(args);
    },
  );
});
