import "server-only";

import { AppError } from "@/lib/api/errors";
import { getGenAI } from "@/lib/ai/client";
import { createModelOptions, resolveConfiguredModel, UnsupportedGeminiModelError, type ModelOption, type ModelTier } from "@/lib/ai/model-config";
import { serverEnv } from "@/lib/env/server";

export type { ModelOption, ModelTier };

/**
 * Allowlisted models, configured through env because Gemini model IDs change
 * frequently. Clients may only pick from this list.
 */
export function getModelOptions(): ModelOption[] {
  const env = serverEnv();
  return createModelOptions(env.GEMINI_DEFAULT_MODEL, env.GEMINI_FAST_MODEL);
}

export function resolveModel(requested?: string | null): string {
  try {
    return resolveConfiguredModel(requested, getModelOptions());
  } catch (error) {
    if (!(error instanceof UnsupportedGeminiModelError)) throw error;
    throw new AppError("UNSUPPORTED_MODEL", "The selected model is not available. Choose one of the listed models.");
  }
}

/** Ordered Gemini model IDs to try: the selected model first, then the other configured models. */
export function resolveModelCandidates(requested?: string | null): string[] {
  const primary = resolveModel(requested);
  const others = getModelOptions().map((option) => option.id).filter((id) => id !== primary);
  return [primary, ...others];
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
