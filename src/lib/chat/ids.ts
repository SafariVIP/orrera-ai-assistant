export function newId(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Small, stable, non-cryptographic hash used for dedupe keys. */
export function hashString(input: string): string {
  let h = 5381;
  for (let i = 0; i < input.length; i++) h = ((h << 5) + h + input.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/** Dedupe keys for "save to library" so a bookmark toggle knows what is already saved. */
export const responseSaveKey = (messageId: string) => `response:${messageId}`;
export const codeSaveKey = (messageId: string, code: string) => `code:${messageId}:${hashString(code)}`;
