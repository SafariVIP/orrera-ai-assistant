export type SuggestionLink = { label: string; url: string };

/** Only HTTPS links are surfaced from provider-supplied suggestion markup. */
export function normalizeSuggestionHref(value: string, base = "https://www.google.com/"): string | null {
  try {
    const url = new URL(value, base);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

/** Parse untrusted provider markup in an inert document and return plain data. */
export function parseSuggestionLinks(markup: string): SuggestionLink[] {
  if (typeof DOMParser === "undefined" || !markup) return [];
  const document = new DOMParser().parseFromString(markup, "text/html");
  const links: SuggestionLink[] = [];
  const seen = new Set<string>();
  for (const anchor of Array.from(document.querySelectorAll("a[href]"))) {
    const label = anchor.textContent?.replace(/\s+/g, " ").trim().slice(0, 240) ?? "";
    const url = normalizeSuggestionHref(anchor.getAttribute("href") ?? "");
    if (!label || !url || seen.has(url)) continue;
    seen.add(url);
    links.push({ label, url });
    if (links.length === 8) break;
  }
  return links;
}
