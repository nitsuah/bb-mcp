# Changelog

> 🧭 [bb-mcp](../README.md) · [Features](./FEATURES.md) · [Roadmap](./ROADMAP.md) · [Tasks](./TASKS.md) · **Changelog** · [Metrics](./METRICS.md) <!-- nav -->

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

- Security: require `minimatch` 11.0.25 or later, clearing the moderate advisories in the lint toolchain. No runtime dependency changes.
- Events: add a `course_viewed` activity event type with a course ID payload (#276).
- Metrics: `bb_mcp_course_views_total` counts course content reads from `course_viewed` events. It replaces `bb_mcp_tool_viewed_total`, which repeated every tool's call count (#275).
- Refactor: split `src/tools/student.ts` into `student-courses.ts`, `student-assignments.ts`, `student-grades.ts`, `student-announcements.ts`, `student-submissions.ts`; barrel re-export in `student.ts` (#264).
- Refactor: split `src/tools/webhook-tools.ts` into `webhook-list.ts`, `webhook-get.ts`, `webhook-create.ts`, `webhook-update.ts`, `webhook-delete.ts`; barrel re-export in `webhook-tools.ts` (#265).
- Security: identity is now always asserted by the server and never by the caller. Request-supplied `caller_identity` `role` and `ferpa_authorized` are ignored (with or without OIDC), and a `userId` is now only an expected-subject check: if it differs from the server-asserted user the call is refused, rather than silently acting for someone else; with OIDC the principal comes from the verified token and `OIDC_ROLE_MAP`, and without OIDC (loopback/stdio) it comes from new operator config `BB_LOCAL_ROLE`, `BB_LOCAL_USER_ID` and `BB_LOCAL_FERPA_AUTHORIZED`, defaulting to role `student` with FERPA access off. **Breaking for local deployments** that relied on clients self-declaring their identity. Migration: set `BB_LOCAL_USER_ID` to the Blackboard user the deployment should act as (it selects whose data user-scoped tools read, e.g. `get_my_courses`), then `BB_LOCAL_ROLE` and `BB_LOCAL_FERPA_AUTHORIZED=true` if needed. Tool schemas (and `/manifest`) no longer mark `caller_identity.userId`/`role` as required. The SSE search route no longer reads `userId`, `role` or `ferpa_authorized` query parameters, and conflicting OIDC `role`/`ferpa_authorized` claims are ignored and logged rather than rejected. GHSA-2fw8-64fq-83w4.
- Security: /health, /metrics, /manifest gated by auth on non-loopback (GHSA-rwcr-77cg-2h8j); OAuth programmatic JSON flows gated, browser /oauth/authorize and /oauth/callback remain open; Docker default HOST=0.0.0.0 (container reachable), Compose host publication restricted by BIND_ADDRESS=127.0.0.1 (GHSA-2fw8-64fq-83w4). Other GHSA mitigations (course entitlement GHSA-gc2p-2957-h972, read-tool IDOR GHSA-rp8q-xgh4-g7x7, OIDC role-map GHSA-q39p-mrp4-qvfw) were already present in the codebase.
- Security: the Docker images now run as the unprivileged `node` user. If you mount TLS keys or certificates into the container, make sure that user (uid 1000) can read them.
- CI: pin the remaining GitHub Actions to commit SHAs and add a 7-day Dependabot cooldown, clearing the Semgrep findings on `main`.
- Fix: the promo image installs the browser that matches its renderer, so `promo/build.sh` can launch it.

- OAuth: the browser authorization flow now sets a short-lived callback cookie, and `/oauth/callback` requires it before exchanging the code. `format=json` flows are unchanged.
- Refactor: move the parent upcoming-assignments and announcements tools from `src/tools/parent.ts` into `src/tools/parent-activity.ts`, with shared helpers in `src/tools/parent-shared.ts`; the original re-exports them, no behavior change (#223).
- Refactor: split `src/index.ts` into `server.ts`, `http-server.ts`, `http-request-handler.ts`, `oidc-failure-response.ts` and `tool-registrations/{index,shared}.ts`, with no behavior change; added process-level characterization tests for the registered tools and HTTP routes (#223).
- Refactor: move the enrollment tools from `src/tools/admin.ts` into `src/tools/admin-enrollments.ts`; `admin.ts` re-exports them, no behavior change (#223).

- Pages: pin the showcase `expand.js` script to an immutable commit with a subresource integrity hash.
- Refactor: move the grade distribution, discussion summary, at-risk students and draft announcement tools from `src/tools/instructor.ts` into `src/tools/instructor-insights.ts`; the original re-exports them, no behavior change (#223).
- CI: run Semgrep against PRs and the current tree on a weekly schedule; run Gitleaks on PRs and scan full Git history weekly via the pinned shared workflow.
- Refactor: move the grade update, delete and exempt tools from `src/tools/grade-writeback.ts` into `src/tools/grade-writeback-grades.ts`; the original re-exports them, no behavior change (#223).

- CI: nightly journeys pin moved to nitsuah/.github#472: if the report upload fails, no issues are filed or closed.

- CI: nightly journeys use the shared kit revision that runs tests and issue filing in separate jobs (nitsuah/.github#466).

- CI: visual docs are generated by a read-only job; a separate job opens the bot PR with a SHA-pinned action.

### Fixed

- `--probe` reports the OAuth token exchange as `ok` only when it succeeded; an unreachable Blackboard host no longer shows it as `ok`.

### Changed

- Pages site: plainer hero with an audience line, example question and Quick start button; a tool-call visual and a new CLI inspection visual; numbered quick start with Copy buttons and client config; canonical and `og:url` tags; higher-contrast text, a `<main>` landmark and an ordered heading outline. The vertical video is no longer embedded.
- README: the quick start now leads with the local stdio path, and the requirements for the Docker image come before its start command.
- `promo/spots.json`: added Verified HTTP Caller Identity and Nightly Journeys, and retired the unused `brag-21s` entry.

### Fixed

- CI: pull requests now run the shared risk guard check (`.github/workflows/risk-guard.yml`) (#209).
- CI: the Pages artifact is now named per run attempt, so re-running a failed deploy no longer fails on a duplicate `github-pages` artifact.

### Added

- Unit tests for `get_upcoming_assignments` date-window boundaries (#198), `search_course_materials` snippets and empty matches (#199), `list_users` pagination and empty responses (#200), `list_roster` partial display names (#201) and `get_my_courses` optional fields (#202).
- Added `src/webhook-signature.ts`, a constant-time HMAC-SHA256 verifier for inbound webhook bodies (#193). Route and secret wiring remain out of scope.
- Added a standalone Zod schema and parser for normalized Blackboard grade, submission, login, and course-update activity events (#191). Webhook wiring remains out of scope.

### Security

- Network defaults: `HOST` now defaults to loopback, the Docker image sets `HOST=0.0.0.0` inside the container, and compose publishes the port on `${BIND_ADDRESS:-127.0.0.1}`. `/health` returns only `{"status":"ok"}`; on network-reachable binds `/metrics`, `/manifest` and the JSON form of `/oauth/authorize` require the same credentials as `/mcp` (the browser redirect form stays open), and pending OAuth authorization flows are capped.
- CI: removed the dev-only audit allowlist check; the advisory it covered no longer appears in the audit report.
- Course-scoped read tools and the `course://{courseId}` resource now check course membership (any member for student-facing reads, course staff for instructor-facing reads; admins exempt) and write audit entries. The `course://` resource now requires a verified (OIDC) caller identity; stdio and loopback sessions without OIDC cannot read it. Membership lookups URL-encode path segments and reject malformed course ids.

### Changed

- Closed the `search_users` task: `list_users` already supports name, userId, and email search; no separate tool is needed (#194).

- CI: repo-health shared kit pinned to `nitsuah/.github@a0df883` (was `7d3c243`), which no longer ships the stale `msgpack` advisory row.
- Dependencies: Playwright 1.65 (journeys workflow image bumped to `v1.65.0-jammy` to match), Vitest 5.1, MCP Inspector 2.15, `@hono/node-server` 2.1.8, and an in-range lockfile refresh.
- `npm audit fix`: follow-redirects, vite and hono bumped in the lockfile to clear the high-severity audit gate.
- Visual docs: the manifest-drawn screenshots now come from `npm run capture:screenshots` (still `scripts/visual-docs.mjs`), a step vigil's workflow-content check recognises: `npm run showcase -- audit` grades them `ci` now, and the dashboard will once nitsuah/vigil#317 (sync reads workflow contents) is merged and deployed.

### Added (journeys and vertical short)

- Nightly journeys (`tests/journeys/`, `config/playwright.journeys.config.mjs`, `.github/workflows/journeys.yml`): API journeys with Playwright's `request` fixture against `node dist/index.js` (dummy `BB_CLIENT_ID`/`BB_CLIENT_SECRET`, loopback `HOST`, a test `MCP_API_KEY`; no real Blackboard anywhere) cover `/health`, `/manifest` (40 tools, transports), the `/mcp` 401, MCP initialize + `tools/list`, and a student denied `list_users`; a Pages-site journey checks the hero video and poster, the expand kit, links and no horizontal scroll at 375 px. The caller workflow is pinned to the current `nitsuah/.github` main commit with a matching `kit-ref`; `@playwright/test` 1.64.1 is a new devDependency.
- `bb-mcp-21s-vert`: a narrated 1080x1920, 23 s re-render of the launch spot (captions burned in, Kokoro narration committed under `promo/bb-mcp-21s-vert/vo/`), published to `docs/brag/` and the Pages vertical slot. `promo/build.sh` can now borrow a base spot's music (`"synth"`) and mix committed narration; `promo/tts/` and `promo/sheet.sh` come from the stash/vigil approach.

### Fixed (promo claims)

- `bb-mcp-21s` re-rendered at 1920x1080 (23 s) from the code, reusing the vertical cut's scenes: 40 tools split 9 student / 7 instructor / 6 grade write-back / 12 admin and webhooks / 5 parent / 1 shared, the real RBAC refusal text, the real startup line and `/health` output, and the real result shape of `get_upcoming_assignments`. The invented CLI verbs, JSON, "34 tools" and the `npm i -g bb-mcp` outro (that name is an unrelated Bitbucket package; bb-mcp is not on npm) are gone, and the outro now points at github.com/nitsuah/bb-mcp (#149, #150). The stale `storyboard.md` is removed.
- Pages site: "5 personas" is now "4 roles" in the description, Open Graph and Twitter text and the tagline; the Admin card is "Admin and Webhooks (12)" and a line adds the shared search tool, so the groups add up to the 40-tool headline (#151, #152).

### Removed

- Root `brag-output/` folder: its video and poster were byte-identical copies of `docs/brag/` (the Pages copies); the share copy moved to `promo/brag-21s/share-copy.txt`.

### Added

- Verified HTTP caller identity for remote deployments: OIDC RS256/JWKS validation, explicit role and FERPA claim mapping, request-bound identity, and direct or trusted-proxy mTLS modes. Blackboard OAuth remains a separate API-session flow.
- Generated visuals (no web UI to screenshot): `scripts/visual-docs.mjs` draws a tool catalog, an RBAC matrix and a `get_my_grades` chat turn from the real manifest and policy into `docs/screenshots/`; `docs/diagrams/{architecture,tool-call-flow}.mmd` show the real mechanism. The new `.github/workflows/visual-docs.yml` regenerates both and opens a bot PR. `promo/spots.json` now sets `"frontend": false` and links features to these visuals and the 21 s spot.
- Visual showcase ([standard](https://github.com/nitsuah/.github/blob/main/showcase/STANDARD.md)): `promo/spots.json` lists every shipped FEATURES.md entry and records the existing launch video(s); feature-to-video and screenshot links are still empty and get filled in on the next `/promo` run; the Pages site loads the shared expand kit (click-to-expand images, fullscreen button on videos). Open Graph/Twitter media tags now use absolute URLs so link previews unfurl, and the Twitter card is `summary_large_image` with the poster (a player card needs an HTML player page, not a raw MP4).
- **Admin tools** (`src/tools/admin.ts`): `list_users`, `get_user`, `list_enrollments`, `create_enrollment`, `update_enrollment`, `delete_enrollment`, `list_audit_logs`.
- **Parent tools** (`src/tools/parent.ts`, guardian-scoped read-only): `get_my_children`, `get_children_courses`, `get_children_grades`, `get_children_upcoming_assignments`, `get_children_announcements`.
- **Grade write-back tools** (`src/tools/grade-writeback.ts`): `create_grade_column`, `update_grade`, `delete_grade`, `exempt_grade`, `get_grade_column`, and `create_assignment` (creates the student-visible content item and its linked grade column in one call).
- **Webhook subscription tools** (`src/tools/webhook-tools.ts`, admin only): `list_webhook_subscriptions`, `get_webhook_subscription`, `create_webhook_subscription`, `update_webhook_subscription`, `delete_webhook_subscription`.
- Tool-output PII scrubbing (`src/output-scrub.ts`): every MCP tool response is scrubbed of email addresses (by field name and embedded pattern) before it leaves the server, applied centrally via `withMetrics()`.
- Local access-audit trail (`src/auth.ts`): bounded in-memory ring buffer of `access.granted`/`access.denied` events, queryable via the `list_audit_logs` admin tool as `localAuditTrail` — independent of whether the upstream Blackboard instance has its own audit endpoint enabled.
- `.gitattributes` pinning text files to LF line endings.
- **`MCP_API_KEY` transport gate** (#115): bearer-token check on `/mcp`; the server fails closed (refuses to start) on any non-loopback `HOST` without a key and without TLS.
- Per-request lifecycle tracing (`src/trace.ts`): every tool call now emits a structured trace entry (request ID, latency, upstream Blackboard call count, error flag) to stdout and a local 1000-entry ring buffer, wired centrally through `withMetrics()`.
- Validated `node dist/index.js --stdio` against the official `@modelcontextprotocol/inspector` CLI: 0 errors across all 40 tools' `tools/list`, plus an end-to-end `tools/call` spot-check. Added a checked-in `config/mcp-inspector.config.example.json` and `npm run inspect` / `make docker-inspect` so this is a repeatable, one-command check (documented in README under "Validating with MCP Inspector").

### Changed

- Agent instructions (`.github/copilot-instructions.md`) now require closing tracked work in the same PR: update `docs/TASKS.md`, `docs/ROADMAP.md` and this changelog before the last push, and confirm `git diff origin/main...HEAD --stat` includes them before merge; added `.github/pull_request_template.md` with a "Closes TASKS item(s)" checklist.
- Docs: closed the "JSON schemas for all shipped tool inputs" task, which the 2027-Q1 planning reset (#129) had carried forward although every tool already defines an `inputSchema`.
- `RESTRICTED_TOOLS` (FERPA gate) now includes `list_users`, `get_user`, `list_enrollments`, and `list_audit_logs` by default, on top of the existing instructor tools — these admin-surface tools previously required only role=admin.
- Dependency bumps: vitest 5.0 (#118), dotenv 18 (#127), plus grouped minor/patch updates (#122, #124, #128).
- Planning docs reset for 2027 (`pmo-ff`): completed 2026 roadmap items removed (already in FEATURES/CHANGELOG), open items carried into 2027 Q1, breadcrumb navigation + README docs index added.
- `.github/dependabot.yml`: group minor/patch npm updates and GitHub Actions updates instead of opening one PR per bump.
- `src/bb-client.ts`: Blackboard REST failures are now categorized (`BbApiError.category`) and prefixed with a clear, actionable message instead of surfacing Blackboard's often-bare error body as-is.

### Deprecated

### Removed

- Archived stale planning/handoff docs (`docs/blackboard-learn-mcp-plan.md`, `docs/blackboard-mcp-full-plan.md`, `docs/HANDOFF-mcp-provider-contract-20260403.md`) to `docs/archive/`.

### Fixed

- ROADMAP.md/TASKS.md incorrectly described PR #109 (admin/parent/grade-write-back/webhook tools) as open with failing CI and a `CHANGES_REQUESTED` review; it merged 2026-08-29. Corrected.

### Security

- Extended the FERPA gate to cover the admin directory/enrollment/audit-log tool surface (see Changed above) — these previously exposed full institutional user PII with only a role check.
- Tool-output PII scrubbing (see Added above) closes a gap flagged across the 2026-08-22 and 2026-08-28 audits: student/instructor/admin/parent tool *responses* were unscrubbed even though audit-log emission already was.
- Lockfile-only `npm audit fix` for new transitive advisories that broke the CI audit gate: `brace-expansion` 5.0.9 → 5.0.12 (high, DoS), `ip-address` 10.4.0 → 10.7.2 (moderate, SSRF/subnet-check bypass, via `@modelcontextprotocol/sdk` → `express-rate-limit`), `fast-uri` 3.1.7 → 3.1.8 (moderate).

## [0.1.0] - 2026-06-08

### Added

- TypeScript MCP server wrapping the Blackboard Learn REST API.
- HTTP Streamable transport (default, port 3100) and stdio transport (`--stdio`) via `@modelcontextprotocol/sdk`.
- **Student tools**: `get_my_courses`, `list_courses`, `get_upcoming_assignments`, `get_my_grades`, `get_course_content`, `get_course_contents`, `get_assignment_feedback`, `get_announcements`, `create_assignment_submission`.
- **Instructor tools**: `list_roster`, `get_grades`, `get_submission_status`, `get_grade_distribution`, `get_discussion_summary`, `get_at_risk_students`, `draft_announcement`.
- **Shared tool**: `search_course_materials` with dedicated SSE stream at `GET /sse/search-course-materials`.
- MCP Resource: `course://{courseId}` — full course object as JSON.
- RBAC middleware (`src/rbac.ts`) with deny-by-default policy; roles: student, instructor, admin.
- FERPA gate — restricted tools require `ferpa_authorized: true` on every call.
- Per-role rate limiting (`src/auth.ts`) with configurable per-minute limits; 429 responses include retry-after interval.
- PII scrubbing middleware (`src/privacy.ts`); audit log subjects are SHA-256 hashed, raw user IDs never written to logs.
- Structured JSON audit log (access.granted / access.denied) to stdout.
- Prometheus metrics endpoint (`GET /metrics`); optional push gateway support.
- Provider manifest endpoint (`GET /manifest`) built dynamically from exported tool schemas.
- PKCE OAuth Authorization Code flow (`src/oauth.ts`); `GET /oauth/authorize` and `GET /oauth/callback` endpoints.
- CLI inspection subcommands: `--help`, `--version`, `--manifest`, `--tools`, `--doctor`, `--probe`.
- Hardened standalone Docker Compose stack: read-only filesystem, dropped capabilities, `no-new-privileges`, tmpfs for `/tmp`.
- Makefile targets: `docker-up`, `docker-down`, `docker-logs`, `docker-doctor`, `docker-probe`, `docker-manifest`, `docker-tools`.

[Unreleased]: https://github.com/nitsuah/bb-mcp/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/nitsuah/bb-mcp/releases/tag/v0.1.0
