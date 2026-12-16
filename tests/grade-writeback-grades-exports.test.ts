import { beforeAll, describe, expect, it } from "vitest";

beforeAll(() => {
  process.env.BB_CLIENT_ID ??= "test-client-id";
  process.env.BB_CLIENT_SECRET ??= "test-client-secret";
});

const MOVED_EXPORTS = [
  "UpdateGradeInput",
  "updateGradeHandler",
  "updateGradeSchema",
  "DeleteGradeInput",
  "deleteGradeHandler",
  "deleteGradeSchema",
  "ExemptGradeInput",
  "exemptGradeHandler",
  "exemptGradeSchema",
];

describe("grade-writeback-grades exports", () => {
  it("exports all moved symbols from the new module", async () => {
    const neu = await import("../src/tools/grade-writeback-grades.js");
    for (const name of MOVED_EXPORTS) {
      expect(neu).toHaveProperty(name);
      expect(neu[name]).toBeDefined();
    }
  });

  it("re-exports the same symbols from the original module", async () => {
    const orig = await import("../src/tools/grade-writeback.js");
    const neu = await import("../src/tools/grade-writeback-grades.js");
    for (const name of MOVED_EXPORTS) {
      expect(orig).toHaveProperty(name);
      expect(orig[name]).toBe(neu[name]);
    }
  });
});
