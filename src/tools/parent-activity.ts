/**
 * Parent/guardian activity tools (read-only): upcoming assignments and announcements.
 * Each tool requires role=parent and ferpa_authorized=true.
 */

import { z } from "zod";
import { bbClient } from "../bb-client.js";
import { checkAuthorization, parseIdentity } from "../auth.js";
import { CALLER_IDENTITY_DESCRIPTION } from "../caller-identity-schema.js";
import { withMetrics } from "../metrics.js";
import { resolveChildren } from "./parent-shared.js";

// ── get_children_upcoming_assignments ───────────────────────────────────────
export const GetChildrenUpcomingAssignmentsInput = z.object({
  caller_identity: z.unknown(),
  childUserId: z.string().optional(),
  courseId: z.string().optional(),
  daysAhead: z.number().int().min(1).max(90).default(14),
});

export const getChildrenUpcomingAssignmentsHandler = withMetrics(
  "get_children_upcoming_assignments",
  async (args: z.infer<typeof GetChildrenUpcomingAssignmentsInput>) => {
    const identity = parseIdentity(args.caller_identity);
    checkAuthorization({
      identity,
      toolName: "get_children_upcoming_assignments",
    });

    // Get children first
    const children = await resolveChildren(identity);

    // Filter by childUserId if provided
    const targetChildren = args.childUserId
      ? children.filter((c) => c.userId === args.childUserId)
      : children;

    const now = Date.now();
    const cutoff = now + args.daysAhead * 24 * 60 * 60 * 1000;

    const childrenUpcoming: Array<{
      childUserId: string;
      childUserName: string;
      childName?: { given?: string; family?: string };
      courseId: string;
      courseName: string;
      upcomingAssignments: Array<{
        id: string;
        title: string;
        due: string;
        daysUntilDue: number;
        maxScore?: number;
      }>;
    }> = [];

    for (const child of targetChildren) {
      // Get courses for this child
      const courses = await bbClient.getCourses(child.userId);

      // Filter by courseId if provided
      const targetCourses = args.courseId
        ? courses.filter((c) => c.id === args.courseId)
        : courses;

      for (const course of targetCourses) {
        // Get assignments for this course
        const assignments = await bbClient.getAssignments(course.id);

        // Filter upcoming assignments
        const upcomingAssignments: Array<{
          id: string;
          title: string;
          due: string;
          daysUntilDue: number;
          maxScore?: number;
        }> = [];

        for (const assignment of assignments) {
          if (!assignment.due) continue;

          const dueMs = new Date(assignment.due).getTime();
          if (dueMs >= now && dueMs <= cutoff) {
            const daysUntilDue = Math.ceil(
              (dueMs - now) / (24 * 60 * 60 * 1000),
            );

            upcomingAssignments.push({
              id: assignment.id,
              title: assignment.title,
              due: assignment.due,
              daysUntilDue,
              maxScore: assignment.maxScore,
            });
          }
        }

        // Sort by due date
        upcomingAssignments.sort((a, b) => a.daysUntilDue - b.daysUntilDue);

        childrenUpcoming.push({
          childUserId: child.userId,
          childUserName: child.userName,
          childName: child.name,
          courseId: course.id,
          courseName: course.name,
          upcomingAssignments,
        });
      }
    }

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              childrenUpcoming,
              count: childrenUpcoming.length,
            },
            null,
            2,
          ),
        },
      ],
    };
  },
);

export const getChildrenUpcomingAssignmentsSchema = {
  name: "get_children_upcoming_assignments",
  description:
    "Returns upcoming assignments for each child (observed student) within N days. Optionally filter by childUserId or courseId.",
  inputSchema: {
    type: "object",
    properties: {
      caller_identity: {
        type: "object",
        description: CALLER_IDENTITY_DESCRIPTION,
      },
      childUserId: {
        type: "string",
        description: "Blackboard user ID of the child (optional)",
      },
      courseId: {
        type: "string",
        description: "Blackboard course ID (optional)",
      },
      daysAhead: {
        type: "number",
        description: "How many days ahead to look (1-90, default 14)",
        default: 14,
      },
    },
    required: ["caller_identity"],
  },
};

// ── get_children_announcements ──────────────────────────────────────────────
export const GetChildrenAnnouncementsInput = z.object({
  caller_identity: z.unknown(),
  childUserId: z.string().optional(),
  courseId: z.string().optional(),
  unreadOnly: z.boolean().default(false),
});

export const getChildrenAnnouncementsHandler = withMetrics(
  "get_children_announcements",
  async (args: z.infer<typeof GetChildrenAnnouncementsInput>) => {
    const identity = parseIdentity(args.caller_identity);
    checkAuthorization({
      identity,
      toolName: "get_children_announcements",
      courseId: args.courseId,
    });

    if (args.unreadOnly) {
      // Blackboard's announcement API exposes no per-parent read state; a
      // shared "modified" timestamp is not a substitute and would report an
      // arbitrary subset as "unread".
      throw new Error(
        "unreadOnly is not supported: Blackboard does not expose per-parent read state for announcements.",
      );
    }

    // Get children first
    const children = await resolveChildren(identity);

    // Filter by childUserId if provided
    const targetChildren = args.childUserId
      ? children.filter((c) => c.userId === args.childUserId)
      : children;

    const childrenAnnouncements: Array<{
      childUserId: string;
      childUserName: string;
      childName?: { given?: string; family?: string };
      courseId: string;
      courseName: string;
      announcements: Array<{
        id: string;
        title: string;
        body: string;
        created?: string;
        modified?: string;
        author?: string;
      }>;
    }> = [];

    for (const child of targetChildren) {
      // Get courses for this child
      const courses = await bbClient.getCourses(child.userId);

      // Filter by courseId if provided
      const targetCourses = args.courseId
        ? courses.filter((c) => c.id === args.courseId)
        : courses;

      for (const course of targetCourses) {
        // Get announcements for this course
        const announcements = await bbClient.getAnnouncements(course.id);

        childrenAnnouncements.push({
          childUserId: child.userId,
          childUserName: child.userName,
          childName: child.name,
          courseId: course.id,
          courseName: course.name,
          announcements: announcements.map((a) => ({
            id: a.id,
            title: a.title,
            body: a.body,
            created: a.created,
            modified: a.modified,
            author: a.creator?.userName ?? undefined,
          })),
        });
      }
    }

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              childrenAnnouncements,
              count: childrenAnnouncements.length,
            },
            null,
            2,
          ),
        },
      ],
    };
  },
);

export const getChildrenAnnouncementsSchema = {
  name: "get_children_announcements",
  description:
    "Returns announcements for each child (observed student). Optionally filter by childUserId or courseId.",
  inputSchema: {
    type: "object",
    properties: {
      caller_identity: {
        type: "object",
        description: CALLER_IDENTITY_DESCRIPTION,
      },
      childUserId: {
        type: "string",
        description: "Blackboard user ID of the child (optional)",
      },
      courseId: {
        type: "string",
        description: "Blackboard course ID (optional)",
      },
      unreadOnly: {
        type: "boolean",
        description:
          "Not supported: Blackboard exposes no per-parent read state for announcements. Passing true fails the request.",
        default: false,
      },
    },
    required: ["caller_identity"],
  },
};
