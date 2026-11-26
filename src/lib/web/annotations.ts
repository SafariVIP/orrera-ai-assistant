import type { Interactions } from "@google/genai";
import { normalizeWebSources, type WebSource } from "./types";

export function citationText(text: string, citations: Interactions.URLCitation[], sources: WebSource[]) {
  const sourceIds = new Map(sources.map((source) => [source.url, source.id]));
  const byIndex = new Map<number, Set<number>>();
  for (const citation of citations) {
    const byteIndex = citation.end_index;
    const sourceId = citation.url ? sourceIds.get(canonicalUrl(citation.url)) : undefined;
    if (typeof byteIndex !== "number" || byteIndex < 0 || sourceId === undefined) continue;
    const charIndex = Buffer.from(text, "utf8").subarray(0, byteIndex).toString("utf8").length;
    const ids = byIndex.get(charIndex) ?? new Set<number>();
    ids.add(sourceId);
    byIndex.set(charIndex, ids);
  }

  let answer = text;
  for (const [index, ids] of [...byIndex.entries()].sort((a, b) => b[0] - a[0])) {
    const refs = [...ids].map((id) => {
      const source = sources.find((item) => item.id === id);
      return source ? `[${id}](${source.url})` : "";
    }).filter(Boolean).join(" ");
    if (refs) answer = `${answer.slice(0, index)} ${refs}${answer.slice(index)}`;
  }
  if (byIndex.size === 0 && sources.length) {
    answer = `${answer.trim()}\n\nSources: ${sources.map((source) => `[${source.id}](${source.url})`).join(" · ")}`;
  }

  // Model-written links are not provider citations. Only URLs copied from
  // actual URL citation annotations remain clickable in the answer.
  const trusted = new Map(sources.map((source) => [source.url, `ORRERY_GROUNDING_SOURCE_${source.id}`]));
  for (const [url, token] of trusted) answer = answer.replaceAll(url, token);
  answer = answer.replace(/\[([^\]]{1,200})\]\(https?:\/\/[^\s)]+\)/gi, "$1").replace(/https?:\/\/[^\s)]+/gi, "");
  for (const [url, token] of trusted) answer = answer.replaceAll(token, url);
  return answer;
}

export function sourcesFromCitations(citations: Interactions.URLCitation[]): WebSource[] {
  return normalizeWebSources(citations.flatMap((citation) => citation.url
    ? [{ url: citation.url, title: citation.title ?? "" }]
    : []));
}

function canonicalUrl(url: string) {
  try {
    return new URL(url).href;
  } catch {
    return "";
  }
}
