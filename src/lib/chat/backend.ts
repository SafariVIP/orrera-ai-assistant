import type { RunContext } from "./store";
import type { ServiceStatus } from "./types";

/** Decides, from facts the server computed, whether sending can work at all. */
export function backendFor(status: ServiceStatus): Pick<RunContext, "backend" | "unavailableCode"> {
  if (!status.supabase) return { backend: "unavailable", unavailableCode: "PREVIEW_MODE" };
  if (!status.gemini) return { backend: "unavailable", unavailableCode: "GEMINI_MISSING" };
  return { backend: "ready" };
}
