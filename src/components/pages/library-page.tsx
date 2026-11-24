"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Bookmark, Check, Code, Copy, FileText, Library, MessageSquare, Trash2 } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { Tooltip } from "@/components/ui/tooltip";
import { optimisticConversation } from "@/lib/chat/active";
import { conversationHref } from "@/lib/chat/route-utils";
import { markdownToPlain } from "@/lib/chat/plain";
import { chatStore } from "@/lib/chat/store";
import type { SavedItem } from "@/lib/chat/types";
import { useChatStore } from "@/lib/chat/use-chat-store";
import { formatRelative } from "@/lib/time";
import { useCopy } from "@/lib/ui/use-copy";
import { EmptyState, PageShell } from "./page-shell";

type Filter = "all" | "response" | "code";

function SavedCard({ item, hasConversation }: { item: SavedItem; hasConversation: boolean }) {
  const { copied, copy } = useCopy();
  const isCode = item.kind === "code";
  return (
    <li className="flex min-w-0 flex-col rounded-3xl border bg-card/70 p-4 shadow-sm transition-shadow hover:shadow-surface">
      <div className="mb-3 flex items-start gap-2">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
          {isCode ? <Code className="size-4" /> : <FileText className="size-4" />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-medium">{item.title}</h2>
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span>{isCode ? (item.language ?? "text").toUpperCase() : "Response"}</span>
            <span aria-hidden="true">·</span>
            <span>{formatRelative(item.createdAt)}</span>
            {item.sample ? <Badge variant="amber">Sample</Badge> : null}
          </p>
        </div>
      </div>
      <pre
        className={
          isCode
            ? "max-h-40 flex-1 overflow-hidden whitespace-pre-wrap break-words rounded-2xl border bg-code p-3 font-mono text-[12px] leading-5 text-muted-foreground"
            : "max-h-40 flex-1 overflow-hidden whitespace-pre-wrap break-words rounded-2xl bg-surface p-3 font-sans text-[13px] leading-5 text-muted-foreground"
        }
      >
        {isCode ? item.content.slice(0, 600) : markdownToPlain(item.content, 320)}
      </pre>
      <div className="mt-3 flex items-center gap-1">
        <Button
          variant="ghost"
          size="sm"
          onClick={async () => {
            if (!(await copy(item.content))) toast("Couldn't copy to the clipboard", "error");
          }}
        >
          {copied ? <Check className="text-success" /> : <Copy />}
          {copied ? "Copied" : "Copy"}
        </Button>
        {hasConversation && item.conversationId ? (
          <Button variant="ghost" size="sm" asChild>
            <Link href={conversationHref(item.conversationId)} onClick={() => item.conversationId && optimisticConversation.set(item.conversationId)}>
              <MessageSquare /> Open chat
            </Link>
          </Button>
        ) : null}
        <div className="flex-1" />
        <Tooltip label="Remove from library">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Remove ${item.title} from library`}
            onClick={() => {
              chatStore.removeSaved(item.id);
              toast("Removed from your library");
            }}
          >
            <Trash2 />
          </Button>
        </Tooltip>
      </div>
    </li>
  );
}

export function LibraryPage() {
  const ready = useChatStore((s) => s.ready);
  const saved = useChatStore((s) => s.saved);
  const conversations = useChatStore((s) => s.conversations);
  const [filter, setFilter] = useState<Filter>("all");

  const conversationIds = useMemo(() => new Set(conversations.map((c) => c.id)), [conversations]);
  const items = useMemo(() => saved.filter((s) => filter === "all" || s.kind === filter), [saved, filter]);

  return (
    <PageShell
      title="Library"
      description="Responses and code you saved from your chats, ready to copy or revisit."
      actions={
        <Segmented<Filter>
          label="Filter saved items"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: "All" },
            { value: "response", label: "Responses" },
            { value: "code", label: "Code" },
          ]}
        />
      }
    >
      {!ready ? (
        <div className="grid gap-3 sm:grid-cols-2" aria-hidden="true">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-60 rounded-3xl" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={saved.length === 0 ? Library : Bookmark}
          title={saved.length === 0 ? "Nothing saved yet" : "Nothing in this filter"}
          description={
            saved.length === 0
              ? "Use the bookmark button under any response, or on a code block, to keep it here."
              : "Switch the filter to see your other saved items."
          }
        />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {items.map((item) => (
            <SavedCard key={item.id} item={item} hasConversation={item.conversationId ? conversationIds.has(item.conversationId) : false} />
          ))}
        </ul>
      )}
      <p className="mt-8 text-xs text-muted-foreground">Uploaded files will appear here once file uploads are connected.</p>
    </PageShell>
  );
}
