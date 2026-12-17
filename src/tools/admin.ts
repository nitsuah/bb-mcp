/**
 * Admin-facing MCP tools.
 * All require role=admin and ferpa_authorized=true.
 */

import { z } from "zod";
import { bbClient } from "../bb-client.js";
import {
  checkAuthorization,
  getLocalAuditLogEntries,
  parseIdentity,
} from "../auth.js";
import { CALLER_IDENTITY_DESCRIPTION } from "../caller-identity-schema.js";
import { withMetrics } from "../metrics.js";

interface BbUserListResult {
  results: Array<{
    id: string;
    userId: string;
    userName: string;
    name?: { given?: string; family?: string };
    emailAddress?: string;
    created?: string;
    modified?: string;
    institutionRoleIds?: string[];
  }>;
}

interface BbUserSingle {
  id: string;
  userName: string;
  name?: { given?: string; family?: string };
  emailAddress?: string;
  created?: string;
  modified?: string;
  institutionRoleIds?: string[];
  availability?: { available: boolean };
}

// ── list_users ──────────────────────────────────────────────────────────────
export const ListUsersInput = z.object({
  caller_identity: z.unknown(),
  limit: z.number().int().min(1).max(1000).default(100),
  offset: z.number().int().min(0).default(0),
  search: z.string().optional(),
});

export const listUsersHandler = withMetrics(
  "list_users",
  async (args: z.infer<typeof ListUsersInput>) => {
    const identity = parseIdentity(args.caller_identity);
    checkAuthorization({
      identity,
      toolName: "list_users",
    });

    const res = await bbClient.get<BbUserListResult>(`/users`, {
      params: {
        limit: args.limit,
        offset: args.offset,
        ...(args.search ? { search: args.search } : {}),
      },
    });

    const users = (res.data.results ?? []).map((u) => ({
      id: u.id,
      userId: u.userId,
      userName: u.userName,
      name: u.name,
      emailAddress: u.emailAddress,
      created: u.created,
      modified: u.modified,
      institutionRoleIds: u.institutionRoleIds,
    }));

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              users,
              limit: args.limit,
              offset: args.offset,
              count: users.length,
            },
            null,
            2,
          ),
        },
      ],
    };
  },
);

export const listUsersSchema = {
  name: "list_users",
  description:
    "Returns all users in system. Requires admin role and FERPA authorization.",
  inputSchema: {
    type: "object",
    properties: {
      caller_identity: {
        type: "object",
        description: CALLER_IDENTITY_DESCRIPTION,
      },
      limit: {
        type: "number",
        description: "Max results (1-1000)",
        default: 100,
      },
      offset: { type: "number", description: "Pagination offset", default: 0 },
      search: {
        type: "string",
        description: "Search by name, userId, or email",
      },
    },
    required: ["caller_identity"],
  },
};

// ── get_user ────────────────────────────────────────────────────────────────
export const GetUserInput = z.object({
  caller_identity: z.unknown(),
  userId: z.string(),
});

export const getUserHandler = withMetrics(
  "get_user",
  async (args: z.infer<typeof GetUserInput>) => {
    const identity = parseIdentity(args.caller_identity);
    checkAuthorization({
      identity,
      toolName: "get_user",
    });

    const user = await bbClient.get<BbUserSingle>(
      `/users/${encodeURIComponent(args.userId)}`,
    );

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              userId: user.data.id,
              userName: user.data.userName,
              name: user.data.name
                ? `${user.data.name.given ?? ""} ${user.data.name.family ?? ""}`.trim() ||
                  null
                : null,
              emailAddress: user.data.emailAddress,
              created: user.data.created,
              modified: user.data.modified,
              institutionRoleIds: user.data.institutionRoleIds,
              availability: user.data.availability,
            },
            null,
            2,
          ),
        },
      ],
    };
  },
);

export const getUserSchema = {
  name: "get_user",
  description:
    "Returns a single user by ID. Requires admin role and FERPA authorization.",
  inputSchema: {
    type: "object",
    properties: {
      caller_identity: {
        type: "object",
        description: CALLER_IDENTITY_DESCRIPTION,
      },
      userId: { type: "string", description: "Blackboard user ID" },
    },
    required: ["caller_identity", "userId"],
  },
};

// ── list_audit_logs ─────────────────────────────────────────────────────────
export const ListAuditLogsInput = z.object({
  caller_identity: z.unknown(),
  limit: z.number().int().min(1).max(500).default(50),
  offset: z.number().int().min(0).default(0),
  startDate: z.iso.datetime({ offset: true }).optional(),
  endDate: z.iso.datetime({ offset: true }).optional(),
  eventType: z.string().optional(),
  userId: z.string().optional(),
  courseId: z.string().optional(),
});

export const listAuditLogsHandler = withMetrics(
  "list_audit_logs",
  async (args: z.infer<typeof ListAuditLogsInput>) => {
    const identity = parseIdentity(args.caller_identity);
    checkAuthorization({
      identity,
      toolName: "list_audit_logs",
    });

    // The server's own structured access-audit trail (access.granted /
    // access.denied for every tool call, hashed-subject only — see
    // src/auth.ts) is always included. It doesn't depend on the upstream
    // Blackboard instance having audit logging enabled, and it's the record
    // of what bb-mcp itself allowed or denied, which the remote Blackboard
    // audit log does not capture at all.
    const local = getLocalAuditLogEntries({
      limit: args.limit,
      offset: args.offset,
      eventType: args.eventType,
      userId: args.userId,
      courseId: args.courseId,
      startDate: args.startDate,
      endDate: args.endDate,
    });

    try {
      const params: Record<string, unknown> = {
        limit: args.limit,
        offset: args.offset,
        ...(args.startDate ? { startDate: args.startDate } : {}),
        ...(args.endDate ? { endDate: args.endDate } : {}),
        ...(args.eventType ? { eventType: args.eventType } : {}),
        ...(args.userId ? { userId: args.userId } : {}),
        ...(args.courseId ? { courseId: args.courseId } : {}),
      };

      interface AuditLogResult {
        results?: Array<Record<string, unknown>>;
      }

      const res = await bbClient.get<AuditLogResult>(`/audit/logs`, { params });

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                count: res.data.results?.length ?? 0,
                limit: args.limit,
                offset: args.offset,
                logs: res.data.results ?? [],
                localAuditTrail: {
                  source: "bb-mcp access log (in-memory, hashed subject)",
                  count: local.entries.length,
                  total: local.total,
                  entries: local.entries,
                },
              },
              null,
              2,
            ),
          },
        ],
      };
    } catch (error) {
      const status =
        (error as { status?: number; response?: { status?: number } }).status ??
        (error as { response?: { status?: number } }).response?.status;
      if (status !== 404 && status !== 501) {
        throw error;
      }
      // Audit log endpoint might not be available on all Blackboard
      // instances — fall back to bb-mcp's own local audit trail so
      // list_audit_logs still returns real, actionable data instead of an
      // empty result with just an explanatory note.
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                count: local.entries.length,
                limit: args.limit,
                offset: args.offset,
                logs: [],
                localAuditTrail: {
                  source: "bb-mcp access log (in-memory, hashed subject)",
                  count: local.entries.length,
                  total: local.total,
                  entries: local.entries,
                },
                note: "Blackboard's /audit/logs endpoint is not available on this instance; returning bb-mcp's own local access-audit trail (access.granted / access.denied) instead. Enable audit logging in the Blackboard admin panel for upstream coverage too.",
              },
              null,
              2,
            ),
          },
        ],
      };
    }
  },
);

export const listAuditLogsSchema = {
  name: "list_audit_logs",
  description:
    "Returns institutional audit logs. Requires admin role and FERPA authorization.",
  inputSchema: {
    type: "object",
    properties: {
      caller_identity: {
        type: "object",
        description: CALLER_IDENTITY_DESCRIPTION,
      },
      limit: {
        type: "number",
        description: "Max results (1-500)",
        default: 50,
      },
      offset: { type: "number", description: "Pagination offset", default: 0 },
      startDate: {
        type: "string",
        format: "date-time",
        description:
          "ISO 8601 date-time with timezone, e.g. 2026-01-01T00:00:00Z (optional)",
      },
      endDate: {
        type: "string",
        format: "date-time",
        description:
          "ISO 8601 date-time with timezone, e.g. 2026-01-31T23:59:59Z (optional)",
      },
      eventType: {
        type: "string",
        description: "Filter by event type (optional)",
      },
      userId: { type: "string", description: "Filter by user ID (optional)" },
      courseId: {
        type: "string",
        description: "Filter by course ID (optional)",
      },
    },
    required: ["caller_identity"],
  },
};

// Re-export enrollment tools from separate module
export * from "./admin-enrollments.js";
