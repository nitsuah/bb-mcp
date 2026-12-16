import { beforeAll, describe, expect, it } from "vitest";

beforeAll(() => {
  process.env.BB_CLIENT_ID ??= "test-client-id";
  process.env.BB_CLIENT_SECRET ??= "test-client-secret";
});

const MOVED_EXPORTS = [
  "ListEnrollmentsInput",
  "listEnrollmentsHandler",
  "listEnrollmentsSchema",
  "CreateEnrollmentInput",
  "createEnrollmentHandler",
  "createEnrollmentSchema",
  "UpdateEnrollmentInput",
  "updateEnrollmentHandler",
  "updateEnrollmentSchema",
  "DeleteEnrollmentInput",
  "deleteEnrollmentHandler",
  "deleteEnrollmentSchema",
];

describe("admin-enrollments exports re-exported from admin.ts", () => {
  let orig: Record<string, unknown>;
  let neu: Record<string, unknown>;

  beforeAll(async () => {
    const [adminModule, adminEnrollmentsModule] = await Promise.all([
      import("../src/tools/admin.js"),
      import("../src/tools/admin-enrollments.js"),
    ]);
    orig = adminModule;
    neu = adminEnrollmentsModule;
  });

  for (const name of MOVED_EXPORTS) {
    it(`exports ${name} from both modules`, () => {
      expect(orig[name]).toBeDefined();
      expect(neu[name]).toBeDefined();
    });

    it(`exports same object for ${name}`, () => {
      expect(orig[name]).toBe(neu[name]);
    });
  }
});
