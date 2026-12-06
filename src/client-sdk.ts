/**
 * Client SDK for Blackboard Learn MCP.
 * Fetches and parses the provider manifest from a base URL.
 */

import type { ProviderManifest } from "./manifest.js";

export interface ClientSDKOptions {
  /** Base URL of the MCP server (e.g., "https://mcp.example.com") */
  baseUrl: string;
  /** Optional fetch implementation (defaults to global fetch) */
  fetch?: typeof fetch;
  /** Optional timeout in milliseconds */
  timeoutMs?: number;
}

export interface FetchManifestResult {
  /** The parsed provider manifest */
  manifest: ProviderManifest;
  /** The raw response for debugging */
  rawResponse: Response;
}

export interface ClientSDK {
  fetchManifest(): Promise<FetchManifestResult>;
}

/**
 * Creates a client SDK instance.
 * @param options Configuration options
 * @returns Client SDK with manifest fetching capabilities
 */
export function createClientSDK(options: ClientSDKOptions): ClientSDK {
  const { baseUrl, fetch: fetchImpl = fetch, timeoutMs = 10_000 } = options;

  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new RangeError("timeoutMs must be a positive finite number");
  }

  const normalizedBaseUrl = baseUrl.replace(/\/$/, "");

  async function fetchManifest(): Promise<FetchManifestResult> {
    const url = `${normalizedBaseUrl}/manifest`;
    const controller = new AbortController();
    const timeoutId = setTimeout((): void => {
      controller.abort();
    }, timeoutMs);

    try {
      const response = await fetchImpl(url, {
        method: "GET",
        headers: {
          Accept: "application/json",
        },
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(
          `Failed to fetch manifest: ${response.status} ${response.statusText}`,
        );
      }

      const rawText = await response.text();
      const raw = JSON.parse(rawText) as unknown;
      const manifest = validateManifest(raw);

      return {
        manifest,
        rawResponse: new Response(rawText, {
          status: response.status,
          statusText: response.statusText,
          headers: response.headers,
        }),
      };
    } finally {
      clearTimeout(timeoutId);
    }
  }

  return {
    fetchManifest,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function hasStrings(value: Record<string, unknown>, fields: string[]): boolean {
  return fields.every((field) => typeof value[field] === "string");
}

function validateManifest(raw: unknown): ProviderManifest {
  if (!isRecord(raw)) {
    throw new Error("Manifest response is not an object");
  }

  if (
    !hasStrings(raw, ["$schema", "version", "name", "description"])
  ) {
    throw new Error(
      "Manifest must include string $schema, version, name, and description fields",
    );
  }

  const provider = raw.provider;
  if (!isRecord(provider) || !hasStrings(provider, ["id", "name"])) {
    throw new Error("Manifest provider must have id and name strings");
  }

  const endpoints = raw.endpoints;
  if (
    !isRecord(endpoints) ||
    !hasStrings(endpoints, [
      "manifest",
      "mcp",
      "oauthAuthorize",
      "oauthCallback",
    ])
  ) {
    throw new Error(
      "Manifest endpoints must include manifest, mcp, oauthAuthorize, and oauthCallback strings",
    );
  }

  const capabilities = raw.capabilities;
  if (
    !isRecord(capabilities) ||
    !isRecord(capabilities.transports) ||
    !isRecord(capabilities.auth)
  ) {
    throw new Error(
      "Manifest capabilities must include transports and auth objects",
    );
  }

  const transports = capabilities.transports;
  const streamableHttp = transports.streamableHttp;
  if (
    typeof transports.stdio !== "boolean" ||
    !isRecord(streamableHttp) ||
    typeof streamableHttp.enabled !== "boolean" ||
    typeof streamableHttp.endpoint !== "string"
  ) {
    throw new Error("Manifest capabilities.transports has an invalid shape");
  }

  const auth = capabilities.auth;
  const authorizationCode = auth.authorizationCode;
  if (
    typeof auth.callerIdentity !== "boolean" ||
    !isRecord(authorizationCode) ||
    typeof authorizationCode.enabled !== "boolean" ||
    typeof authorizationCode.authorizeEndpoint !== "string" ||
    typeof authorizationCode.callbackEndpoint !== "string"
  ) {
    throw new Error("Manifest capabilities.auth has an invalid shape");
  }

  if (
    !Array.isArray(raw.tools) ||
    !raw.tools.every(
      (tool) =>
        isRecord(tool) &&
        hasStrings(tool, ["name", "description"]) &&
        isRecord(tool.inputSchema) &&
        Array.isArray(tool.roles) &&
        tool.roles.every((role) => typeof role === "string") &&
        isRecord(tool.outputSchema),
    )
  ) {
    throw new Error("Manifest tools must be valid tool entries");
  }

  if (
    !Array.isArray(raw.resources) ||
    !raw.resources.every(
      (resource) =>
        isRecord(resource) &&
        hasStrings(resource, [
          "name",
          "uriTemplate",
          "description",
          "mimeType",
        ]),
    )
  ) {
    throw new Error("Manifest resources must be valid resource entries");
  }

  return raw as unknown as ProviderManifest;
}
export type { ProviderManifest } from "./manifest.js";
