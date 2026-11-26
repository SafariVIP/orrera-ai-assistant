import { BRAND } from "@/config/brand";

export const GEMINI_MODEL_ID_PATTERN = /^[a-z][a-z0-9.-]{0,99}$/;

export type ModelTier = "default" | "fast";
export type ModelOption = { id: string; tier: ModelTier; label: string };

export class UnsupportedGeminiModelError extends Error {
  constructor() {
    super("The selected Gemini model is not configured.");
    this.name = "UnsupportedGeminiModelError";
  }
}

export function createModelOptions(defaultModel: string, fastModel: string): ModelOption[] {
  const options: ModelOption[] = [
    { id: defaultModel, tier: "default", label: BRAND.modelName },
    { id: fastModel, tier: "fast", label: `${BRAND.modelName} · Fast` },
  ];
  return options.filter((option, index) => options.findIndex((item) => item.id === option.id) === index);
}

export function resolveConfiguredModel(requested: string | null | undefined, options: readonly ModelOption[]): string {
  if (!requested) {
    const defaultModel = options[0]?.id;
    if (defaultModel) return defaultModel;
    throw new UnsupportedGeminiModelError();
  }

  const selected = options.find((option) => option.id === requested);
  if (!selected) throw new UnsupportedGeminiModelError();
  return selected.id;
}
