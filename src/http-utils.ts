/**
 * HTTP utility functions for the MCP server.
 *
 * @packageDocumentation
 *
 * @module
 * @export
 */
import http from "http";

/**
 * Splits text into chunks of a maximum size.
 * @param text - The text to split.
 * @param maxChunkSize - Maximum chunk size (default 600).
 * @returns Array of text chunks. Returns `[""]` for empty input.
 */
export function chunkText(text: string, maxChunkSize = 600): string[] {
  if (!text) {
    return [""];
  }

  const chunks: string[] = [];
  for (let index = 0; index < text.length; index += maxChunkSize) {
    chunks.push(text.slice(index, index + maxChunkSize));
  }
  return chunks;
}

/**
 * Writes an SSE event to the response.
 * @param res - The HTTP server response.
 * @param event - The event name.
 * @param payload - The payload to JSON-stringify and send as data.
 */
export function writeSseEvent(
  res: http.ServerResponse,
  event: string,
  payload: Record<string, unknown>,
): void {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

/**
 * Checks if a string value represents a truthy value.
 * @param value - The value to check (string or null).
 * @returns `true` for "1", "true", "yes", "on" (case-insensitive); `false` otherwise.
 */
export function isTruthy(value: string | null): boolean {
  if (!value) {
    return false;
  }

  return ["1", "true", "yes", "on"].includes(value.toLowerCase());
}
