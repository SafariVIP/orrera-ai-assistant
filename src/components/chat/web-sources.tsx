import { ExternalLink, Globe } from "@/components/icons";
import type { WebSource } from "@/lib/web/types";
import { useEffect, useState } from "react";
import { parseSuggestionLinks, type SuggestionLink } from "@/lib/web/suggestion-links";

export function WebSources({
  sources,
  retrievedAt,
  queries = [],
  suggestions,
}: {
  sources: WebSource[];
  retrievedAt?: string;
  queries?: string[];
  suggestions?: string;
}) {
  const [safeSuggestions, setSafeSuggestions] = useState<SuggestionLink[]>([]);
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      setSafeSuggestions(suggestions ? parseSuggestionLinks(suggestions) : []);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [suggestions]);
  const retrievedLabel = retrievedAt && Number.isFinite(Date.parse(retrievedAt))
    ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(retrievedAt))
    : null;
  return (
    <section className="mt-4 space-y-3" aria-label="Web research sources">
      {safeSuggestions.length ? (
        <div
          aria-label="Google Search suggestions"
          className="flex flex-wrap gap-2 rounded-xl border bg-white p-3"
        >
          {safeSuggestions.map(({ label, url }) => (
            <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="rounded-full border px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
              {label}
            </a>
          ))}
        </div>
      ) : null}
      {queries.length ? (
        <p className="text-xs leading-relaxed text-muted-foreground">
          Searched: {queries.slice(0, 5).join(" · ")}
        </p>
      ) : null}
      {sources.length ? (
        <>
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <Globe className="size-3.5" /> Sources
            <span aria-hidden="true">·</span>
            <span>Retrieved {retrievedLabel ?? "just now"}</span>
          </div>
          <ol className="grid gap-2 sm:grid-cols-2">
            {sources.map((source) => (
              <li key={`${source.id}-${source.url}`}>
                <a
                  href={source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex min-w-0 items-start gap-3 rounded-xl border bg-card/75 p-3 transition-colors hover:bg-accent/55 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40"
                >
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-jade-fill/10 text-xs font-semibold text-jade">{source.id}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block line-clamp-2 text-sm font-medium leading-snug text-foreground">{source.title}</span>
                    <span className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                      <span className="truncate">{source.domain}</span><ExternalLink className="size-3 shrink-0 opacity-60 group-hover:opacity-100" />
                    </span>
                  </span>
                </a>
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </section>
  );
}
