/**
 * Grade update/delete/exempt MCP tools (moved from grade-writeback.ts).
 * Each tool requires role=instructor or role=admin and ferpa_authorized=true.
 */

import { z } from "zod";
import { bbClient } from "../bb-client.js";
import type { BbAttemptUpdatePayload } from "../bb-client.js";
import {
  checkAuthorization,
  checkCourseEntitlement,
  parseIdentity,
} from "../auth.js";
import { CALLER_IDENTITY_DESCRIPTION } from "../caller-identity-schema.js";
import { withMetrics } from "../metrics.js";
import type { BbAttempt } from "../types.js";

/** Parse a Blackboard timestamp, returning null instead of throwing on an invalid date. */
function toIsoOrNull(value?: string): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

// ── update_grade ────────────────────────────────────────────────────────────
export const UpdateGradeInput = z.object({
  caller_identity: z.unknown(),
  courseId: z.string(),
  columnId: z.string(),
  userId: z.string(),
  score: z.number().int().min(0).optional(),
  status: z
    .enum(["NeedsGrading", "InProgress", "Completed", "Exempt"])
    .optional(),
  feedback: z.string().optional(),
  instructorNotes: z.string().optional(),
});

export const updateGradeHandler = withMetrics(
  "update_grade",
  async (args: z.infer<typeof UpdateGradeInput>) => {
    const identity = parseIdentity(args.caller_identity);
    const authCtx = {
      identity,
      toolName: "update_grade",
      courseId: args.courseId,
    };
    checkAuthorization(authCtx);
    await checkCourseEntitlement(authCtx, bbClient);

    // First, check if there's an existing attempt for this user and column.
    // Lookup failures are propagated rather than swallowed: falling through
    // to createAttempt on a failed read would silently turn a failed
    // update_grade request into an unconditional grade write.
    const grades = await bbClient.getColumnGrades(args.courseId, args.columnId);
    const existingGrade = grades.find((g) => g.userId === args.userId);
    const attemptId = existingGrade?.attempt?.id;

    let attempt: BbAttempt;
    if (attemptId) {
      // Update existing attempt
      attempt = await bbClient.updateAttempt(
        args.courseId,
        args.columnId,
        attemptId,
        {
          score: args.score,
          feedback: args.feedback,
          instructorNotes: args.instructorNotes,
          status: args.status?.toLowerCase() ?? undefined,
        },
      );
    } else {
      // Create new attempt, forwarding the requested grade fields so the
      // first write for a user is not silently dropped.
      const attemptExtra: BbAttemptUpdatePayload = {};
      if (args.score !== undefined) attemptExtra.score = args.score;
      if (args.feedback) attemptExtra.feedback = args.feedback;
      if (args.instructorNotes)
        attemptExtra.instructorNotes = args.instructorNotes;
      if (args.status) attemptExtra.status = args.status.toLowerCase();

      attempt = await bbClient.createAttempt(
        args.courseId,
        args.columnId,
        args.userId,
        undefined,
        attemptExtra,
      );
    }

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              grade: {
                columnId: args.columnId,
                userId: args.userId,
                score: attempt.score,
                status: attempt.status,
                feedback: attempt.feedback,
                instructorNotes: attempt.instructorNotes,
                attempted: toIsoOrNull(attempt.submittedDate),
              },
            },
            null,
            2,
          ),
        },
      ],
    };
  },
);

export const updateGradeSchema = {
  name: "update_grade",
  description:
    "Updates a grade for a specific user in a grade column. Requires instructor or admin role and FERPA authorization.",
  inputSchema: {
    type: "object",
    properties: {
      caller_identity: {
        type: "object",
        description: CALLER_IDENTITY_DESCRIPTION,
      },
      courseId: { type: "string", description: "Blackboard course ID" },
      columnId: { type: "string", description: "Grade column ID" },
      userId: { type: "string", description: "Blackboard user ID" },
      score: { type: "number", description: "Score to assign (optional)" },
      status: {
        type: "string",
        enum: ["NeedsGrading", "InProgress", "Completed", "Exempt"],
        description: "Grade status (optional)",
      },
      feedback: {
        type: "string",
        description: "Feedback for the student (optional)",
      },
      instructorNotes: {
        type: "string",
        description: "Instructor notes (optional)",
      },
    },
    required: ["caller_identity", "courseId", "columnId", "userId"],
  },
};

// ── delete_grade ───────────────────────────────────────────────────────────
export const DeleteGradeInput = z.object({
  caller_identity: z.unknown(),
  courseId: z.string(),
  columnId: z.string(),
  userId: z.string(),
});

export const deleteGradeHandler = withMetrics(
  "delete_grade",
  async (args: z.infer<typeof DeleteGradeInput>) => {
    const identity = parseIdentity(args.caller_identity);
    const authCtx = {
      identity,
      toolName: "delete_grade",
      courseId: args.courseId,
    };
    checkAuthorization(authCtx);
    await checkCourseEntitlement(authCtx, bbClient);

    // Resolve the attempt ID for this user/column before deleting — a
    // Blackboard user ID is not an attempt ID, and deleteAttempt requires
    // the latter as its third argument.
    const grades = await bbClient.getColumnGrades(args.courseId, args.columnId);
    const existingGrade = grades.find((g) => g.userId === args.userId);
    const attemptId = existingGrade?.attempt?.id;

    if (!attemptId) {
      throw new Error(
        `No existing grade attempt found for user ${args.userId} in column ${args.columnId}; cannot delete.`,
      );
    }

    await bbClient.deleteAttempt(args.courseId, args.columnId, attemptId);

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              success: true,
              columnId: args.columnId,
              userId: args.userId,
              message: "Grade attempt deleted",
            },
            null,
            2,
          ),
        },
      ],
    };
  },
);

export const deleteGradeSchema = {
  name: "delete_grade",
  description:
    "Deletes a grade attempt for a specific user in a grade column. Requires instructor or admin role and FERPA authorization.",
  inputSchema: {
    type: "object",
    properties: {
      caller_identity: {
        type: "object",
        description: CALLER_IDENTITY_DESCRIPTION,
      },
      courseId: { type: "string", description: "Blackboard course ID" },
      columnId: { type: "string", description: "Grade column ID" },
      userId: { type: "string", description: "Blackboard user ID" },
    },
    required: ["caller_identity", "courseId", "columnId", "userId"],
  },
};

// ── exempt_grade ───────────────────────────────────────────────────────────
export const ExemptGradeInput = z.object({
  caller_identity: z.unknown(),
  courseId: z.string(),
  columnId: z.string(),
  userId: z.string(),
});

export const exemptGradeHandler = withMetrics(
  "exempt_grade",
  async (args: z.infer<typeof ExemptGradeInput>) => {
    const identity = parseIdentity(args.caller_identity);
    const authCtx = {
      identity,
      toolName: "exempt_grade",
      courseId: args.courseId,
    };
    checkAuthorization(authCtx);
    await checkCourseEntitlement(authCtx, bbClient);

    // Resolve the attempt ID for this user/column before exempting — a
    // Blackboard user ID is not an attempt ID, and updateAttempt requires
    // the latter as its third argument.
    const grades = await bbClient.getColumnGrades(args.courseId, args.columnId);
    const existingGrade = grades.find((g) => g.userId === args.userId);
    const attemptId = existingGrade?.attempt?.id;

    if (!attemptId) {
      throw new Error(
        `No existing grade attempt found for user ${args.userId} in column ${args.columnId}; cannot exempt.`,
      );
    }

    await bbClient.updateAttempt(args.courseId, args.columnId, attemptId, {
      status: "exempt",
    });

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              success: true,
              columnId: args.columnId,
              userId: args.userId,
              message: "Grade exempted",
            },
            null,
            2,
          ),
        },
      ],
    };
  },
);

export const exemptGradeSchema = {
  name: "exempt_grade",
  description:
    "Exempts a grade for a specific user in a grade column. Requires instructor or admin role and FERPA authorization.",
  inputSchema: {
    type: "object",
    properties: {
      caller_identity: {
        type: "object",
        description: CALLER_IDENTITY_DESCRIPTION,
      },
      courseId: { type: "string", description: "Blackboard course ID" },
      columnId: { type: "string", description: "Grade column ID" },
      userId: { type: "string", description: "Blackboard user ID" },
    },
    required: ["caller_identity", "courseId", "columnId", "userId"],
  },
};
