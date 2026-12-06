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

/**
 * Creates a client SDK instance.
 * @param options Configuration options
 * @returns Client SDK with manifest fetching capabilities
 */
export function createClientSDK(options: ClientSDKOptions) {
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

      const manifest = (await response.json()) as ProviderManifest;

      return { manifest, rawResponse: response };
    } finally {
      clearTimeout(timeoutId);
    }
  }

  return {
    fetchManifest,
  };
}

export type { ProviderManifest } from "./manifest.js";
