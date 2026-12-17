/** Student course tools. */

import { z } from "zod";
import { bbClient } from "../bb-client.js";
import { checkAuthorization, parseIdentity } from "../auth.js";
import { CALLER_IDENTITY_DESCRIPTION } from "../caller-identity-schema.js";
import { withMetrics } from "../metrics.js";

// ── get_my_courses ────────────────────────────────────────────────────────

export const GetMyCoursesInput = z.object({
  caller_identity: z.unknown(),
});

export const getMyCoursesHandler = withMetrics(
  "get_my_courses",
  async (args: z.infer<typeof GetMyCoursesInput>) => {
    const identity = parseIdentity(args.caller_identity);
    checkAuthorization({ identity, toolName: "get_my_courses" });

    const courses = await bbClient.getCourses(identity.userId);

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            courses.map((c) => ({
              id: c.id,
              courseId: c.courseId,
              name: c.name,
              description: c.description ?? null,
              instructor: c.instructor ?? null,
              term: c.term ?? null,
              status: c.availability?.available ?? "Unknown",
            })),
            null,
            2,
          ),
        },
      ],
    };
  },
);

export const getMyCoursesSchema = {
  name: "get_my_courses",
  description: "Returns all courses caller enrolled in.",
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
    },
    required: ["caller_identity"],
  },
};

// ── list_courses ────────────────────────────────────────────────────────────

export const ListCoursesInput = z.object({
  caller_identity: z.unknown(),
  term: z.string().optional(),
  status: z.string().optional(),
});

export const listCoursesHandler = withMetrics(
  "list_courses",
  async (args: z.infer<typeof ListCoursesInput>) => {
    const identity = parseIdentity(args.caller_identity);
    checkAuthorization({ identity, toolName: "list_courses" });

    const courses = await bbClient.getCourses(identity.userId);

    let filtered = courses;
    if (args.term) {
      filtered = filtered.filter((c) => c.term === args.term);
    }
    if (args.status) {
      filtered = filtered.filter(
        (c) => c.availability?.available === args.status,
      );
    }

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            filtered.map((c) => ({
              id: c.id,
              courseId: c.courseId,
              name: c.name,
              description: c.description ?? null,
              instructor: c.instructor ?? null,
              term: c.term ?? null,
              status: c.availability?.available ?? "Unknown",
            })),
            null,
            2,
          ),
        },
      ],
    };
  },
);

export const listCoursesSchema = {
  name: "list_courses",
  description: "Returns all courses caller enrolled in, with optional filters.",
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
      term: { type: "string", description: "Filter by term" },
      status: { type: "string", description: "Filter by course status" },
    },
    required: ["caller_identity"],
  },
};
