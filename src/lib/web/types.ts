import { z } from "zod";

export const webSourceSchema = z.object({
  id: z.number().int().positive().max(50),
  title: z.string().min(1).max(500),
  url: z.string().url().max(2_000).refine((value) => {
    try {
      return ["http:", "https:"].includes(new URL(value).protocol);
    } catch {
      return false;
    }
  }),
  domain: z.string().min(1).max(253),
}).strict();

export type WebSource = z.infer<typeof webSourceSchema>;

/** Drops non-web URLs and uses the hostname derived from the real URL. */
export function normalizeWebSources(input: unknown, max = 20): WebSource[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const sources: WebSource[] = [];
  for (const item of input) {
    if (typeof item !== "object" || item === null) continue;
    const value = item as Record<string, unknown>;
    if (typeof value.url !== "string" || typeof value.title !== "string") continue;
    try {
      const parsed = new URL(value.url);
      if (!["http:", "https:"].includes(parsed.protocol) || seen.has(parsed.href)) continue;
      seen.add(parsed.href);
      sources.push({ id: sources.length + 1, title: value.title.trim().slice(0, 500) || parsed.hostname, url: parsed.href.slice(0, 2_000), domain: parsed.hostname.slice(0, 253) });
      if (sources.length >= max) break;
    } catch {
      // Grounding metadata may include non-web chunks. Only real HTTP(S) URLs are shown.
    }
  }
  return sources;
}

export function formatCitationLinks(text: string, sources: WebSource[]): string {
  const byId = new Map(sources.map((source) => [source.id, source]));
  return text.replace(/\[(\d{1,2})\](?!\()/g, (match, id: string) => {
    const source = byId.get(Number(id));
    return source ? `[${id}](${source.url})` : match;
  });
}
