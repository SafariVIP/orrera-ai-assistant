import "server-only";

import { getGenAI } from "@/lib/ai/client";
import { serverEnv } from "@/lib/env/server";

export type ModelTier = "default" | "fast";

export type ModelOption = { id: string; tier: ModelTier; label: string };

/**
 * Allowlisted models, configured through env because Gemini model IDs change
 * frequently. Clients may only pick from this list.
 */
export function getModelOptions(): ModelOption[] {
  const env = serverEnv();
  const options: ModelOption[] = [
    { id: env.GEMINI_DEFAULT_MODEL, tier: "default", label: "Balanced" },
    { id: env.GEMINI_FAST_MODEL, tier: "fast", label: "Fast" },
  ];
  return options.filter((o, i) => options.findIndex((x) => x.id === o.id) === i);
}

export function resolveModel(requested?: string | null): string {
  const options = getModelOptions();
  const match = requested ? options.find((o) => o.id === requested) : undefined;
  return (match ?? options[0]!).id;
}

export type RemoteModel = {
  name: string;
  displayName?: string;
  inputTokenLimit?: number;
  outputTokenLimit?: number;
  supportedActions?: string[];
};

/** Lists models the configured key can access. Use for diagnostics and admin tooling. */
export async function listRemoteModels(): Promise<RemoteModel[]> {
  const pager = await getGenAI().models.list({ config: { pageSize: 100 } });
  const models: RemoteModel[] = [];
  for await (const m of pager) {
    if (!m.name) continue;
    models.push({
      name: m.name,
      displayName: m.displayName,
      inputTokenLimit: m.inputTokenLimit,
      outputTokenLimit: m.outputTokenLimit,
      supportedActions: m.supportedActions,
    });
  }
  return models;
}
