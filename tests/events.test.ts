import { describe, expect, it } from "vitest";
import {
  ACTIVITY_EVENT_TYPES,
  ActivityEventSchema,
  parseActivityEvent,
  onActivityEvent,
} from "../src/events.js";
import { emitCourseViewed } from "../src/events.js";
import { getMetricsSummary } from "../src/metrics.js";

const base = {
  eventId: "evt-1",
  occurredAt: "2026-11-25T12:00:00Z",
  userId: "user-1",
};

describe("ActivityEventSchema", () => {
  // ... existing tests ...

  it("emits course_viewed event and increments metric", () => {
    let capturedEvent = null;
    const eventListener = (event) => {
      capturedEvent = event;
    };

    // Subscribe to events first using onActivityEvent
    const unsubscribeSubscription = onActivityEvent(eventListener);

    // Now emit the event
    emitCourseViewed("user-1", "course-1");

    // Unsubscribe after capturing
    unsubscribeSubscription();

    // Verify the event was captured
    expect(capturedEvent).not.toBeNull();
    expect(capturedEvent).toEqual({
      type: "course_viewed",
      eventId: expect.any(String),
      occurredAt: expect.any(String),
      userId: "user-1",
      courseId: "course-1",
    });

    // Verify the metric was incremented
    const metrics = getMetricsSummary();
    expect(metrics["course-1"]?.calls).toBeGreaterThanOrEqual(1);
    expect(metrics["course-1"]?.errors).toBe(0);
  });
});