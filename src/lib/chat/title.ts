/** Derives a short conversation title from the first user message. */
export function deriveTitle(input: string, max = 48): string {
  const firstLine = input
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean);
  const cleaned = (firstLine ?? "").replace(/[`*_#>~[\]]/g, "").replace(/\s+/g, " ").trim();
  if (!cleaned) return "New chat";
  if (cleaned.length <= max) return cleaned;
  const cut = cleaned.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  const base = lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut;
  return `${base.trimEnd()}…`;
}
