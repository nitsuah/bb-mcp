/** Student announcement tools. */

import { z } from "zod";
import { bbClient } from "../bb-client.js";
import {
  checkAuthorization,
  checkCourseMemberEntitlement,
  parseIdentity,
} from "../auth.js";
import { CALLER_IDENTITY_DESCRIPTION } from "../caller-identity-schema.js";
import { withMetrics } from "../metrics.js";

// ── get_announcements ───────────────────────────────────────────────────────

export const GetAnnouncementsInput = z.object({
  caller_identity: z.unknown(),
  courseId: z.string(),
  unreadOnly: z.boolean().default(false),
});

export const getAnnouncementsHandler = withMetrics(
  "get_announcements",
  async (args: z.infer<typeof GetAnnouncementsInput>) => {
    const identity = parseIdentity(args.caller_identity);
    const authCtx = {
      identity,
      toolName: "get_announcements",
      courseId: args.courseId,
    };
    checkAuthorization(authCtx);
    if (authCtx.courseId) {
      await checkCourseMemberEntitlement(authCtx, bbClient);
    }

    const announcements = await bbClient.getAnnouncements(args.courseId);

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            announcements.map((a) => ({
              id: a.id,
              title: a.title,
              body: a.body,
              created: a.created ?? null,
              modified: a.modified ?? null,
              author: a.creator?.userName ?? null,
            })),
            null,
            2,
          ),
        },
      ],
    };
  },
);

export const getAnnouncementsSchema = {
  name: "get_announcements",
  description: "Returns announcements for a course.",
  inputSchema: {
    type: "object",
    properties: {
      caller_identity: {
        type: "object",
        description: CALLER_IDENTITY_DESCRIPTION,
      },
      courseId: { type: "string" },
      unreadOnly: { type: "boolean", default: false },
    },
    required: ["caller_identity", "courseId"],
  },
};
