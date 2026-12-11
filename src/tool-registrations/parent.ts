/** Registrations for the parent tools, in the order tool-registrations/index.ts lists them. */

import type { ToolRegistration } from "./types.js";
import {
  GetMyChildrenInput,
  getMyChildrenHandler,
  getMyChildrenSchema,
  GetChildrenCoursesInput,
  getChildrenCoursesHandler,
  getChildrenCoursesSchema,
  GetChildrenGradesInput,
  getChildrenGradesHandler,
  getChildrenGradesSchema,
  GetChildrenUpcomingAssignmentsInput,
  getChildrenUpcomingAssignmentsHandler,
  getChildrenUpcomingAssignmentsSchema,
  GetChildrenAnnouncementsInput,
  getChildrenAnnouncementsHandler,
  getChildrenAnnouncementsSchema,
} from "../tools/parent.js";

export const PARENT_TOOL_REGISTRATIONS: ToolRegistration[] = [
  {
    name: getMyChildrenSchema.name,
    description: getMyChildrenSchema.description,
    inputSchema: GetMyChildrenInput.shape,
    handler: (args: unknown) =>
      getMyChildrenHandler(args as Parameters<typeof getMyChildrenHandler>[0]),
  },
  {
    name: getChildrenCoursesSchema.name,
    description: getChildrenCoursesSchema.description,
    inputSchema: GetChildrenCoursesInput.shape,
    handler: (args: unknown) =>
      getChildrenCoursesHandler(
        args as Parameters<typeof getChildrenCoursesHandler>[0],
      ),
  },
  {
    name: getChildrenGradesSchema.name,
    description: getChildrenGradesSchema.description,
    inputSchema: GetChildrenGradesInput.shape,
    handler: (args: unknown) =>
      getChildrenGradesHandler(
        args as Parameters<typeof getChildrenGradesHandler>[0],
      ),
  },
  {
    name: getChildrenUpcomingAssignmentsSchema.name,
    description: getChildrenUpcomingAssignmentsSchema.description,
    inputSchema: GetChildrenUpcomingAssignmentsInput.shape,
    handler: (args: unknown) =>
      getChildrenUpcomingAssignmentsHandler(
        args as Parameters<typeof getChildrenUpcomingAssignmentsHandler>[0],
      ),
  },
  {
    name: getChildrenAnnouncementsSchema.name,
    description: getChildrenAnnouncementsSchema.description,
    inputSchema: GetChildrenAnnouncementsInput.shape,
    handler: (args: unknown) =>
      getChildrenAnnouncementsHandler(
        args as Parameters<typeof getChildrenAnnouncementsHandler>[0],
      ),
  },
];
