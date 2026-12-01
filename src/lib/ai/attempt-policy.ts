/**
 * Pure policy for one AI provider attempt: how long to wait for the first word
 * and whether Gemini should "think" first. Kept free of server-only imports so
 * it can be unit-tested.
 */
export type PolicyMessage = { role: "user" | "model"; content: string; fileParts?: readonly unknown[] };

/** Messages at or under this length (and without files) skip hidden "thinking". */
export const SHORT_PROMPT_CHARS = 280;

/** First-token deadlines. Files and long prompts legitimately take longer, and file requests have no text-only fallback. */
export const FIRST_TOKEN_TIMEOUT_SHORT_MS = 8_000;
export const FIRST_TOKEN_TIMEOUT_LONG_MS = 20_000;
export const FIRST_TOKEN_TIMEOUT_FILES_MS = 40_000;

export function hasFiles(messages: readonly PolicyMessage[]): boolean {
  return messages.some((message) => message.fileParts?.length);
}

/** True for a short, file-free exchange such as "hello" or a one-line question. */
export function isShortPrompt(messages: readonly PolicyMessage[]): boolean {
  if (hasFiles(messages)) return false;
  const last = [...messages].reverse().find((message) => message.role === "user");
  const total = messages.reduce((sum, message) => sum + message.content.length, 0);
  return Boolean(last && last.content.length <= SHORT_PROMPT_CHARS && total <= SHORT_PROMPT_CHARS * 6);
}

export function firstTokenTimeoutMs(messages: readonly PolicyMessage[]): number {
  if (hasFiles(messages)) return FIRST_TOKEN_TIMEOUT_FILES_MS;
  return isShortPrompt(messages) ? FIRST_TOKEN_TIMEOUT_SHORT_MS : FIRST_TOKEN_TIMEOUT_LONG_MS;
}

/**
 * Thinking budget for a Gemini call. Flash-class models reason silently before
 * the first word by default, which makes a plain "hello" take seconds. Short,
 * file-free prompts turn thinking off; an override wins
 * (-1 = model default, 0 = off, N = token budget). `undefined` means model default.
 */
export function thinkingBudgetFor(messages: readonly PolicyMessage[], override?: number): number | undefined {
  if (override !== undefined) return override === -1 ? undefined : override;
  return isShortPrompt(messages) ? 0 : undefined;
}
