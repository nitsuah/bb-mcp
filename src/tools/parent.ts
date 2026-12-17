/**
 * Parent/guardian-facing MCP tools (read-only).
 * Each tool requires role=parent and ferpa_authorized=true.
 */

import { z } from "zod";
import { bbClient } from "../bb-client.js";
import { checkAuthorization, parseIdentity } from "../auth.js";
import { CALLER_IDENTITY_DESCRIPTION } from "../caller-identity-schema.js";
import { withMetrics } from "../metrics.js";
import { resolveChildren, CHILD_RELATIONSHIP_NOTE } from "./parent-shared.js";

// Re-export for backward compatibility
export {
  resolveChildren,
  type ResolvedChild,
  CHILD_RELATIONSHIP_NOTE,
} from "./parent-shared.js";

// Re-export activity tools
export * from "./parent-activity.js";

// ── get_my_children ─────────────────────────────────────────────────────────
export const GetMyChildrenInput = z.object({
  caller_identity: z.unknown(),
});

export const getMyChildrenHandler = withMetrics(
  "get_my_children",
  async (args: z.infer<typeof GetMyChildrenInput>) => {
    const identity = parseIdentity(args.caller_identity);
    checkAuthorization({
      identity,
      toolName: "get_my_children",
    });

    const children = await resolveChildren(identity);

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              children,
              count: children.length,
              note: CHILD_RELATIONSHIP_NOTE,
            },
            null,
            2,
          ),
        },
      ],
    };
  },
);

export const getMyChildrenSchema = {
  name: "get_my_children",
  description:
    "Returns list of children (observed students) for the parent/guardian.",
  inputSchema: {
    type: "object",
    properties: {
      caller_identity: {
        type: "object",
        description: CALLER_IDENTITY_DESCRIPTION,
      },
    },
    required: ["caller_identity"],
  },
};

// ── get_children_courses ────────────────────────────────────────────────────
export const GetChildrenCoursesInput = z.object({
  caller_identity: z.unknown(),
  childUserId: z.string().optional(),
});

export const getChildrenCoursesHandler = withMetrics(
  "get_children_courses",
  async (args: z.infer<typeof GetChildrenCoursesInput>) => {
    const identity = parseIdentity(args.caller_identity);
    checkAuthorization({
      identity,
      toolName: "get_children_courses",
    });

    // Get children first
    const children = await resolveChildren(identity);

    // Filter by childUserId if provided
    const targetChildren = args.childUserId
      ? children.filter((c) => c.userId === args.childUserId)
      : children;

    interface ChildCourseInfo {
      childUserId: string;
      childUserName: string;
      childName?: { given?: string; family?: string };
      courses: Array<{
        id: string;
        courseId: string;
        name: string;
        description?: string;
        term?: string;
        status: string;
      }>;
    }

    const childrenCourses: ChildCourseInfo[] = [];

    for (const child of targetChildren) {
      // Get courses for this child
      const courses = await bbClient.getCourses(child.userId);

      childrenCourses.push({
        childUserId: child.userId,
        childUserName: child.userName,
        childName: child.name,
        courses: courses.map((c) => ({
          id: c.id,
          courseId: c.courseId,
          name: c.name,
          description: c.description,
          term: c.term,
          status: (c.availability?.available ?? false) ? "Active" : "Inactive",
        })),
      });
    }

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              childrenCourses,
              count: childrenCourses.length,
            },
            null,
            2,
          ),
        },
      ],
    };
  },
);

export const getChildrenCoursesSchema = {
  name: "get_children_courses",
  description:
    "Returns courses for each child (observed student). Optionally filter by childUserId.",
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
    },
    required: ["caller_identity"],
  },
};

// ── get_children_grades ─────────────────────────────────────────────────────
export const GetChildrenGradesInput = z.object({
  caller_identity: z.unknown(),
  childUserId: z.string().optional(),
  courseId: z.string().optional(),
});

export const getChildrenGradesHandler = withMetrics(
  "get_children_grades",
  async (args: z.infer<typeof GetChildrenGradesInput>) => {
    const identity = parseIdentity(args.caller_identity);
    checkAuthorization({
      identity,
      toolName: "get_children_grades",
      courseId: args.courseId,
    });

    // Get children first
    const children = await resolveChildren(identity);

    // Filter by childUserId if provided
    const targetChildren = args.childUserId
      ? children.filter((c) => c.userId === args.childUserId)
      : children;

    const childrenGrades: Array<{
      childUserId: string;
      childUserName: string;
      childName?: { given?: string; family?: string };
      courseId: string;
      courseName: string;
      grades: Array<{
        columnId: string;
        status?: string;
        score?: number | null;
        text?: string;
        feedback?: string;
      }>;
      average?: number | null;
    }> = [];

    for (const child of targetChildren) {
      // Get courses for this child
      const courses = await bbClient.getCourses(child.userId);

      // Filter by courseId if provided
      const targetCourses = args.courseId
        ? courses.filter((c) => c.id === args.courseId)
        : courses;

      for (const course of targetCourses) {
        // Get grades for this child in this course
        const grades = await bbClient.getGrades(course.id, child.userId);

        // Calculate average
        const scoredGrades = grades.filter((g) => g.score != null);
        const average =
          scoredGrades.length > 0
            ? scoredGrades.reduce((sum, g) => sum + (g.score ?? 0), 0) /
              scoredGrades.length
            : null;

        childrenGrades.push({
          childUserId: child.userId,
          childUserName: child.userName,
          childName: child.name,
          courseId: course.id,
          courseName: course.name,
          grades: grades.map((g) => ({
            columnId: g.columnId,
            status: g.status,
            score: g.score,
            text: g.text,
            feedback: g.feedback,
          })),
          average:
            average !== null && average !== undefined
              ? Number(average.toFixed(1))
              : null,
        });
      }
    }

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              childrenGrades,
              count: childrenGrades.length,
            },
            null,
            2,
          ),
        },
      ],
    };
  },
);

export const getChildrenGradesSchema = {
  name: "get_children_grades",
  description:
    "Returns grades for each child (observed student). Optionally filter by childUserId or courseId.",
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
    },
    required: ["caller_identity"],
  },
};
