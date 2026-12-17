/**
 * Instructor grade write-back MCP tools.
 * Each tool requires role=instructor or role=admin and ferpa_authorized=true.
 */

import { z } from "zod";
import { bbClient } from "../bb-client.js";
import {
  checkAuthorization,
  checkCourseEntitlement,
  parseIdentity,
} from "../auth.js";
import { CALLER_IDENTITY_DESCRIPTION } from "../caller-identity-schema.js";
import { withMetrics } from "../metrics.js";

interface BbGradeColumn {
  id: string;
  columnId: string;
  name: string;
  description?: string;
  pointsPossible?: number;
  weight?: number;
  gradingType?: string;
  contentId?: string;
}

interface BbContentItem {
  id: string;
  title: string;
  body?: string;
  contentHandler?: { id: string };
  availability?: { available: string };
}

// ── create_assignment ───────────────────────────────────────────────────────
// Full instructor assignment-creation flow: unlike create_grade_column (which
// only adds a gradebook column), this creates the student-visible course
// content item *and* its paired, linked grade column in one call — the two
// halves an instructor actually needs to publish a new assignment.
export const CreateAssignmentInput = z.object({
  caller_identity: z.unknown(),
  courseId: z.string(),
  title: z.string().min(1).max(255),
  instructions: z.string().optional(),
  pointsPossible: z.number().int().min(0).default(100),
  dueDate: z.iso
    .datetime({ offset: true })
    .optional()
    .describe("ISO 8601 due date/time (optional)"),
  parentContentId: z
    .string()
    .optional()
    .describe(
      "Content folder to nest the assignment under (optional; defaults to the course's top-level content area)",
    ),
  available: z.boolean().default(true),
});

export const createAssignmentHandler = withMetrics(
  "create_assignment",
  async (args: z.infer<typeof CreateAssignmentInput>) => {
    const identity = parseIdentity(args.caller_identity);
    const authCtx = {
      identity,
      toolName: "create_assignment",
      courseId: args.courseId,
    };
    checkAuthorization(authCtx);
    await checkCourseEntitlement(authCtx, bbClient);

    const contentBase = `/courses/${encodeURIComponent(args.courseId)}/contents`;
    const contentUrl = args.parentContentId
      ? `${contentBase}/${encodeURIComponent(args.parentContentId)}/children`
      : contentBase;

    // Step 1: create the student-visible content item.
    const contentRes = await bbClient.post<BbContentItem>(contentUrl, {
      title: args.title,
      body: args.instructions,
      contentHandler: { id: "resource/x-bb-assignment" },
      availability: { available: args.available ? "Yes" : "No" },
    });

    // Step 2: create the linked grade column. If this fails, the content
    // item from step 1 already exists but has no grade column yet — surface
    // that explicitly rather than leaving the caller to guess why grading
    // the new assignment doesn't work.
    let gradeColumn: BbGradeColumn;
    try {
      const columnRes = await bbClient.post<BbGradeColumn>(
        `/courses/${encodeURIComponent(args.courseId)}/gradebook/columns`,
        {
          name: args.title,
          description: args.instructions,
          pointsPossible: args.pointsPossible,
          gradingType: "POINT",
          contentId: contentRes.data.id,
          ...(args.dueDate ? { grading: { due: args.dueDate } } : {}),
        },
      );
      gradeColumn = columnRes.data;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(
        `Assignment content item "${args.title}" (contentId=${contentRes.data.id}) was created, ` +
          `but creating its linked grade column failed: ${message}. ` +
          "The content item exists in Blackboard without a grade column — " +
          `retry with create_grade_column, passing contentId="${contentRes.data.id}" to link it to this content item instead of creating a standalone column, or delete the orphaned content item.`,
        { cause: error },
      );
    }

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              assignment: {
                contentId: contentRes.data.id,
                title: contentRes.data.title,
                available: contentRes.data.availability?.available ?? null,
                columnId: gradeColumn.columnId ?? gradeColumn.id,
                pointsPossible:
                  gradeColumn.pointsPossible ?? args.pointsPossible,
                dueDate: args.dueDate ?? null,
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

export const createAssignmentSchema = {
  name: "create_assignment",
  description:
    "Creates a new instructor assignment: a student-visible content item plus its linked, gradable grade column, in one call. Requires instructor or admin role.",
  inputSchema: {
    type: "object",
    properties: {
      caller_identity: {
        type: "object",
        description: CALLER_IDENTITY_DESCRIPTION,
      },
      courseId: { type: "string", description: "Blackboard course ID" },
      title: { type: "string", description: "Assignment title" },
      instructions: {
        type: "string",
        description: "Assignment instructions / body text (optional)",
      },
      pointsPossible: {
        type: "number",
        description: "Points possible for the assignment",
        default: 100,
        min: 0,
      },
      dueDate: {
        type: "string",
        description: "ISO 8601 due date/time (optional)",
      },
      parentContentId: {
        type: "string",
        description:
          "Content folder to nest the assignment under (optional; defaults to the course's top-level content area)",
      },
      available: {
        type: "boolean",
        description:
          "Whether the assignment is immediately visible to students",
        default: true,
      },
    },
    required: ["caller_identity", "courseId", "title"],
  },
};

// ── create_grade_column ─────────────────────────────────────────────────────
export const CreateGradeColumnInput = z.object({
  caller_identity: z.unknown(),
  courseId: z.string(),
  name: z.string(),
  description: z.string().optional(),
  pointsPossible: z.number().int().min(0).default(100),
  contentId: z
    .string()
    .optional()
    .describe(
      "Links this column to an existing content item instead of creating a standalone one. Pass the contentId reported by create_assignment when its own grade-column step failed, to recover without orphaning the content item.",
    ),
});

export const createGradeColumnHandler = withMetrics(
  "create_grade_column",
  async (args: z.infer<typeof CreateGradeColumnInput>) => {
    const identity = parseIdentity(args.caller_identity);
    const authCtx = {
      identity,
      toolName: "create_grade_column",
      courseId: args.courseId,
    };
    checkAuthorization(authCtx);
    await checkCourseEntitlement(authCtx, bbClient);

    const res = await bbClient.post<BbGradeColumn>(
      `/courses/${encodeURIComponent(args.courseId)}/gradebook/columns`,
      {
        name: args.name,
        description: args.description,
        pointsPossible: args.pointsPossible,
        gradingType: "POINT",
        ...(args.contentId ? { contentId: args.contentId } : {}),
      },
    );

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              gradeColumn: {
                id: res.data.id,
                columnId: res.data.columnId,
                name: res.data.name,
                description: res.data.description,
                pointsPossible: res.data.pointsPossible,
                weight: res.data.weight,
                gradingType: res.data.gradingType,
                contentId: res.data.contentId ?? args.contentId ?? null,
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

export const createGradeColumnSchema = {
  name: "create_grade_column",
  description:
    "Creates a new grade column (assignment) in a course. Requires instructor or admin role and FERPA authorization.",
  inputSchema: {
    type: "object",
    properties: {
      caller_identity: {
        type: "object",
        description: CALLER_IDENTITY_DESCRIPTION,
      },
      courseId: { type: "string", description: "Blackboard course ID" },
      name: { type: "string", description: "Name of the grade column" },
      description: {
        type: "string",
        description: "Description of the grade column (optional)",
      },
      pointsPossible: {
        type: "number",
        description: "Points possible for the grade column",
        default: 100,
        min: 0,
      },
      contentId: {
        type: "string",
        description:
          "Links this column to an existing content item instead of creating a standalone one. Pass the contentId reported by create_assignment when its own grade-column step failed, to recover without orphaning the content item.",
      },
    },
    required: ["caller_identity", "courseId", "name"],
  },
};

// Re-export moved grade update/delete/exempt tools
export * from "./grade-writeback-grades.js";

// ── get_grade_column ───────────────────────────────────────────────────────
export const GetGradeColumnInput = z.object({
  caller_identity: z.unknown(),
  courseId: z.string(),
  columnId: z.string(),
});

export const getGradeColumnHandler = withMetrics(
  "get_grade_column",
  async (args: z.infer<typeof GetGradeColumnInput>) => {
    const identity = parseIdentity(args.caller_identity);
    const authCtx = {
      identity,
      toolName: "get_grade_column",
      courseId: args.courseId,
    };
    checkAuthorization(authCtx);
    await checkCourseEntitlement(authCtx, bbClient);

    // Get all grade columns and find the specific one
    const columns = await bbClient.getAssignments(args.courseId);
    const column = columns.find(
      (c) => c.id === args.columnId || c.columnId === args.columnId,
    );

    if (!column) {
      throw new Error(`Grade column not found: ${args.columnId}`);
    }

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              gradeColumn: {
                id: column.id,
                columnId: column.columnId,
                name: column.name,
                description: column.description,
                pointsPossible: column.maxScore,
                weight: column.weight,
                gradingType: column.gradingType,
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

export const getGradeColumnSchema = {
  name: "get_grade_column",
  description:
    "Returns details of a specific grade column. Requires instructor or admin role and FERPA authorization.",
  inputSchema: {
    type: "object",
    properties: {
      caller_identity: {
        type: "object",
        description: CALLER_IDENTITY_DESCRIPTION,
      },
      courseId: { type: "string", description: "Blackboard course ID" },
      columnId: { type: "string", description: "Grade column ID" },
    },
    required: ["caller_identity", "courseId", "columnId"],
  },
};
