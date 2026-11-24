import "server-only";

import { getModelOptions } from "@/lib/ai/models";
import type { ModelChoice } from "@/lib/chat/types";

const DESCRIPTIONS = {
  default: "Best balance of quality and speed for most tasks.",
  fast: "Quicker replies for everyday questions.",
} as const;

/** Placeholders used only when the server env is not configured yet (UI preview). */
const FALLBACK: ModelChoice[] = [
  { id: "default", label: "Balanced", tier: "default", description: DESCRIPTIONS.default },
  { id: "fast", label: "Fast", tier: "fast", description: DESCRIPTIONS.fast },
];

/** Allowlisted models for the picker. Never throws: falls back to placeholders. */
export function getModelChoices(): ModelChoice[] {
  try {
    return getModelOptions().map((o) => ({ id: o.id, label: o.label, tier: o.tier, description: DESCRIPTIONS[o.tier] }));
  } catch {
    return FALLBACK;
  }
}
