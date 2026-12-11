/** Registrations for the student tools, in the order tool-registrations/index.ts lists them. */

import type { ToolRegistration } from "./types.js";

import {
  GetMyCoursesInput,
  getMyCoursesHandler,
  getMyCoursesSchema,
  ListCoursesInput,
  listCoursesHandler,
  listCoursesSchema,
  GetUpcomingAssignmentsInput,
  getUpcomingAssignmentsHandler,
  getUpcomingAssignmentsSchema,
  GetMyGradesInput,
  getMyGradesHandler,
  getMyGradesSchema,
  GetCourseContentInput,
  getCourseContentHandler,
  getCourseContentSchema,
  GetCourseContentsInput,
  getCourseContentsHandler,
  getCourseContentsSchema,
  GetAssignmentFeedbackInput,
  getAssignmentFeedbackHandler,
  getAssignmentFeedbackSchema,
  GetAnnouncementsInput,
  getAnnouncementsHandler,
  getAnnouncementsSchema,
  CreateAssignmentSubmissionInput,
  createAssignmentSubmissionHandler,
  createAssignmentSubmissionSchema,
} from "../tools/student.js";

export const STUDENT_TOOL_REGISTRATIONS: ToolRegistration[] = [
  // Student tools
  {
    name: getMyCoursesSchema.name,
    description: getMyCoursesSchema.description,
    inputSchema: GetMyCoursesInput.shape,
    handler: (args: unknown) =>
      getMyCoursesHandler(args as Parameters<typeof getMyCoursesHandler>[0]),
  },
  {
    name: listCoursesSchema.name,
    description: listCoursesSchema.description,
    inputSchema: ListCoursesInput.shape,
    handler: (args: unknown) =>
      listCoursesHandler(args as Parameters<typeof listCoursesHandler>[0]),
  },
  {
    name: getUpcomingAssignmentsSchema.name,
    description: getUpcomingAssignmentsSchema.description,
    inputSchema: GetUpcomingAssignmentsInput.shape,
    handler: (args: unknown) =>
      getUpcomingAssignmentsHandler(
        args as Parameters<typeof getUpcomingAssignmentsHandler>[0],
      ),
  },
  {
    name: getMyGradesSchema.name,
    description: getMyGradesSchema.description,
    inputSchema: GetMyGradesInput.shape,
    handler: (args: unknown) =>
      getMyGradesHandler(args as Parameters<typeof getMyGradesHandler>[0]),
  },
  {
    name: getCourseContentSchema.name,
    description: getCourseContentSchema.description,
    inputSchema: GetCourseContentInput.shape,
    handler: (args: unknown) =>
      getCourseContentHandler(
        args as Parameters<typeof getCourseContentHandler>[0],
      ),
  },
  {
    name: getCourseContentsSchema.name,
    description: getCourseContentsSchema.description,
    inputSchema: GetCourseContentsInput.shape,
    handler: (args: unknown) =>
      getCourseContentsHandler(
        args as Parameters<typeof getCourseContentsHandler>[0],
      ),
  },
  {
    name: getAssignmentFeedbackSchema.name,
    description: getAssignmentFeedbackSchema.description,
    inputSchema: GetAssignmentFeedbackInput.shape,
    handler: (args: unknown) =>
      getAssignmentFeedbackHandler(
        args as Parameters<typeof getAssignmentFeedbackHandler>[0],
      ),
  },
  {
    name: getAnnouncementsSchema.name,
    description: getAnnouncementsSchema.description,
    inputSchema: GetAnnouncementsInput.shape,
    handler: (args: unknown) =>
      getAnnouncementsHandler(
        args as Parameters<typeof getAnnouncementsHandler>[0],
      ),
  },
  {
    name: createAssignmentSubmissionSchema.name,
    description: createAssignmentSubmissionSchema.description,
    inputSchema: CreateAssignmentSubmissionInput.shape,
    handler: (args: unknown) =>
      createAssignmentSubmissionHandler(
        args as Parameters<typeof createAssignmentSubmissionHandler>[0],
      ),
  },
];
