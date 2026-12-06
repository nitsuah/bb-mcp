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

  const normalizedBaseUrl = baseUrl.replace(/\/$/, "");

  async function fetchManifest(): Promise<FetchManifestResult> {
    const url = `${normalizedBaseUrl}/manifest`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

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

      return { manifest, rawResponse: new Response(rawText, response) };
    } finally {
      clearTimeout(timeoutId);
    }
  }

  return {
    fetchManifest,
  };
}

function validateManifest(raw: unknown): ProviderManifest {
  if (raw === null || typeof raw !== "object") {
    throw new Error("Manifest response is not an object");
  }

  const obj = raw as Record<string, unknown>;

  const requiredFields: (keyof ProviderManifest)[] = [
    "$schema",
    "version",
    "name",
    "description",
    "provider",
    "endpoints",
    "capabilities",
    "tools",
    "resources",
  ];

  for (const field of requiredFields) {
    if (!(field in obj)) {
      throw new Error(`Manifest missing required field: ${field}`);
    }
  }

  const provider = obj.provider as Record<string, unknown> | undefined;
  if (
    !provider ||
    typeof provider.id !== "string" ||
    typeof provider.name !== "string"
  ) {
    throw new Error("Manifest provider must have id and name strings");
  }

  const endpoints = obj.endpoints as Record<string, unknown> | undefined;
  if (!endpoints) {
    throw new Error("Manifest endpoints is required");
  }

  return raw as ProviderManifest;
}

export type { ProviderManifest } from "./manifest.js";
