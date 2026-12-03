/**
 * Tool registration type definition.
 * Shared across all tool registration modules.
 */

export type ToolRegistration = {
  name: string;
  description: string;
  inputSchema: unknown;
  handler: (args: unknown) => unknown;
};
