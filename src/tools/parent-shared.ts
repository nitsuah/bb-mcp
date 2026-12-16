/**
 * Shared types and helpers for parent tools.
 */

import { bbClient } from "../bb-client.js";
import type { CallerIdentity } from "../auth.js";

export interface ResolvedChild {
  userId: string;
  userName: string;
  name?: { given?: string; family?: string };
  relationship: string;
}

/**
 * Blackboard's public REST API does not expose an explicit parent/guardian
 * relationship resource. Children are inferred from course co-enrollment:
 * any user holding the Student role in a course where the caller holds the
 * Observer role. This is a best-effort heuristic, not a verified guardian
 * mapping — institutions that need precise parent-child association should
 * verify it through their SIS integration.
 */
export const CHILD_RELATIONSHIP_NOTE =
  "Children are inferred from course co-enrollment (Student role in a course " +
  "where the caller holds the Observer role), because Blackboard's public REST " +
  "API does not expose an explicit guardian relationship. Verify guardian " +
  "associations with your Blackboard administrator if a precise parent-child " +
  "mapping is required.";

/** Resolve the caller's children via best-effort Observer/Student co-enrollment. */
export async function resolveChildren(
  identity: CallerIdentity,
): Promise<ResolvedChild[]> {
  // Get the parent's user info first to observe their children
  await bbClient.get(`/users/${encodeURIComponent(identity.userId)}`);

  const courses = await bbClient.getCourses(identity.userId);

  const children: ResolvedChild[] = [];

  for (const course of courses) {
    const enrollments = await bbClient.getEnrolledUsers(course.id);
    const isObserver = enrollments.some(
      (e) => (e.userId ?? e.id) === identity.userId && e.role === "Observer",
    );
    if (!isObserver) continue;

    for (const user of enrollments) {
      const effectiveId = user.userId ?? user.id;
      if (effectiveId === identity.userId) continue;
      // Narrow to Student-role co-enrollees to avoid surfacing instructors,
      // TAs, or other observers as "children".
      if (user.role !== "Student") continue;
      if (children.some((c) => c.userId === effectiveId)) continue;

      children.push({
        userId: effectiveId,
        userName: user.userName,
        name: user.name,
        relationship: "observed_student",
      });
    }
  }

  return children;
}
