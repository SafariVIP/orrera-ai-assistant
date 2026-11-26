"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Bookmark, Check, Code, Copy, Download, File, FileText, ImageIcon, Library, LoaderCircle, MessageSquare, RefreshCw, Trash2 } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { Tooltip } from "@/components/ui/tooltip";
import { useShellData } from "@/components/shell/shell-context";
import { optimisticConversation } from "@/lib/chat/active";
import { conversationHref } from "@/lib/chat/route-utils";
import { markdownToPlain } from "@/lib/chat/plain";
import { chatStore } from "@/lib/chat/store";
import type { SavedItem } from "@/lib/chat/types";
import { useChatStore } from "@/lib/chat/use-chat-store";
import { formatRelative } from "@/lib/time";
import { formatBytes } from "@/lib/utils";
import { deleteFile } from "@/lib/files/upload";
import type { LibraryFile } from "@/lib/files/library";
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

function FileCard({ file, projectName, onDelete }: { file: LibraryFile; projectName?: string; onDelete: (file: LibraryFile) => void }) {
  const Icon = file.type.startsWith("image/") ? ImageIcon : file.type === "application/pdf" || file.type.startsWith("text/") ? FileText : File;
  return (
    <li className="flex min-w-0 items-center gap-3 rounded-2xl border bg-card/70 p-3 shadow-sm">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground"><Icon className="size-4" /></span>
      <div className="min-w-0 flex-1">
        <a href={`/api/files/${encodeURIComponent(file.id)}/download`} target="_blank" rel="noreferrer" className="block truncate text-sm font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50" title={`Preview ${file.name}`}>{file.name}</a>
        <p className="mt-0.5 truncate text-xs text-muted-foreground">{formatBytes(file.size)}{projectName ? ` · ${projectName}` : " · Private file"}</p>
      </div>
      <Tooltip label={`Download ${file.name}`}>
        <Button variant="ghost" size="icon-sm" asChild aria-label={`Download ${file.name}`}>
          <a href={`/api/files/${encodeURIComponent(file.id)}/download?download=1`}><Download /></a>
        </Button>
      </Tooltip>
      <Tooltip label={`Delete ${file.name}`}>
        <Button variant="ghost" size="icon-sm" aria-label={`Delete ${file.name}`} onClick={() => onDelete(file)}><Trash2 /></Button>
      </Tooltip>
    </li>
  );
}

export function LibraryPage() {
  const { user, status } = useShellData();
  const ready = useChatStore((s) => s.ready);
  const saved = useChatStore((s) => s.saved);
  const projects = useChatStore((s) => s.projects);
  const conversations = useChatStore((s) => s.conversations);
  const [filter, setFilter] = useState<Filter>("all");
  const [files, setFiles] = useState<LibraryFile[]>([]);
  const [filesLoading, setFilesLoading] = useState(false);
  const [filesError, setFilesError] = useState<string | null>(null);
  const [deletingFile, setDeletingFile] = useState<LibraryFile | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const loadFiles = useCallback(async () => {
    if (!user.id || user.preview || !status.supabase) return;
    setFilesLoading(true);
    setFilesError(null);
    try {
      const response = await fetch("/api/files", { cache: "no-store" });
      const data = await response.json() as { files?: LibraryFile[]; error?: { message?: string } };
      if (!response.ok) throw new Error(data.error?.message ?? "Your files couldn't be loaded.");
      setFiles(data.files ?? []);
    } catch (error) {
      setFilesError(error instanceof Error ? error.message : "Your files couldn't be loaded.");
    } finally {
      setFilesLoading(false);
    }
  }, [status.supabase, user.id, user.preview]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadFiles(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadFiles]);

  const confirmDelete = async () => {
    if (!deletingFile) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await deleteFile(deletingFile.id);
      setFiles((current) => current.filter((file) => file.id !== deletingFile.id));
      setDeletingFile(null);
      toast("File deleted from your Library");
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : "The file couldn't be deleted.");
    } finally {
      setDeleteBusy(false);
    }
  };

  const conversationIds = useMemo(() => new Set(conversations.map((c) => c.id)), [conversations]);
  const items = useMemo(() => saved.filter((s) => filter === "all" || s.kind === filter), [saved, filter]);

  return (
    <PageShell
      title="Library"
      description="Your saved responses, code, and private files, ready to revisit."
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
      <section aria-labelledby="uploaded-files-heading" className="mb-10">
        <div className="mb-3 flex items-center gap-2">
          <h2 id="uploaded-files-heading" className="font-display text-2xl tracking-tight">Uploaded files</h2>
          <span className="text-xs text-muted-foreground">Private to your account</span>
          <div className="flex-1" />
          <Tooltip label="Refresh files">
            <Button variant="ghost" size="icon-sm" aria-label="Refresh files" disabled={filesLoading} onClick={() => void loadFiles()}>
              {filesLoading ? <LoaderCircle className="animate-spin" /> : <RefreshCw />}
            </Button>
          </Tooltip>
        </div>
        {!user.id || user.preview || !status.supabase ? (
          <div className="rounded-2xl border border-dashed bg-card/40 px-5 py-6 text-sm text-muted-foreground">Sign in with Supabase to upload and manage private files.</div>
        ) : filesError ? (
          <div role="alert" className="rounded-2xl border border-destructive/30 bg-destructive/5 px-5 py-4 text-sm text-destructive">{filesError}</div>
        ) : filesLoading && files.length === 0 ? (
          <div className="grid gap-3 sm:grid-cols-2" aria-hidden="true"><Skeleton className="h-16 rounded-2xl" /><Skeleton className="h-16 rounded-2xl" /></div>
        ) : files.length === 0 ? (
          <div className="rounded-2xl border border-dashed bg-card/40 px-5 py-6 text-sm text-muted-foreground">Files you attach in chat will appear here.</div>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {files.map((file) => <FileCard key={file.id} file={file} projectName={projects.find((project) => project.id === file.projectId)?.name} onDelete={setDeletingFile} />)}
          </ul>
        )}
      </section>

      <div className="mb-3 flex items-center gap-2"><h2 className="font-display text-2xl tracking-tight">Saved items</h2></div>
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
      <Modal open={Boolean(deletingFile)} onOpenChange={(open) => { if (!open && !deleteBusy) { setDeletingFile(null); setDeleteError(null); } }} title="Delete this file?" description={deletingFile ? `${deletingFile.name} will be removed from your private Library.` : undefined} footer={<><Button variant="outline" disabled={deleteBusy} onClick={() => setDeletingFile(null)}>Cancel</Button><Button variant="destructive" disabled={deleteBusy} onClick={() => void confirmDelete()}>{deleteBusy ? <LoaderCircle className="animate-spin" /> : <Trash2 />} Delete file</Button></>}>
        {deleteError ? <p role="alert" className="text-sm text-destructive">{deleteError}</p> : null}
      </Modal>
    </PageShell>
  );
}
