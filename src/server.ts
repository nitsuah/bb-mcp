/** MCP server setup: registers every tool and the course resource. */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SERVER_NAME, SERVER_VERSION } from "./constants.js";
import { readCourseResource } from "./course-resource.js";
import { TOOL_REGISTRATIONS } from "./tool-registrations/index.js";

export function buildServer(): McpServer {
  // SDK typing changed and is stricter than the JSON-schema shape used below.
  // Keep runtime behavior intact by using a compatibility cast at the server boundary.
  const server = new McpServer({
    name: SERVER_NAME,
    version: SERVER_VERSION,
  }) as McpServer & {
    tool: (
      name: string,
      description: string,
      inputSchema: unknown,
      handler: (args: unknown) => unknown,
    ) => void;
    resource: (
      name: string,
      uriTemplate: string,
      handler: (uri: { pathname: string; href: string }) => Promise<unknown>,
    ) => void;
  };

  for (const tool of TOOL_REGISTRATIONS) {
    server.tool(tool.name, tool.description, tool.inputSchema, tool.handler);
  }

  // MCP Resource: course://[courseId]
  server.resource("course", "course://{courseId}", async (uri) => {
    const { bbClient } = await import("./bb-client.js");
    return readCourseResource(uri, bbClient);
  });

  return server;
}
