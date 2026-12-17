/**
 * Published schema text for the optional, compatibility-only `caller_identity`
 * tool argument. Kept apart from auth.ts so tests that mock auth still load the
 * tool schemas.
 */
export const CALLER_IDENTITY_DESCRIPTION =
  "Optional, kept for compatibility. Identity is asserted by the server (verified OIDC token, or BB_LOCAL_* in local mode). role and ferpa_authorized are ignored; userId, if sent, must match the server-asserted user or the call is refused.";
