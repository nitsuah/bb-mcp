/** Registrations for the admin tools, in the order tool-registrations/index.ts lists them. */

import type { ToolRegistration } from "./types.js";
import {
  ListUsersInput,
  listUsersHandler,
  listUsersSchema,
  GetUserInput,
  getUserHandler,
  getUserSchema,
  ListEnrollmentsInput,
  listEnrollmentsHandler,
  listEnrollmentsSchema,
  CreateEnrollmentInput,
  createEnrollmentHandler,
  createEnrollmentSchema,
  UpdateEnrollmentInput,
  updateEnrollmentHandler,
  updateEnrollmentSchema,
  DeleteEnrollmentInput,
  deleteEnrollmentHandler,
  deleteEnrollmentSchema,
  ListAuditLogsInput,
  listAuditLogsHandler,
  listAuditLogsSchema,
} from "../tools/admin.js";

export const ADMIN_TOOL_REGISTRATIONS: ToolRegistration[] = [
  {
    name: listUsersSchema.name,
    description: listUsersSchema.description,
    inputSchema: ListUsersInput.shape,
    handler: (args: unknown) =>
      listUsersHandler(args as Parameters<typeof listUsersHandler>[0]),
  },
  {
    name: getUserSchema.name,
    description: getUserSchema.description,
    inputSchema: GetUserInput.shape,
    handler: (args: unknown) =>
      getUserHandler(args as Parameters<typeof getUserHandler>[0]),
  },
  {
    name: listEnrollmentsSchema.name,
    description: listEnrollmentsSchema.description,
    inputSchema: ListEnrollmentsInput.shape,
    handler: (args: unknown) =>
      listEnrollmentsHandler(
        args as Parameters<typeof listEnrollmentsHandler>[0],
      ),
  },
  {
    name: createEnrollmentSchema.name,
    description: createEnrollmentSchema.description,
    inputSchema: CreateEnrollmentInput.shape,
    handler: (args: unknown) =>
      createEnrollmentHandler(
        args as Parameters<typeof createEnrollmentHandler>[0],
      ),
  },
  {
    name: updateEnrollmentSchema.name,
    description: updateEnrollmentSchema.description,
    inputSchema: UpdateEnrollmentInput.shape,
    handler: (args: unknown) =>
      updateEnrollmentHandler(
        args as Parameters<typeof updateEnrollmentHandler>[0],
      ),
  },
  {
    name: deleteEnrollmentSchema.name,
    description: deleteEnrollmentSchema.description,
    inputSchema: DeleteEnrollmentInput.shape,
    handler: (args: unknown) =>
      deleteEnrollmentHandler(
        args as Parameters<typeof deleteEnrollmentHandler>[0],
      ),
  },
  {
    name: listAuditLogsSchema.name,
    description: listAuditLogsSchema.description,
    inputSchema: ListAuditLogsInput.shape,
    handler: (args: unknown) =>
      listAuditLogsHandler(args as Parameters<typeof listAuditLogsHandler>[0]),
  },
];
