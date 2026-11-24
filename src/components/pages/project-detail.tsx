"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useMemo, useState } from "react";
import { ArrowRight, Check, Folder, MessageSquare, Pencil, SquarePen } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { OPTIMISTIC_HOME, optimisticConversation } from "@/lib/chat/active";
import { draftStore } from "@/lib/chat/draft";
import { conversationHref } from "@/lib/chat/route-utils";
import { chatStore } from "@/lib/chat/store";
import { useChatStore } from "@/lib/chat/use-chat-store";
import { formatRelative } from "@/lib/time";
import { cn } from "@/lib/utils";
import { EmptyState, PageShell } from "./page-shell";
import { PROJECT_COLOR_CLASS } from "./project-color";
import { ProjectDialog, PROJECT_INSTRUCTIONS_MAX } from "./project-dialog";

export function ProjectDetail({ id }: { id: string }) {
  const router = useRouter();
  const instructionsId = useId();
  const ready = useChatStore((s) => s.ready);
  const project = useChatStore((s) => s.projects.find((p) => p.id === id));
  const conversations = useChatStore((s) => s.conversations);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<{ projectId: string; text: string } | null>(null);

  const chats = useMemo(
    () => conversations.filter((c) => c.projectId === id).sort((a, b) => b.updatedAt - a.updatedAt),
    [conversations, id],
  );

  if (!ready) {
    return (
      <PageShell title="Project">
        <Skeleton className="h-40 rounded-3xl" />
      </PageShell>
    );
  }

  if (!project) {
    return (
      <PageShell title="Project not found">
        <EmptyState
          icon={Folder}
          title="This project isn't in this browser"
          description="It may have been deleted, or it was created elsewhere. Projects are stored in this browser for now."
          action={
            <Button asChild>
              <Link href="/projects">Back to projects</Link>
            </Button>
          }
        />
      </PageShell>
    );
  }

  const text = draft && draft.projectId === project.id ? draft.text : project.instructions;
  const dirty = text !== project.instructions;

  const startChat = () => {
    optimisticConversation.set(OPTIMISTIC_HOME);
    draftStore.seed({ projectId: project.id });
    router.push("/");
  };

  return (
    <PageShell
      title={project.name}
      description={project.description || undefined}
      actions={
        <>
          <Button variant="outline" onClick={() => setEditing(true)}>
            <Pencil /> Edit
          </Button>
          <Button onClick={startChat}>
            <SquarePen /> New chat
          </Button>
        </>
      }
    >
      <p className="-mt-3 mb-6 flex items-center gap-2 text-xs text-muted-foreground sm:-mt-5">
        <Link href="/projects" className="underline underline-offset-4 hover:text-foreground">
          Projects
        </Link>
        <span aria-hidden="true">/</span>
        <span aria-hidden="true" className={cn("size-2 rounded-full", PROJECT_COLOR_CLASS[project.color])} />
        <span className="truncate">{project.name}</span>
        {project.sample ? <Badge variant="amber">Sample</Badge> : null}
      </p>

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <section aria-labelledby="project-chats">
          <h2 id="project-chats" className="mb-3 text-sm font-medium text-muted-foreground">
            Chats in this project
          </h2>
          {chats.length === 0 ? (
            <EmptyState
              icon={MessageSquare}
              title="No chats yet"
              description="Start a chat from here and it will follow this project's instructions."
              action={
                <Button onClick={startChat}>
                  <SquarePen /> Start a chat
                </Button>
              }
            />
          ) : (
            <ul className="divide-y overflow-hidden rounded-3xl border bg-card/70">
              {chats.map((chat) => {
                const last = chat.messages[chat.messages.length - 1];
                return (
                  <li key={chat.id}>
                    <Link
                      href={conversationHref(chat.id)}
                      onClick={() => optimisticConversation.set(chat.id)}
                      className="group flex items-center gap-3 px-4 py-3.5 outline-none transition-colors hover:bg-accent/50 focus-visible:bg-accent/50"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{chat.title}</span>
                        <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                          {last?.text.replace(/\s+/g, " ").slice(0, 110) || "No messages"}
                        </span>
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground">{formatRelative(chat.updatedAt)}</span>
                      <ArrowRight className="size-4 shrink-0 text-muted-foreground transition-transform motion-safe:group-hover:translate-x-0.5" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section aria-labelledby="project-instructions" className="space-y-2">
          <h2 id="project-instructions" className="text-sm font-medium text-muted-foreground">
            Instructions
          </h2>
          <label htmlFor={instructionsId} className="sr-only">
            Project instructions
          </label>
          <Textarea
            id={instructionsId}
            rows={9}
            value={text}
            maxLength={PROJECT_INSTRUCTIONS_MAX}
            placeholder="How should the assistant behave in this project?"
            onChange={(e) => setDraft({ projectId: project.id, text: e.target.value })}
            className="bg-card/70"
          />
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">Sent with every chat started here.</p>
            <Button
              size="sm"
              variant={dirty ? "default" : "outline"}
              disabled={!dirty}
              onClick={() => {
                chatStore.updateProject(project.id, { instructions: text });
                setDraft(null);
                toast("Instructions saved", "success");
              }}
            >
              {dirty ? "Save" : (
                <>
                  <Check /> Saved
                </>
              )}
            </Button>
          </div>
        </section>
      </div>

      <ProjectDialog open={editing} project={project} onClose={() => setEditing(false)} />
    </PageShell>
  );
}
