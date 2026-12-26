import { describe, expect, it, vi } from "vitest";
import {
  ACTIVITY_EVENT_TYPES,
  ActivityEventSchema,
  parseActivityEvent,
} from "../src/events.js";

const base = {
  eventId: "evt-1",
  occurredAt: "2026-11-25T12:00:00Z",
  userId: "user-1",
};

describe("ActivityEventSchema", () => {
  it.each([
    { ...base, type: "grade.posted", courseId: "course-1", columnId: "column-1" },
    { ...base, type: "submission.created", courseId: "course-1", assignmentId: "assignment-1" },
    { ...base, type: "login.recorded" },
    { ...base, type: "course.updated", courseId: "course-1", changed: ["name"] },
    { ...base, type: "course_viewed", courseId: "course-1" },
  ])("accepts a valid $type event", (event) => {
    expect(ActivityEventSchema.safeParse(event).success).toBe(true);
    expect(parseActivityEvent(event)).toEqual(event);
  });

  it("rejects an unknown event type", () => {
    expect(parseActivityEvent({ ...base, type: "user.deleted" })).toBeNull();
  });

  it("rejects missing required fields", () => {
    expect(parseActivityEvent({ ...base, type: "grade.posted", courseId: "course-1" })).toBeNull();
  });

  it("rejects invalid datetimes", () => {
    expect(parseActivityEvent({ ...base, occurredAt: "yesterday", type: "login.recorded" })).toBeNull();
  });

  it("rejects an empty changed list", () => {
    expect(parseActivityEvent({ ...base, type: "course.updated", courseId: "course-1", changed: [] })).toBeNull();
  });

  it("rejects a course view without a course ID", () => {
    expect(parseActivityEvent({ ...base, type: "course_viewed" })).toBeNull();
    expect(parseActivityEvent({ ...base, type: "course_viewed", courseId: "" })).toBeNull();
  });

  it("exposes the five supported event types", () => {
    expect(ACTIVITY_EVENT_TYPES).toHaveLength(5);
    expect(ACTIVITY_EVENT_TYPES).toEqual([
      "grade.posted",
      "submission.created",
      "login.recorded",
      "course.updated",
      "course_viewed",
    ]);
  });
});

describe("course view metric", () => {
  it("counts emitted course_viewed events, not tool calls", async () => {
    vi.resetModules();
    vi.stubEnv("BB_CLIENT_ID", "test-client-id");
    vi.stubEnv("BB_CLIENT_SECRET", "test-client-secret");
    const { emitCourseViewed, onActivityEvent } = await import("../src/events.js");
    const { getMetricsText, recordToolCall } = await import("../src/metrics.js");
    const seen: unknown[] = [];
    const off = onActivityEvent((event) => seen.push(event));

    recordToolCall("get_my_courses", 5, false);
    expect(getMetricsText()).toContain("\nbb_mcp_course_views_total 0\n");

    emitCourseViewed("user-1", "course-1");
    emitCourseViewed("user-2", "course-1");

    expect(seen).toMatchObject([
      { type: "course_viewed", userId: "user-1", courseId: "course-1" },
      { type: "course_viewed", userId: "user-2", courseId: "course-1" },
    ]);
    const text = getMetricsText();
    expect(text).toContain("\nbb_mcp_course_views_total 2\n");
    expect(text).not.toContain("bb_mcp_tool_viewed_total");

    off();
    vi.unstubAllEnvs();
  });
});
