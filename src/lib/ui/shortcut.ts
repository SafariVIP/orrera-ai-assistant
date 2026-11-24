const WORDS: Record<string, string> = { "⇧": "Shift", "⌥": "Alt", "⌃": "Ctrl" };

/**
 * Formats a keyboard shortcut for display.
 * Apple platforms use compact glyphs ("⌘⇧O"); others spell it out ("Ctrl+Shift+O").
 * `mod` is the platform modifier, "⌘" or "Ctrl" (see useModKey).
 */
export function formatShortcut(mod: string, ...keys: string[]): string {
  const parts = [mod, ...keys];
  if (mod === "⌘") return parts.join("");
  return parts.map((p) => WORDS[p] ?? p).join("+");
}
