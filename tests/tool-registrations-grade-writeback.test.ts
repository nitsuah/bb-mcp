import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type {
  CreateAssignmentInput,
  CreateGradeColumnInput,
  UpdateGradeInput,
  DeleteGradeInput,
  ExemptGradeInput,
  GetGradeColumnInput,
} from "../src/tools/grade-writeback.js";

beforeAll(() => {
  process.env.BB_CLIENT_ID ??= "test-client-id";
  process.env.BB_CLIENT_SECRET ??= "test-client-secret";
});

vi.mock("../src/bb-client.js", () => ({ bbClient: {} }));

// The real schemas and inputs, with only the handlers replaced.
vi.mock("../src/tools/grade-writeback.js", async (importOriginal) => {
  const real = await importOriginal<
    Record<string, unknown>
  >();
  return Object.fromEntries(
    Object.entries(real).map(([key, value]) => [
      key,
      key.endsWith("Handler") ? vi.fn(() => `${key} result`) : value,
    ]),
  );
});

// Recorded from src/index.ts before the move: the order, and which schema, input and handler belong together.
const TOOLS = [
  ["create_assignment", "CreateAssignment"],
  ["create_grade_column", "CreateGradeColumn"],
  ["update_grade", "UpdateGrade"],
  ["delete_grade", "DeleteGrade"],
  ["exempt_grade", "ExemptGrade"],
  ["get_grade_column", "GetGradeColumn"],
] as const;

interface GradeWritebackTools {
  createAssignmentSchema: { description: string };
  CreateAssignmentInput: { shape: z.ZodObject<any> };
  createAssignmentHandler: (args: z.infer<typeof CreateAssignmentInput>) => Promise<unknown>;
  createGradeColumnSchema: { description: string };
  CreateGradeColumnInput: { shape: z.ZodObject<any> };
  createGradeColumnHandler: (args: z.infer<typeof CreateGradeColumnInput>) => Promise<unknown>;
  updateGradeSchema: { description: string };
  UpdateGradeInput: { shape: z.ZodObject<any> };
  updateGradeHandler: (args: z.infer<typeof UpdateGradeInput>) => Promise<unknown>;
  deleteGradeSchema: { description: string };
  DeleteGradeInput: { shape: z.ZodObject<any> };
  deleteGradeHandler: (args: z.infer<typeof DeleteGradeInput>) => Promise<unknown>;
  exemptGradeSchema: { description: string };
  ExemptGradeInput: { shape: z.ZodObject<any> };
  exemptGradeHandler: (args: z.infer<typeof ExemptGradeInput>) => Promise<unknown>;
  getGradeColumnSchema: { description: string };
  GetGradeColumnInput: { shape: z.ZodObject<any> };
  getGradeColumnHandler: (args: z.infer<typeof GetGradeColumnInput>) => Promise<unknown>;
}

interface LoadResult {
  registrations: { name: string; description: string; inputSchema: unknown; handler: (args: unknown) => Promise<unknown> }[];
  tools: GradeWritebackTools;
}

async function load(): Promise<LoadResult> {
  const { GRADE_WRITEBACK_TOOL_REGISTRATIONS } = await import(
    "../src/tool-registrations/grade-writeback.js"
  );
  const tools = (await import("../src/tools/grade-writeback.js")) as GradeWritebackTools;
  return { registrations: GRADE_WRITEBACK_TOOL_REGISTRATIONS, tools };
}

describe("GRADE_WRITEBACK_TOOL_REGISTRATIONS", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("lists the tools in their original order", async () => {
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
      expect(tool.inputSchema).toBe(tools[`${base}Input`].shape);

      const args = { requested_by: name };
      expect(tool.handler(args)).toBe(`${camel}Handler result`);
      expect(tools[`${camel}Handler`]).toHaveBeenCalledExactlyOnceWith(args);
    },
  );
});
