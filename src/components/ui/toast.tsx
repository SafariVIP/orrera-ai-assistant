"use client";

import { AnimatePresence, motion } from "motion/react";
import { useSyncExternalStore } from "react";
import { CircleAlert, CircleCheck } from "@/components/icons";
import { cn } from "@/lib/utils";

type Tone = "default" | "success" | "error";
type ToastItem = { id: number; message: string; tone: Tone };

const EMPTY: ToastItem[] = [];
let items: ToastItem[] = EMPTY;
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => {
  for (const l of listeners) l();
};

/** Brief confirmation ("Copied"). For results the screen already shows, do not toast. */
export function toast(message: string, tone: Tone = "default") {
  const id = nextId++;
  items = [...items, { id, message, tone }].slice(-3);
  emit();
  window.setTimeout(() => {
    items = items.filter((t) => t.id !== id);
    if (items.length === 0) items = EMPTY;
    emit();
  }, 3000);
}

export function ToastViewport() {
  const list = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    () => items,
    () => EMPTY,
  );
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+3.75rem)] z-[80] flex flex-col items-center gap-2 px-4"
    >
      <AnimatePresence initial={false}>
        {list.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: -12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 500, damping: 36 }}
            className={cn(
              "pointer-events-auto flex max-w-[min(26rem,calc(100vw-2rem))] items-center gap-2 rounded-full border bg-popover py-2 pl-3 pr-4 text-sm font-medium shadow-pop",
              t.tone === "error" && "text-destructive",
            )}
          >
            {t.tone === "success" ? <CircleCheck className="size-4 text-success" /> : null}
            {t.tone === "error" ? <CircleAlert className="size-4" /> : null}
            <span className="min-w-0 truncate">{t.message}</span>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
