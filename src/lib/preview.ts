import { tryPublicEnv } from "@/lib/env/public";

/**
 * UI preview mode lets the interface be reviewed without Supabase or Gemini.
 *
 * Safety: it can NEVER be active in a production build, whatever the env says.
 * In development it is on when `UI_PREVIEW=1`, off when `UI_PREVIEW=0`, and
 * otherwise on only while Supabase is not configured (so there is no auth to bypass).
 *
 * Server-side only (reads a non-public env var at request time).
 */
export function isUiPreview(): boolean {
  if (process.env.NODE_ENV === "production") return false;
  const flag = process.env.UI_PREVIEW?.toLowerCase();
  if (flag === "0" || flag === "false") return false;
  if (flag === "1" || flag === "true") return true;
  return tryPublicEnv() === null;
}
