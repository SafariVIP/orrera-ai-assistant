/**
 * Minimal Server-Sent Events reader for fetch() response bodies.
 * Yields the JSON-parsed `data:` payload of each event; malformed payloads,
 * comments and non-data fields are ignored.
 */
export async function* readSseEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<unknown, void, undefined> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let streamEnded = false;

  const parseBlock = (block: string): unknown => {
    const data: string[] = [];
    for (const line of block.split("\n")) {
      if (!line.startsWith("data:")) continue;
      data.push(line.slice(5).replace(/^ /, ""));
    }
    if (data.length === 0) return undefined;
    try {
      return JSON.parse(data.join("\n"));
    } catch {
      return undefined;
    }
  };

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) {
        streamEnded = true;
        break;
      }
      buffer = (buffer + decoder.decode(value, { stream: true })).replace(/\r\n/g, "\n");
      for (;;) {
        const boundary = buffer.indexOf("\n\n");
        if (boundary === -1) break;
        const block = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        const parsed = parseBlock(block);
        if (parsed !== undefined) yield parsed;
      }
      if (buffer.length > 1_000_000) throw new Error("SSE event exceeded the maximum size.");
    }
    buffer = (buffer + decoder.decode()).replace(/\r\n/g, "\n");
    if (buffer.trim()) {
      const parsed = parseBlock(buffer);
      if (parsed !== undefined) yield parsed;
    }
  } finally {
    if (!streamEnded) await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
