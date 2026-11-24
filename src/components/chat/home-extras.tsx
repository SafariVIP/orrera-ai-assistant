"use client";

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { Code, GraduationCap, ListChecks, PenLine, Shuffle, Sigma, Telescope, type IconComponent } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { draftStore } from "@/lib/chat/draft";
import { CAPABILITIES_LIST, SUGGESTION_POOL, type CapabilityId } from "@/lib/chat/prompts";
import { cn } from "@/lib/utils";

const ICONS: Record<CapabilityId, { icon: IconComponent; tone: "jade" | "amber" }> = {
  write: { icon: PenLine, tone: "amber" },
  analyze: { icon: Sigma, tone: "jade" },
  code: { icon: Code, tone: "jade" },
  research: { icon: Telescope, tone: "amber" },
  plan: { icon: ListChecks, tone: "jade" },
  learn: { icon: GraduationCap, tone: "amber" },
};

const PER_PAGE = 4;

export function CapabilityShortcuts() {
  return (
    <div
      role="group"
      aria-label="Capabilities"
      className="scrollbar-none -mx-3 flex w-[calc(100%+1.5rem)] gap-2 overflow-x-auto px-3 pb-1 sm:mx-0 sm:w-full sm:flex-wrap sm:justify-center sm:overflow-visible sm:px-0"
    >
      {CAPABILITIES_LIST.map((capability, i) => {
        const { icon: Icon, tone } = ICONS[capability.id];
        return (
          <motion.button
            key={capability.id}
            type="button"
            onClick={() => draftStore.setText(capability.seed)}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.25 + i * 0.04, ease: [0.16, 1, 0.3, 1] }}
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.96 }}
            className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full border bg-card/60 px-4 text-sm font-medium text-muted-foreground outline-none transition-[background-color,color,border-color,box-shadow] hover:bg-card hover:text-foreground hover:shadow-surface focus-visible:ring-[3px] focus-visible:ring-ring/40 sm:h-10"
          >
            <Icon className={cn("size-4", tone === "jade" ? "text-jade" : "text-amber")} />
            {capability.label}
          </motion.button>
        );
      })}
    </div>
  );
}

export function SuggestionCards() {
  const [page, setPage] = useState(0);
  const total = SUGGESTION_POOL.length;
  const items = Array.from({ length: PER_PAGE }, (_, i) => SUGGESTION_POOL[(page * PER_PAGE + i) % total]).flatMap((s) => (s ? [s] : []));

  return (
    <section aria-labelledby="suggestions-title" className="mt-5 w-full [@media(max-height:750px)]:hidden">
      <div className="mb-2 flex items-center justify-between px-1">
        <h2 id="suggestions-title" className="text-xs font-medium text-muted-foreground">
          Try asking
        </h2>
        <Button variant="ghost" size="sm" onClick={() => setPage((p) => p + 1)} className="-mr-2 text-muted-foreground">
          <Shuffle /> More ideas
        </Button>
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.ul
          key={page}
          className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.22 }}
        >
          {items.map((suggestion, i) => {
            const { icon: Icon, tone } = ICONS[suggestion.capability];
            return (
              <li key={suggestion.id} className={cn(i >= 3 && "hidden sm:block")}>
                <motion.button
                  type="button"
                  onClick={() => draftStore.setText(suggestion.prompt)}
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.985 }}
                  transition={{ type: "spring", stiffness: 500, damping: 32 }}
                  className="flex h-full w-full flex-col gap-1 rounded-2xl border bg-card/60 p-4 text-left outline-none transition-[background-color,border-color,box-shadow] hover:bg-card hover:shadow-surface focus-visible:ring-[3px] focus-visible:ring-ring/40"
                >
                  <span className="flex items-center gap-2 text-sm font-medium">
                    <Icon className={cn("size-4 shrink-0", tone === "jade" ? "text-jade" : "text-amber")} />
                    <span className="truncate">{suggestion.title}</span>
                  </span>
                  <span className="line-clamp-2 text-[13px] leading-snug text-muted-foreground">{suggestion.prompt.trim()}</span>
                </motion.button>
              </li>
            );
          })}
        </motion.ul>
      </AnimatePresence>
    </section>
  );
}

export function HomeExtras() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col items-center px-3 pt-5 sm:px-6 sm:pt-6">
      <CapabilityShortcuts />
      <SuggestionCards />
    </div>
  );
}
