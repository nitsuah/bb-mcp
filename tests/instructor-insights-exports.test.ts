import { beforeAll, describe, expect, it } from "vitest";

beforeAll(() => {
  process.env.BB_CLIENT_ID ??= "test-client-id";
  process.env.BB_CLIENT_SECRET ??= "test-client-secret";
});

const MOVED_EXPORTS = [
  "GetGradeDistributionInput",
  "getGradeDistributionHandler",
  "getGradeDistributionSchema",
  "GetDiscussionSummaryInput",
  "getDiscussionSummaryHandler",
  "getDiscussionSummarySchema",
  "GetAtRiskStudentsInput",
  "getAtRiskStudentsHandler",
  "getAtRiskStudentsSchema",
  "DraftAnnouncementInput",
  "draftAnnouncementHandler",
  "draftAnnouncementSchema",
] as const;

describe("instructor-insights exports are re-exported from instructor.ts", () => {
  let orig: Record<string, unknown>;
  let neu: Record<string, unknown>;

  beforeAll(async () => {
    const instructorMod = await import("../src/tools/instructor.js");
    const insightsMod = await import("../src/tools/instructor-insights.js");
    orig = instructorMod as Record<string, unknown>;
    neu = insightsMod as Record<string, unknown>;
  });

  for (const name of MOVED_EXPORTS) {
    it(`exports ${name} from both modules identically`, () => {
      expect(orig[name]).toBeDefined();
      expect(neu[name]).toBeDefined();
      expect(orig[name]).toBe(neu[name]);
    });
  }
});
