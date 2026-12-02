import http from "http";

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

export function writeSseEvent(
  res: http.ServerResponse,
  event: string,
  payload: Record<string, unknown>,
): void {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

export function isTruthy(value: string | null): boolean {
  if (!value) {
    return false;
  }

  return ["1", "true", "yes", "on"].includes(value.toLowerCase());
}
