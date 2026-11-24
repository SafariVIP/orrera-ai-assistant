/** `/chat/<id>` -> id. Everything else -> null. */
export function parseConversationId(pathname: string): string | null {
  const match = /^\/chat\/([^/]+)\/?$/.exec(pathname);
  if (!match?.[1]) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return null;
  }
}

/** Routes rendered by the persistent chat surface (home and conversations). */
export function isChatPath(pathname: string): boolean {
  return pathname === "/" || pathname === "/chat" || pathname.startsWith("/chat/");
}

export function conversationHref(id: string): string {
  return `/chat/${encodeURIComponent(id)}`;
}

/** decodeURIComponent that never throws (malformed % sequences are returned as-is). */
export function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
