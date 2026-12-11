/** Registrations for the instructor tools, in the order tool-registrations/index.ts lists them. */

import type { ToolRegistration } from "./types.js";
import {
  ListRosterInput,
  listRosterHandler,
  listRosterSchema,
  GetGradesInput,
  getGradesHandler,
  getGradesSchema,
  GetSubmissionStatusInput,
  getSubmissionStatusHandler,
  getSubmissionStatusSchema,
  GetGradeDistributionInput,
  getGradeDistributionHandler,
  getGradeDistributionSchema,
  GetDiscussionSummaryInput,
  getDiscussionSummaryHandler,
  getDiscussionSummarySchema,
  GetAtRiskStudentsInput,
  getAtRiskStudentsHandler,
  getAtRiskStudentsSchema,
  DraftAnnouncementInput,
  draftAnnouncementHandler,
  draftAnnouncementSchema,
} from "../tools/instructor.js";

export const INSTRUCTOR_TOOL_REGISTRATIONS: ToolRegistration[] = [
  {
    name: listRosterSchema.name,
    description: listRosterSchema.description,
    inputSchema: ListRosterInput.shape,
    handler: (args: unknown) =>
      listRosterHandler(args as Parameters<typeof listRosterHandler>[0]),
  },
  {
    name: getGradesSchema.name,
    description: getGradesSchema.description,
    inputSchema: GetGradesInput.shape,
    handler: (args: unknown) =>
      getGradesHandler(args as Parameters<typeof getGradesHandler>[0]),
  },
  {
    name: getSubmissionStatusSchema.name,
    description: getSubmissionStatusSchema.description,
    inputSchema: GetSubmissionStatusInput.shape,
    handler: (args: unknown) =>
      getSubmissionStatusHandler(
        args as Parameters<typeof getSubmissionStatusHandler>[0],
      ),
  },
  {
    name: getGradeDistributionSchema.name,
    description: getGradeDistributionSchema.description,
    inputSchema: GetGradeDistributionInput.shape,
    handler: (args: unknown) =>
      getGradeDistributionHandler(
        args as Parameters<typeof getGradeDistributionHandler>[0],
      ),
  },
  {
    name: getDiscussionSummarySchema.name,
    description: getDiscussionSummarySchema.description,
    inputSchema: GetDiscussionSummaryInput.shape,
    handler: (args: unknown) =>
      getDiscussionSummaryHandler(
        args as Parameters<typeof getDiscussionSummaryHandler>[0],
      ),
  },
  {
    name: getAtRiskStudentsSchema.name,
    description: getAtRiskStudentsSchema.description,
    inputSchema: GetAtRiskStudentsInput.shape,
    handler: (args: unknown) =>
      getAtRiskStudentsHandler(
        args as Parameters<typeof getAtRiskStudentsHandler>[0],
      ),
  },
  {
    name: draftAnnouncementSchema.name,
    description: draftAnnouncementSchema.description,
    inputSchema: DraftAnnouncementInput.shape,
    handler: (args: unknown) =>
      draftAnnouncementHandler(
        args as Parameters<typeof draftAnnouncementHandler>[0],
      ),
  },
];
