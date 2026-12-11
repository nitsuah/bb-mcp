/** Registrations for the shared tools, in the order tool-registrations/index.ts lists them. */

import type { ToolRegistration } from "./types.js";
import {
  SearchCourseMaterialsInput,
  searchCourseMaterialsHandler,
  searchCourseMaterialsSchema,
} from "../tools/shared.js";

export const SHARED_TOOL_REGISTRATIONS: ToolRegistration[] = [
  {
    name: searchCourseMaterialsSchema.name,
    description: searchCourseMaterialsSchema.description,
    inputSchema: SearchCourseMaterialsInput.shape,
    handler: (args: unknown) =>
      searchCourseMaterialsHandler(
        args as Parameters<typeof searchCourseMaterialsHandler>[0],
      ),
  },
];
