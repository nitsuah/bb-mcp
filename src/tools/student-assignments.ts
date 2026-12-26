/** Student assignment tools. */

import { z } from "zod";
import { bbClient } from "../bb-client.js";
import {
  checkAuthorization,
  checkCourseMemberEntitlement,
  parseIdentity,
} from "../auth.js";
import { CALLER_IDENTITY_DESCRIPTION } from "../caller-identity-schema.js";
import { emitCourseViewed } from "../events.js";
import { withMetrics } from "../metrics.js";
import type { BbAssignment } from "../types.js";

// ── get_upcoming_assignments ────────────────────────────────────────────────

export const GetUpcomingAssignmentsInput = z.object({
  caller_identity: z.unknown(),
  courseId: z.string().optional(),
  daysAhead: z.number().int().min(1).max(90).default(14),
});

export const getUpcomingAssignmentsHandler = withMetrics(
  "get_upcoming_assignments",
  async (args: z.infer<typeof GetUpcomingAssignmentsInput>) => {
    const identity = parseIdentity(args.caller_identity);
    const authCtx = {
      identity,
      toolName: "get_upcoming_assignments",
      courseId: args.courseId,
    };
    checkAuthorization(authCtx);
    if (authCtx.courseId) {
      await checkCourseMemberEntitlement(authCtx, bbClient);
    }

    const courses = args.courseId
      ? [await bbClient.getCourse(args.courseId)]
      : await bbClient.getCourses(identity.userId);

    const cutoff = Date.now() + args.daysAhead * 24 * 60 * 60 * 1000;
    const now = Date.now();

    const upcoming: Array<
      BbAssignment & { courseName?: string; courseId?: string }
    > = [];
    for (const course of courses) {
      const assignments = await bbClient.getAssignments(course.id);
      for (const a of assignments) {
        if (!a.due) continue;
        const dueMs = new Date(a.due).getTime();
        if (dueMs >= now && dueMs <= cutoff) {
          upcoming.push({
            ...a,
            courseName: course.name,
            courseId: course.courseId,
          });
        }
      }
    }

    upcoming.sort(
      (a, b) => new Date(a.due!).getTime() - new Date(b.due!).getTime(),
    );

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            upcoming.map((a) => ({
              id: a.id,
              title: a.title,
              course: a.courseName ?? null,
              courseId: a.courseId ?? null,
              due: a.due,
              dueIn: a.due
                ? `${Math.ceil((new Date(a.due).getTime() - now) / 86_400_000)} days`
                : null,
              maxScore: a.maxScore ?? null,
            })),
            null,
            2,
          ),
        },
      ],
    };
  },
);

export const getUpcomingAssignmentsSchema = {
  name: "get_upcoming_assignments",
  description:
    "Returns assignments due within N days, sorted by due date. Optionally scoped to one course.",
  inputSchema: {
    type: "object",
    properties: {
      caller_identity: {
        type: "object",
        description: CALLER_IDENTITY_DESCRIPTION,
      },
      courseId: {
        type: "string",
        description: "Blackboard course ID (optional)",
      },
      daysAhead: {
        type: "number",
        description: "How many days ahead to look (1–90, default 14)",
        default: 14,
      },
    },
    required: ["caller_identity"],
  },
};

// ── get_course_content ──────────────────────────────────────────────────────

export const GetCourseContentInput = z.object({
  caller_identity: z.unknown(),
  courseId: z.string(),
  searchQuery: z.string().optional(),
});

export const getCourseContentHandler = withMetrics(
  "get_course_content",
  async (args: z.infer<typeof GetCourseContentInput>) => {
    const identity = parseIdentity(args.caller_identity);
    const authCtx = {
      identity,
      toolName: "get_course_content",
      courseId: args.courseId,
    };
    checkAuthorization(authCtx);
    if (authCtx.courseId) {
      await checkCourseMemberEntitlement(authCtx, bbClient);
    }

    const content = await bbClient.getCourseContent(args.courseId);
    emitCourseViewed(identity.userId, args.courseId);

    let items = content;
    if (args.searchQuery) {
      const q = args.searchQuery.toLowerCase();
      items = content.filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          c.body?.toLowerCase().includes(q),
      );
    }

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            items.map((c) => ({
              id: c.id,
              title: c.title,
              type: c.contentHandler?.id ?? "unknown",
              available: c.availability?.available ?? "Unknown",
              body: c.body ?? null,
            })),
            null,
            2,
          ),
        },
      ],
    };
  },
);

export const getCourseContentSchema = {
  name: "get_course_content",
  description:
    "Returns course modules and materials. Supports optional keyword search.",
  inputSchema: {
    type: "object",
    properties: {
      caller_identity: {
        type: "object",
        description: CALLER_IDENTITY_DESCRIPTION,
      },
      courseId: { type: "string", description: "Blackboard course ID" },
      searchQuery: { type: "string", description: "Keyword search (optional)" },
    },
    required: ["caller_identity", "courseId"],
  },
};

// ── get_course_contents ─────────────────────────────────────────────────────

export const GetCourseContentsInput = z.object({
  caller_identity: z.unknown(),
  courseId: z.string(),
  searchQuery: z.string().optional(),
});

export const getCourseContentsHandler = withMetrics(
  "get_course_contents",
  async (args: z.infer<typeof GetCourseContentsInput>) =>
    getCourseContentHandler(args),
);

export const getCourseContentsSchema = {
  name: "get_course_contents",
  description:
    "Compatibility alias for get_course_content. Returns course modules and materials.",
  inputSchema: getCourseContentSchema.inputSchema,
};
