import { beforeAll, describe, expect, it } from "vitest";

beforeAll(() => {
  process.env.BB_CLIENT_ID ??= "test-client-id";
  process.env.BB_CLIENT_SECRET ??= "test-client-secret";
});

const MOVED_EXPORTS = [
  "GetChildrenUpcomingAssignmentsInput",
  "getChildrenUpcomingAssignmentsHandler",
  "getChildrenUpcomingAssignmentsSchema",
  "GetChildrenAnnouncementsInput",
  "getChildrenAnnouncementsHandler",
  "getChildrenAnnouncementsSchema",
];

describe("parent-activity exports re-exported from parent.ts", () => {
  it("exports same objects from both modules", async () => {
    const orig = await import("../src/tools/parent.js");
    const neu = await import("../src/tools/parent-activity.js");

    for (const name of MOVED_EXPORTS) {
      expect(orig[name]).toBeDefined();
      expect(neu[name]).toBeDefined();
      expect(orig[name]).toBe(neu[name]);
    }
  });

  it("parent-shared exports are also re-exported from parent.ts", async () => {
    const orig = await import("../src/tools/parent.js");
    const shared = await import("../src/tools/parent-shared.js");

    expect(orig.resolveChildren).toBe(shared.resolveChildren);
    expect(orig.CHILD_RELATIONSHIP_NOTE).toBe(shared.CHILD_RELATIONSHIP_NOTE);
  });
});
