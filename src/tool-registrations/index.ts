/** Every MCP tool the server registers, in registration order. */

import type { ToolRegistration } from "./types.js";
import { WEBHOOK_TOOL_REGISTRATIONS } from "./webhook.js";
import { STUDENT_TOOL_REGISTRATIONS } from "./student.js";
import { INSTRUCTOR_TOOL_REGISTRATIONS } from "./instructor.js";
import { SHARED_TOOL_REGISTRATIONS } from "./shared.js";
import { ADMIN_TOOL_REGISTRATIONS } from "./admin.js";
import { GRADE_WRITEBACK_TOOL_REGISTRATIONS } from "./grade-writeback.js";
import { PARENT_TOOL_REGISTRATIONS } from "./parent.js";

export const TOOL_REGISTRATIONS: ToolRegistration[] = [
  // Student tools
  ...STUDENT_TOOL_REGISTRATIONS,

  // Instructor tools
  ...INSTRUCTOR_TOOL_REGISTRATIONS,

  // Shared tools
  ...SHARED_TOOL_REGISTRATIONS,

  // Admin tools
  ...ADMIN_TOOL_REGISTRATIONS,

  // Parent tools
  ...PARENT_TOOL_REGISTRATIONS,

  // Grade write-back tools
  ...GRADE_WRITEBACK_TOOL_REGISTRATIONS,

  // Webhook tools
  ...WEBHOOK_TOOL_REGISTRATIONS,
];
