/** Student submission tools. */

import { z } from "zod";
import { bbClient } from "../bb-client.js";
import {
  checkAuthorization,
  checkCourseMemberEntitlement,
  parseIdentity,
} from "../auth.js";
import { CALLER_IDENTITY_DESCRIPTION } from "../caller-identity-schema.js";
import { withMetrics } from "../metrics.js";

// ── create_assignment_submission ────────────────────────────────────────────

export const CreateAssignmentSubmissionInput = z.object({
  caller_identity: z.unknown(),
  courseId: z.string(),
  columnId: z.string(),
  studentComments: z.string().optional(),
});

export const createAssignmentSubmissionHandler = withMetrics(
  "create_assignment_submission",
  async (args: z.infer<typeof CreateAssignmentSubmissionInput>) => {
    const identity = parseIdentity(args.caller_identity);
    const authCtx = {
      identity,
      toolName: "create_assignment_submission",
      courseId: args.courseId,
    };
    checkAuthorization(authCtx);
    if (authCtx.courseId) {
      await checkCourseMemberEntitlement(authCtx, bbClient);
    }

    const attempt = await bbClient.createAttempt(
      args.courseId,
      args.columnId,
      identity.userId,
      args.studentComments,
    );

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              id: attempt.id,
              userId: attempt.userId,
              status: attempt.status ?? null,
              created: attempt.created ?? null,
              modified: attempt.modified ?? null,
              studentComments: attempt.studentComments ?? null,
              feedback: attempt.feedback ?? null,
              score: attempt.score ?? null,
            },
            null,
            2,
          ),
        },
      ],
    };
  },
);

export const createAssignmentSubmissionSchema = {
  name: "create_assignment_submission",
  description:
    "Creates new assignment attempt submission for caller. Returns created attempt with ID and timestamp.",
  inputSchema: {
    type: "object",
    properties: {
      caller_identity: {
        type: "object",
        description: CALLER_IDENTITY_DESCRIPTION,
      },
      courseId: { type: "string", description: "Blackboard course ID" },
      columnId: {
        type: "string",
        description: "Grade column ID for assignment",
      },
      studentComments: {
        type: "string",
        description: "Optional student comments to attach to submission",
      },
    },
    required: ["caller_identity", "courseId", "columnId"],
  },
};
