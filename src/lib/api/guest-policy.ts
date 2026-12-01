/**
 * Signed-out ("guest") access to the AI endpoints.
 *
 * Guests are always allowed outside production so local development works
 * without Supabase. In production they are refused unless ALLOW_GUEST_AI=true,
 * because the guest limiter is per-process and keyed on spoofable headers, so
 * an open guest path lets anyone spend the server's Gemini quota.
 */
export function guestAccessAllowed(env: Record<string, string | undefined> = process.env): boolean {
  if (env.NODE_ENV !== "production") return true;
  return env.ALLOW_GUEST_AI?.trim().toLowerCase() === "true";
}
