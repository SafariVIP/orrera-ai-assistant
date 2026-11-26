/**
 * Single source of truth for the product identity.
 *
 * `name` is a PLACEHOLDER. Change it here and the wordmark, page titles,
 * composer placeholder, metadata and login screen all follow. The brand mark
 * (src/components/brand/brand-mark.tsx) does not depend on the name.
 *
 * Run a trademark check before launching under any name.
 */
export const BRAND = {
  name: "Orrera",
  modelName: "Orrera Cascade v1",
  tagline: "A calmer way to think with AI.",
  description: "A focused AI workspace for writing, research, code and analysis.",
  /**
   * Prefix for every localStorage key. Changing it resets locally stored
   * preferences and conversations, so keep it stable when renaming the product.
   */
  storageNamespace: "assistant",
} as const;
