"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowRight, Code, Compass, GraduationCap, Layers, PenLine, Search, Telescope, Zap, type IconComponent } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { OPTIMISTIC_HOME, optimisticConversation } from "@/lib/chat/active";
import { draftStore } from "@/lib/chat/draft";
import { WORKSPACES, WORKSPACE_CATEGORIES, type WorkspaceCategory } from "@/lib/chat/prompts";
import { cn } from "@/lib/utils";
import { EmptyState, PageShell } from "./page-shell";

const CATEGORY_ICON: Record<WorkspaceCategory, IconComponent> = {
  Writing: PenLine,
  Code: Code,
  Research: Telescope,
  Learning: GraduationCap,
  Strategy: Layers,
};

type Filter = "All" | WorkspaceCategory;
const FILTERS: Filter[] = ["All", ...WORKSPACE_CATEGORIES];

export function ExplorePage() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("All");

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return WORKSPACES.filter(
      (w) =>
        (filter === "All" || w.category === filter) &&
        (q === "" || `${w.name} ${w.description} ${w.category}`.toLowerCase().includes(q)),
    );
  }, [query, filter]);

  const use = (id: string, starter: string) => {
    optimisticConversation.set(OPTIMISTIC_HOME);
    draftStore.seed({ text: starter, workspaceId: id });
    router.push("/");
  };

  return (
    <PageShell
      title="Explore"
      description="Start from a workspace: a role for the assistant, a way of working and a first prompt."
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-jade-fill/25 bg-jade-fill/5 p-4">
        <div><p className="text-sm font-medium">Need a dedicated workspace?</p><p className="mt-1 text-xs text-muted-foreground">Open the coding studio, data analysis, writing desk, learning, math, or creative tools.</p></div>
        <Button variant="outline" size="sm" asChild><Link href="/workspaces">Browse AI workspaces <ArrowRight /></Link></Button>
      </div>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative sm:max-w-xs sm:flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            aria-label="Search workspaces"
            placeholder="Search workspaces"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-10"
          />
        </div>
        <div role="group" aria-label="Filter by category" className="scrollbar-none -mx-4 flex gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={cn(
                "inline-flex h-10 shrink-0 items-center rounded-full border px-4 text-sm font-medium outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/40 sm:h-9",
                filter === f ? "border-transparent bg-primary text-primary-foreground" : "bg-card/60 text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={Compass}
          title="No workspaces match"
          description="Try a different word, or clear the category filter."
          action={
            <Button
              variant="outline"
              onClick={() => {
                setQuery("");
                setFilter("All");
              }}
            >
              Clear filters
            </Button>
          }
        />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((workspace) => {
            const Icon = CATEGORY_ICON[workspace.category] ?? Zap;
            return (
              <li key={workspace.id} className="flex min-w-0 flex-col rounded-3xl border bg-card/70 p-5 shadow-sm transition-[box-shadow,background-color,transform] duration-200 hover:bg-card hover:shadow-surface motion-safe:hover:-translate-y-0.5">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <span className="flex size-9 items-center justify-center rounded-xl bg-muted text-jade">
                    <Icon className="size-[18px]" />
                  </span>
                  <Badge variant="outline">{workspace.category}</Badge>
                </div>
                <h2 className="text-base font-semibold tracking-tight">{workspace.name}</h2>
                <p className="mt-1 text-pretty text-sm text-muted-foreground">{workspace.description}</p>
                <details className="group mt-3 text-sm">
                  <summary className="cursor-pointer list-none rounded-md text-xs font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
                    <span className="underline-offset-4 group-open:hidden">How it behaves</span>
                    <span className="hidden underline-offset-4 group-open:inline">Hide details</span>
                  </summary>
                  <p className="mt-2 text-pretty rounded-2xl bg-surface p-3 text-xs leading-relaxed text-muted-foreground">{workspace.instruction}</p>
                </details>
                <div className="mt-auto pt-4">
                  <Button variant="outline" size="sm" className="w-full" onClick={() => use(workspace.id, workspace.starter)}>
                    Use this workspace <ArrowRight />
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </PageShell>
  );
}
