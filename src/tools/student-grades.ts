/** Student grade tools. */

import { z } from "zod";
import { bbClient } from "../bb-client.js";
import {
  checkAuthorization,
  checkCourseMemberEntitlement,
  parseIdentity,
} from "../auth.js";
import { CALLER_IDENTITY_DESCRIPTION } from "../caller-identity-schema.js";
import { withMetrics } from "../metrics.js";

// ── get_my_grades ───────────────────────────────────────────────────────────

export const GetMyGradesInput = z.object({
  caller_identity: z.unknown(),
  courseId: z.string().optional(),
});

export const getMyGradesHandler = withMetrics(
  "get_my_grades",
  async (args: z.infer<typeof GetMyGradesInput>) => {
    const identity = parseIdentity(args.caller_identity);
    const authCtx = {
      identity,
      toolName: "get_my_grades",
      courseId: args.courseId,
    };
    checkAuthorization(authCtx);
    if (authCtx.courseId) {
      await checkCourseMemberEntitlement(authCtx, bbClient);
    }

    const courses = args.courseId
      ? [await bbClient.getCourse(args.courseId)]
      : await bbClient.getCourses(identity.userId);

    const result = [];
    for (const course of courses) {
      const grades = await bbClient.getGrades(course.id, identity.userId);
      const scored = grades.filter((g) => g.score != null);
      const total = scored.reduce((s, g) => s + (g.score ?? 0), 0);
      const avg = scored.length > 0 ? (total / scored.length).toFixed(1) : null;

      result.push({
        course: course.name,
        courseId: course.courseId,
        average: avg,
        grades: grades.map((g) => ({
          columnId: g.columnId,
          status: g.status ?? null,
          score: g.score ?? null,
          text: g.text ?? null,
          feedback: g.feedback ?? null,
        })),
      });
    }

    return {
      content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
    };
  },
);

export const getMyGradesSchema = {
  name: "get_my_grades",
  description: "Returns caller's grades. Optionally scoped to one course.",
  inputSchema: {
    type: "object",
    properties: {
      caller_identity: {
        type: "object",
        description: CALLER_IDENTITY_DESCRIPTION,
        properties: {
          userId: { type: "string" },
          role: { type: "string", enum: ["student", "instructor", "admin"] },
          ferpa_authorized: { type: "boolean" },
        },
        required: ["userId", "role", "ferpa_authorized"],
      },
      courseId: {
        type: "string",
        description: "Blackboard course ID (optional)",
      },
    },
    required: ["caller_identity"],
  },
};

// ── get_assignment_feedback ─────────────────────────────────────────────────

export const GetAssignmentFeedbackInput = z.object({
  caller_identity: z.unknown(),
  courseId: z.string(),
  columnId: z.string(),
});

export const getAssignmentFeedbackHandler = withMetrics(
  "get_assignment_feedback",
  async (args: z.infer<typeof GetAssignmentFeedbackInput>) => {
    const identity = parseIdentity(args.caller_identity);
    const authCtx = {
      identity,
      toolName: "get_assignment_feedback",
      courseId: args.courseId,
    };
    checkAuthorization(authCtx);
    if (authCtx.courseId) {
      await checkCourseMemberEntitlement(authCtx, bbClient);
    }

    const grades = await bbClient.getColumnGrades(args.courseId, args.columnId);
    const grade = grades.find((g) => g.userId === identity.userId);

    if (!grade) {
      return {
        content: [
          {
            type: "text",
            text: "No grade found for assignment.",
          },
        ],
      };
    }

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              score: grade.score ?? null,
              status: grade.status ?? null,
              feedback: grade.feedback ?? null,
              instructorNotes: grade.instructor_notes ?? null,
              studentComments: grade.attempt?.studentComments ?? null,
              attemptFeedback: grade.attempt?.feedback ?? null,
            },
            null,
            2,
          ),
        },
      ],
    };
  },
);

export const getAssignmentFeedbackSchema = {
  name: "get_assignment_feedback",
  description:
    "Returns instructor comments, rubric scores, and feedback for assignment.",
  inputSchema: {
    type: "object",
    properties: {
      caller_identity: {
        type: "object",
        description: CALLER_IDENTITY_DESCRIPTION,
      },
      courseId: { type: "string" },
      columnId: {
        type: "string",
        description: "Grade column ID for assignment",
      },
    },
    required: ["caller_identity", "courseId", "columnId"],
  },
};
