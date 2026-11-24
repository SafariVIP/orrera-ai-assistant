"use client";

import { AnimatePresence, motion } from "motion/react";
import { ArrowUp, ChevronDown, File, FileText, Globe, ImageIcon, Mic, MicOff, Sparkles, Square, X } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Menu, MenuLabel, MenuRadioGroup, MenuRadioItem } from "@/components/ui/menu";
import { Tooltip } from "@/components/ui/tooltip";
import { CAPABILITIES } from "@/config/capabilities";
import type { ModelChoice } from "@/lib/chat/types";
import type { useDictation } from "@/lib/ui/use-dictation";
import { cn, formatBytes } from "@/lib/utils";

export const pill =
  "inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-transparent px-3 text-[13px] font-medium text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/40 data-[state=open]:bg-accent data-[state=open]:text-foreground sm:h-8";

export type PendingFile = { id: string; file: File; previewUrl: string | null };

export function ModelPicker({ models, value, onChange }: { models: ModelChoice[]; value: string; onChange: (id: string) => void }) {
  const current = models.find((m) => m.id === value) ?? models[0];
  return (
    <Menu
      align="start"
      side="top"
      className="w-72"
      trigger={
        <button type="button" className={cn(pill, "border-border")} aria-label={`Model: ${current?.label ?? "default"}. Change model`}>
          <Sparkles className="size-3.5 text-jade" />
          <span className="max-w-[7.5rem] truncate">{current?.label ?? "Model"}</span>
          <ChevronDown className="size-3.5 opacity-60" />
        </button>
      }
    >
      <MenuLabel>Model</MenuLabel>
      <MenuRadioGroup value={current?.id ?? ""} onValueChange={onChange}>
        {models.map((m) => (
          <MenuRadioItem key={m.id} value={m.id} description={m.description}>
            {m.label}
          </MenuRadioItem>
        ))}
      </MenuRadioGroup>
    </Menu>
  );
}

export function SearchToggle({ active, onToggle }: { active: boolean; onToggle: () => void }) {
  return (
    <Tooltip label={CAPABILITIES.webSearch ? "Search the web" : "Search the web (not connected yet)"}>
      <button
        type="button"
        aria-pressed={active}
        aria-label="Web search"
        onClick={onToggle}
        className={cn(pill, "border-border", active && "border-jade-fill/50 bg-jade-fill/15 text-jade hover:bg-jade-fill/20 hover:text-jade")}
      >
        <Globe className="size-4" />
        <span className="hidden sm:inline">Search</span>
      </button>
    </Tooltip>
  );
}

function WaveBars() {
  return (
    <span className="flex h-4 items-center gap-[2.5px]" aria-hidden="true">
      {[0, 1, 2, 3].map((i) => (
        <span
          key={i}
          className="inline-block h-4 w-[2.5px] rounded-full bg-current"
          style={{ animation: "bar-wave 0.9s ease-in-out infinite", animationDelay: `${i * 0.12}s` }}
        />
      ))}
    </span>
  );
}

export function VoiceButton({ dictation }: { dictation: ReturnType<typeof useDictation> }) {
  const { supported, listening, toggle, error } = dictation;
  const label = !supported ? "Voice input isn't supported in this browser" : listening ? "Stop dictation" : "Dictate with your voice";
  return (
    <Tooltip label={label}>
      <span className="inline-flex">
        <Button
          variant="ghost"
          size="icon-sm"
          disabled={!supported}
          aria-pressed={listening}
          aria-label={label}
          onClick={toggle}
          className={cn(listening && "bg-jade-fill/15 text-jade hover:bg-jade-fill/20 hover:text-jade")}
        >
          {listening ? <WaveBars /> : error ? <MicOff /> : <Mic />}
        </Button>
      </span>
    </Tooltip>
  );
}

export function SendButton({ mode, disabled, onClick }: { mode: "send" | "stop"; disabled: boolean; onClick: () => void }) {
  const inactive = mode === "send" && disabled;
  return (
    <motion.button
      type="button"
      onClick={onClick}
      disabled={inactive}
      aria-label={mode === "stop" ? "Stop generating" : "Send message"}
      whileTap={{ scale: 0.9 }}
      whileHover={inactive ? undefined : { scale: 1.06 }}
      transition={{ type: "spring", stiffness: 520, damping: 28 }}
      className={cn(
        "relative inline-flex size-11 shrink-0 items-center justify-center rounded-full outline-none transition-[background-color,box-shadow,color,opacity] duration-200 focus-visible:ring-[3px] focus-visible:ring-ring/40 sm:size-10",
        mode === "stop"
          ? "bg-foreground text-background"
          : inactive
            ? "bg-muted text-muted-foreground"
            : "bg-brand shadow-[0_6px_22px_-6px_oklch(0.78_0.13_150/0.6)]",
      )}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={mode}
          className="inline-flex"
          initial={{ opacity: 0, scale: 0.5, rotate: -40 }}
          animate={{ opacity: 1, scale: 1, rotate: 0 }}
          exit={{ opacity: 0, scale: 0.5, rotate: 40 }}
          transition={{ duration: 0.14 }}
        >
          {mode === "stop" ? <Square className="size-4 fill-current" /> : <ArrowUp className="size-5" strokeWidth={2.2} />}
        </motion.span>
      </AnimatePresence>
    </motion.button>
  );
}

export function FileChip({ item, onRemove }: { item: PendingFile; onRemove: () => void }) {
  const { file, previewUrl } = item;
  const Icon = file.type.startsWith("image/") ? ImageIcon : file.type.startsWith("text/") || file.type === "application/pdf" ? FileText : File;
  return (
    <motion.li
      layout
      initial={{ opacity: 0, scale: 0.92 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.92 }}
      transition={{ duration: 0.18 }}
      className="group/chip relative flex max-w-[15rem] items-center gap-2.5 rounded-2xl border bg-surface py-1.5 pl-1.5 pr-8 text-xs"
    >
      <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-muted text-muted-foreground">
        {previewUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- local blob preview
          <img src={previewUrl} alt="" className="size-full object-cover" />
        ) : (
          <Icon className="size-4" />
        )}
      </span>
      <span className="min-w-0">
        <span className="block truncate font-medium">{file.name}</span>
        <span className="block text-muted-foreground">{formatBytes(file.size)}</span>
      </span>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${file.name}`}
        className="absolute right-1.5 top-1.5 inline-flex size-6 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        <X className="size-3.5" />
      </button>
    </motion.li>
  );
}
