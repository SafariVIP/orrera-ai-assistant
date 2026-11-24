"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Ellipsis, Folder, Pencil, Plus, Trash2 } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Menu, MenuItem, MenuSeparator } from "@/components/ui/menu";
import { Modal } from "@/components/ui/modal";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { chatStore } from "@/lib/chat/store";
import type { Project } from "@/lib/chat/types";
import { useChatStore } from "@/lib/chat/use-chat-store";
import { formatRelative } from "@/lib/time";
import { useLastDefined } from "@/lib/ui/use-last-defined";
import { cn } from "@/lib/utils";
import { EmptyState, PageShell } from "./page-shell";
import { PROJECT_COLOR_CLASS } from "./project-color";
import { ProjectDialog } from "./project-dialog";

type DialogState = { kind: "create" } | { kind: "edit"; project: Project } | null;

export function ProjectsIndex() {
  const router = useRouter();
  const ready = useChatStore((s) => s.ready);
  const projects = useChatStore((s) => s.projects);
  const conversations = useChatStore((s) => s.conversations);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [deleting, setDeleting] = useState<Project | null>(null);
  const lastDeleting = useLastDefined(deleting);

  const chatCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of conversations) if (c.projectId) counts.set(c.projectId, (counts.get(c.projectId) ?? 0) + 1);
    return counts;
  }, [conversations]);

  const sorted = useMemo(() => [...projects].sort((a, b) => b.updatedAt - a.updatedAt), [projects]);

  return (
    <PageShell
      title="Projects"
      description="Keep related chats together and give them shared instructions."
      actions={
        <Button onClick={() => setDialog({ kind: "create" })}>
          <Plus /> New project
        </Button>
      }
    >
      {!ready ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-36 rounded-3xl" />
          ))}
        </div>
      ) : sorted.length === 0 ? (
        <EmptyState
          icon={Folder}
          title="No projects yet"
          description="Create one to collect related chats and set instructions the assistant follows in all of them."
          action={
            <Button onClick={() => setDialog({ kind: "create" })}>
              <Plus /> Create your first project
            </Button>
          }
        />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {sorted.map((project) => {
            const count = chatCounts.get(project.id) ?? 0;
            return (
              <li key={project.id} className="group/card relative flex min-h-36 flex-col rounded-3xl border bg-card/70 p-5 shadow-sm transition-[box-shadow,background-color,transform] duration-200 hover:bg-card hover:shadow-surface motion-safe:hover:-translate-y-0.5">
                <div className="flex items-start justify-between gap-2">
                  <span aria-hidden="true" className={cn("mt-1 size-3 shrink-0 rounded-full", PROJECT_COLOR_CLASS[project.color])} />
                  <Menu
                    trigger={
                      <button
                        type="button"
                        aria-label={`Options for ${project.name}`}
                        className="relative z-10 -mr-2 -mt-2 inline-flex size-10 items-center justify-center rounded-xl text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/40 data-[state=open]:bg-accent sm:size-9"
                      >
                        <Ellipsis className="size-4" />
                      </button>
                    }
                  >
                    <MenuItem icon={Pencil} onSelect={() => setDialog({ kind: "edit", project })}>
                      Edit
                    </MenuItem>
                    <MenuSeparator />
                    <MenuItem icon={Trash2} destructive onSelect={() => setDeleting(project)}>
                      Delete
                    </MenuItem>
                  </Menu>
                </div>
                <h2 className="mt-2 text-lg font-semibold tracking-tight">
                  <Link href={`/projects/${encodeURIComponent(project.id)}`} className="outline-none after:absolute after:inset-0 after:rounded-3xl focus-visible:after:ring-[3px] focus-visible:after:ring-ring/40">
                    {project.name}
                  </Link>
                </h2>
                <p className="mt-1 line-clamp-2 min-h-10 text-pretty text-sm text-muted-foreground">{project.description || "No description"}</p>
                <p className="mt-auto flex items-center gap-2 pt-4 text-xs text-muted-foreground">
                  <span>
                    {count} {count === 1 ? "chat" : "chats"}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{formatRelative(project.updatedAt)}</span>
                  {project.sample ? <Badge variant="amber">Sample</Badge> : null}
                </p>
              </li>
            );
          })}
        </ul>
      )}

      <ProjectDialog
        open={dialog !== null}
        project={dialog?.kind === "edit" ? dialog.project : undefined}
        onClose={() => setDialog(null)}
        onSaved={(saved) => {
          if (dialog?.kind === "create") router.push(`/projects/${encodeURIComponent(saved.id)}`);
        }}
      />

      <Modal
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title="Delete this project?"
        description={lastDeleting ? `“${lastDeleting.name}” will be removed. Its chats stay in your history.` : undefined}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (deleting) chatStore.deleteProject(deleting.id);
                setDeleting(null);
                toast("Project deleted");
              }}
            >
              Delete
            </Button>
          </>
        }
      />
    </PageShell>
  );
}
