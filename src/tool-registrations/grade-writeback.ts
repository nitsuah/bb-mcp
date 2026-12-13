/** Registrations for the grade write-back tools, in the order tool-registrations/index.ts lists them. */

import type { ToolRegistration } from "./types.js";

import {
  CreateAssignmentInput,
  createAssignmentHandler,
  createAssignmentSchema,
  CreateGradeColumnInput,
  createGradeColumnHandler,
  createGradeColumnSchema,
  UpdateGradeInput,
  updateGradeHandler,
  updateGradeSchema,
  DeleteGradeInput,
  deleteGradeHandler,
  deleteGradeSchema,
  ExemptGradeInput,
  exemptGradeHandler,
  exemptGradeSchema,
  GetGradeColumnInput,
  getGradeColumnHandler,
  getGradeColumnSchema,
} from "../tools/grade-writeback.js";

export const GRADE_WRITEBACK_TOOL_REGISTRATIONS: ToolRegistration[] = [
  {
    name: createAssignmentSchema.name,
    description: createAssignmentSchema.description,
    inputSchema: CreateAssignmentInput.shape,
    handler: (args: unknown) =>
      createAssignmentHandler(
        args as Parameters<typeof createAssignmentHandler>[0],
      ),
  },
  {
    name: createGradeColumnSchema.name,
    description: createGradeColumnSchema.description,
    inputSchema: CreateGradeColumnInput.shape,
    handler: (args: unknown) =>
      createGradeColumnHandler(
        args as Parameters<typeof createGradeColumnHandler>[0],
      ),
  },
  {
    name: updateGradeSchema.name,
    description: updateGradeSchema.description,
    inputSchema: UpdateGradeInput.shape,
    handler: (args: unknown) =>
      updateGradeHandler(args as Parameters<typeof updateGradeHandler>[0]),
  },
  {
    name: deleteGradeSchema.name,
    description: deleteGradeSchema.description,
    inputSchema: DeleteGradeInput.shape,
    handler: (args: unknown) =>
      deleteGradeHandler(args as Parameters<typeof deleteGradeHandler>[0]),
  },
  {
    name: exemptGradeSchema.name,
    description: exemptGradeSchema.description,
    inputSchema: ExemptGradeInput.shape,
    handler: (args: unknown) =>
      exemptGradeHandler(args as Parameters<typeof exemptGradeHandler>[0]),
  },
  {
    name: getGradeColumnSchema.name,
    description: getGradeColumnSchema.description,
    inputSchema: GetGradeColumnInput.shape,
    handler: (args: unknown) =>
      getGradeColumnHandler(
        args as Parameters<typeof getGradeColumnHandler>[0],
      ),
  },
];
