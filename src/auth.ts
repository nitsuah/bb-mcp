/**
 * Identity & authorization layer.
 *
 * HTTP deployments with OIDC enabled derive identity from a verified RS256
 * access token at the transport boundary. AsyncLocalStorage binds that
 * verified principal to tool execution; caller_identity body claims cannot
 * elevate the role or FERPA flag. Network-reachable binds require OIDC.
 * Loopback-only stdio/local deployments use an operator-configured local
 * identity (BB_LOCAL_*); caller_identity is never trusted for authorization.
 *
 * This module additionally enforces:
 *   1. Role-based access control for each tool.
 *   2. FERPA guardrails for configured restricted tools.
 *   3. Structured audit logging with hashed user identifiers.
 *   4. Course-level entitlement for grade write-back (IDOR/CWE-639).
 */

import { config } from "./config.js";
import { scrubLogText, toAuditSubject } from "./privacy.js";
import { canRoleAccessTool, getAllowedRolesForTool } from "./rbac.js";
import { getVerifiedIdentity } from "./request-identity.js";

export type Role = "student" | "instructor" | "admin" | "parent";

export interface CallerIdentity {
  userId: string; // opaque identifier — Blackboard user ID or service account
  role: Role;
  ferpa_authorized?: boolean; // must be true to call restricted tools
  clientApp?: string; // "agent-board", "claude-desktop", "cursor", etc.
}

export interface AuthContext {
  identity: CallerIdentity;
  toolName: string;
  courseId?: string;
}

export class AuthorizationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthorizationError";
  }
}

interface RateWindow {
  startedAt: number;
  count: number;
}

const RATE_WINDOW_MS = 60_000;
const rateWindows = new Map<string, RateWindow>();

export interface AuditLogEntry {
  timestamp: string;
  event: "access.granted" | "access.denied";
  tool: string;
  subject: string;
  role: Role;
  courseId: string | null;
  clientApp: string | null;
  reason: string | null;
  piiRedaction: "hashed-subject";
}

// Bounded in-memory ring buffer of the server's own structured audit trail.
// Every access.granted / access.denied event is already written to stdout
// for external log aggregators (Datadog, CloudWatch, Loki); this buffer lets
// the admin tool surface (list_audit_logs) expose that same trail directly
// through MCP instead of depending entirely on the upstream Blackboard
// /audit/logs endpoint, which is not available on every Blackboard instance.
const AUDIT_LOG_CAPACITY = 1000;
const auditLogBuffer: AuditLogEntry[] = [];

function recordAuditLogEntry(entry: AuditLogEntry): void {
  auditLogBuffer.push(entry);
  if (auditLogBuffer.length > AUDIT_LOG_CAPACITY) {
    auditLogBuffer.splice(0, auditLogBuffer.length - AUDIT_LOG_CAPACITY);
  }
}

export interface AuditLogQuery {
  limit?: number;
  offset?: number;
  eventType?: string;
  userId?: string; // matched against the hashed subject, not the raw ID
  courseId?: string;
  startDate?: string;
  endDate?: string;
}

/**
 * Parses a query date boundary, distinguishing "not provided" (null, no
 * filter) from an unparseable string (throws). Date.parse returning 0 for an
 * epoch-instant date is a legitimate boundary, not an absent one — callers
 * must compare with `!== null`, not a truthiness check, or a startDate of
 * exactly the epoch would silently disable the filter.
 */
function parseAuditDateBoundary(
  value: string | undefined,
  fieldName: "startDate" | "endDate",
): number | null {
  if (value === undefined) return null;
  const ms = Date.parse(value);
  if (Number.isNaN(ms)) {
    throw new Error(
      `Invalid ${fieldName}: "${value}" is not a valid ISO 8601 date/time.`,
    );
  }
  return ms;
}

/** Read back the server's own local audit trail (most recent first). */
export function getLocalAuditLogEntries(query: AuditLogQuery = {}): {
  entries: AuditLogEntry[];
  total: number;
} {
  const { limit = 50, offset = 0 } = query;
  const startMs = parseAuditDateBoundary(query.startDate, "startDate");
  const endMs = parseAuditDateBoundary(query.endDate, "endDate");
  const subjectFilter = query.userId ? toAuditSubject(query.userId) : null;

  const filtered = auditLogBuffer
    .filter((e) => !query.eventType || e.event === query.eventType)
    .filter((e) => !query.courseId || e.courseId === query.courseId)
    .filter((e) => !subjectFilter || e.subject === subjectFilter)
    .filter((e) => startMs === null || Date.parse(e.timestamp) >= startMs)
    .filter((e) => endMs === null || Date.parse(e.timestamp) <= endMs)
    .slice()
    .reverse();

  return {
    entries: filtered.slice(offset, offset + limit),
    total: filtered.length,
  };
}

export function __resetAuditLogForTests(): void {
  auditLogBuffer.length = 0;
}

function getRateLimit(role: Role): number {
  return config.security.rateLimitPerMinute[role] ?? 60;
}

function assertWithinRateLimit(identity: CallerIdentity): void {
  const now = Date.now();
  const key = `${identity.role}:${identity.userId}`;
  const limit = getRateLimit(identity.role);
  const existing = rateWindows.get(key);

  if (!existing || now - existing.startedAt >= RATE_WINDOW_MS) {
    rateWindows.set(key, { startedAt: now, count: 1 });
    return;
  }

  if (existing.count >= limit) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((existing.startedAt + RATE_WINDOW_MS - now) / 1000),
    );
    throw new AuthorizationError(
      `Rate limit exceeded for role "${identity.role}". Retry after ${retryAfterSeconds}s.`,
    );
  }

  existing.count += 1;
  rateWindows.set(key, existing);
}

export function __resetRateLimiterForTests(): void {
  rateWindows.clear();
}

/** Structured audit log — write to stdout for log aggregator pickup */
function auditLog(
  event: "access.granted" | "access.denied",
  ctx: AuthContext,
  reason?: string,
): void {
  const entry: AuditLogEntry = {
    timestamp: new Date().toISOString(),
    event,
    tool: ctx.toolName,
    subject: toAuditSubject(ctx.identity.userId),
    role: ctx.identity.role,
    courseId: ctx.courseId ?? null,
    clientApp: ctx.identity.clientApp ?? null,
    reason: reason ? scrubLogText(reason) : null,
    piiRedaction: "hashed-subject",
  };
  process.stdout.write(JSON.stringify(entry) + "\n");
  recordAuditLogEntry(entry);
}

export function checkAuthorization(ctx: AuthContext): void {
  const { identity, toolName } = ctx;
  const isRestricted = config.security.restrictedTools.includes(toolName);

  try {
    assertWithinRateLimit(identity);
  } catch (error) {
    auditLog(
      "access.denied",
      ctx,
      error instanceof Error ? error.message : "rate limit exceeded",
    );
    throw error;
  }

  // FERPA gate
  if (isRestricted && !identity.ferpa_authorized) {
    auditLog("access.denied", ctx, "FERPA authorization required");
    throw new AuthorizationError(
      `Tool "${toolName}" accesses protected student data. ` +
        "The server must assert ferpa_authorized=true (signed OIDC claim, or BB_LOCAL_FERPA_AUTHORIZED=true for local use).",
    );
  }

  // Role gate for all tools (deny by default when a tool is missing from policy).
  if (!canRoleAccessTool(identity.role, toolName)) {
    const allowed = getAllowedRolesForTool(toolName);
    const message =
      allowed.length > 0
        ? `role "${identity.role}" cannot access tool "${toolName}"`
        : `tool "${toolName}" is not registered in RBAC policy`;

    auditLog("access.denied", ctx, message);

    const allowedText =
      allowed.length > 0 ? ` Allowed roles: ${allowed.join(", ")}.` : "";
    throw new AuthorizationError(
      `Tool "${toolName}" is not available to role "${identity.role}".${allowedText}`,
    );
  }

  auditLog("access.granted", ctx);
}

// Blackboard course-membership roles that can legitimately manage grades.
// Excludes "Student" and "Guest" — the RBAC role check already keeps those
// out of grade-writeback tools entirely, but this is the course-scoped half
// of the check, not a restatement of the app-level role gate.
const GRADE_MANAGING_COURSE_ROLES = new Set([
  "Instructor",
  "TeachingAssistant",
  "CourseBuilder",
]);

/** Blackboard course identifiers: internal (_123_1) or externalId:value forms. */
const COURSE_ID_PATTERN = /^[A-Za-z0-9_.:-]{1,128}$/;

export interface CourseMembershipLookup {
  getCourseMembership(
    courseId: string,
    userId: string,
  ): Promise<{ userId: string; courseRoleId: string } | null>;
}

/**
 * Confirms the caller is actually entitled in `courseId`, not just holding
 * role=instructor in general. checkAuthorization only validates the FERPA
 * flag and the app-level role; without this, any instructor-role caller
 * could write grades in a course they have no relationship to (IDOR,
 * CWE-639) because courseId is fully caller-controlled and the Blackboard
 * client authenticates as the app (client_credentials), not as the caller.
 * role=admin is exempt — org-wide admin is already a trusted, elevated role
 * in the RBAC model and this would otherwise block legitimate cross-course
 * admin actions.
 */
export async function checkCourseEntitlement(
  ctx: AuthContext,
  client: CourseMembershipLookup,
  allowedCourseRoles: ReadonlySet<string> | "any" = GRADE_MANAGING_COURSE_ROLES,
): Promise<void> {
  const { identity, courseId } = ctx;
  if (identity.role === "admin") return;
  if (!courseId) {
    throw new AuthorizationError(
      "checkCourseEntitlement requires a courseId on the authorization context.",
    );
  }

  if (!COURSE_ID_PATTERN.test(courseId)) {
    auditLog("access.denied", ctx, "malformed course id");
    throw new AuthorizationError("courseId has an invalid format.");
  }

  const membership = await client.getCourseMembership(
    courseId,
    identity.userId,
  );

  if (
    !membership ||
    typeof membership.courseRoleId !== "string" ||
    membership.courseRoleId.length === 0 ||
    (allowedCourseRoles !== "any" &&
      !allowedCourseRoles.has(membership.courseRoleId))
  ) {
    auditLog(
      "access.denied",
      ctx,
      `not entitled in course ${courseId} (courseRoleId=${membership?.courseRoleId ?? "none"})`,
    );
    throw new AuthorizationError(
      allowedCourseRoles === GRADE_MANAGING_COURSE_ROLES
        ? `Caller is not entitled to manage grades in course "${courseId}". ` +
            "The authenticated user must be enrolled in this course as Instructor, TeachingAssistant, or CourseBuilder."
        : `Caller is not entitled to access course "${courseId}".`,
    );
  }
}

/** Course read access for any enrolled member (student-facing read tools). */
export function checkCourseMemberEntitlement(
  ctx: AuthContext,
  client: CourseMembershipLookup,
): Promise<void> {
  return checkCourseEntitlement(ctx, client, "any");
}

/** Course read access for course staff (instructor-facing read tools). */
export function checkCourseStaffEntitlement(
  ctx: AuthContext,
  client: CourseMembershipLookup,
): Promise<void> {
  return checkCourseEntitlement(ctx, client, GRADE_MANAGING_COURSE_ROLES);
}

/**
 * Resolve the principal for a tool call. Identity is asserted by the server,
 * never by the caller:
 *  - OIDC: the verified token principal (signed claims + OIDC_ROLE_MAP).
 *  - No OIDC (loopback/stdio only): the operator-configured local identity
 *    (BB_LOCAL_ROLE / BB_LOCAL_USER_ID / BB_LOCAL_FERPA_AUTHORIZED), which
 *    defaults to role "student" with FERPA not authorized.
 * The `caller_identity` argument is accepted for protocol compatibility. Its
 * role and ferpa_authorized are ignored (and logged by field name). A userId,
 * if sent, is an expected-subject check: it must match the server-asserted
 * principal or the call is refused, so a client never silently acts as, or
 * reads data for, a different user than it named. clientApp is an
 * informational label.
 */
export function parseIdentity(raw: unknown): CallerIdentity {
  const obj =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const clientApp =
    typeof obj.clientApp === "string" ? obj.clientApp : undefined;

  const verified = getVerifiedIdentity();
  let resolved: CallerIdentity;
  if (verified) {
    resolved = { ...verified };
  } else if (isOidcConfigured()) {
    // OIDC is enabled but this call carries no verified principal: never
    // fall back to a local identity.
    throw new AuthorizationError(
      "A verified OIDC identity is required for this request.",
    );
  } else {
    const local = config.security.localIdentity;
    resolved = {
      userId: local.userId,
      role: local.role,
      ferpa_authorized: local.ferpaAuthorized,
      clientApp,
    };
  }

  if (typeof obj.userId === "string" && obj.userId !== resolved.userId) {
    // Never echo either value: the message names only the fix.
    throw new AuthorizationError(
      "caller_identity.userId does not match the server-asserted identity. Omit userId, or (local mode) set BB_LOCAL_USER_ID to that Blackboard user ID.",
    );
  }

  const ignored: string[] = [];
  if (typeof obj.role === "string" && obj.role !== resolved.role) {
    ignored.push("role");
  }
  if (obj.ferpa_authorized === true && !resolved.ferpa_authorized) {
    ignored.push("ferpa_authorized");
  }
  if (ignored.length > 0) {
    // Field names only: never echo caller-supplied values.
    console.warn(
      `caller_identity fields ignored (identity is server-asserted): ${ignored.join(", ")}`,
    );
  }
  return resolved;
}

function isOidcConfigured(): boolean {
  const { issuer, audience, jwksUri } = config.oidc;
  return Boolean(issuer || audience || jwksUri);
}
