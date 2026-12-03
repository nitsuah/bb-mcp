import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

beforeAll(() => {
  process.env.BB_CLIENT_ID ??= "test-client-id";
  process.env.BB_CLIENT_SECRET ??= "test-client-secret";
});

vi.mock("../src/bb-client.js", () => ({ bbClient: {} }));

// The real schemas and inputs, with only the handlers replaced.
vi.mock("../src/tools/instructor.js", async (importOriginal) => {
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
  ["list_roster", "ListRoster"],
  ["get_grades", "GetGrades"],
  ["get_submission_status", "GetSubmissionStatus"],
  ["get_grade_distribution", "GetGradeDistribution"],
  ["get_discussion_summary", "GetDiscussionSummary"],
  ["get_at_risk_students", "GetAtRiskStudents"],
  ["draft_announcement", "DraftAnnouncement"],
] as const;

// Type for the instructor tools module exports
interface InstructorToolsModule {
  ListRosterSchema: { description: string };
  ListRosterInput: { shape: unknown };
  listRosterHandler: (args: { requested_by: string }) => string;
  GetGradesSchema: { description: string };
  GetGradesInput: { shape: unknown };
  getGradesHandler: (args: { requested_by: string }) => string;
  GetSubmissionStatusSchema: { description: string };
  GetSubmissionStatusInput: { shape: unknown };
  getSubmissionStatusHandler: (args: { requested_by: string }) => string;
  GetGradeDistributionSchema: { description: string };
  GetGradeDistributionInput: { shape: unknown };
  getGradeDistributionHandler: (args: { requested_by: string }) => string;
  GetDiscussionSummarySchema: { description: string };
  GetDiscussionSummaryInput: { shape: unknown };
  getDiscussionSummaryHandler: (args: { requested_by: string }) => string;
  GetAtRiskStudentsSchema: { description: string };
  GetAtRiskStudentsInput: { shape: unknown };
  getAtRiskStudentsHandler: (args: { requested_by: string }) => string;
  DraftAnnouncementSchema: { description: string };
  DraftAnnouncementInput: { shape: unknown };
  draftAnnouncementHandler: (args: { requested_by: string }) => string;
}

async function load(): Promise<{
  registrations: Array<{ name: string; description: string; inputSchema: unknown; handler: (args: { requested_by: string }) => string }>;
  tools: InstructorToolsModule;
}> {
  const { INSTRUCTOR_TOOL_REGISTRATIONS } = await import(
    "../src/tool-registrations/instructor.js"
  );
  const tools = (await import("../src/tools/instructor.js")) as InstructorToolsModule;
  return { registrations: INSTRUCTOR_TOOL_REGISTRATIONS, tools };
}

describe("INSTRUCTOR_TOOL_REGISTRATIONS", () => {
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
