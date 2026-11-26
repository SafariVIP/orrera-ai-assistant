"use client";

import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useCallback, useSyncExternalStore } from "react";
import { MessageSquare } from "@/components/icons";
import { useShellData } from "@/components/shell/shell-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { BRAND } from "@/config/brand";
import { OPTIMISTIC_HOME, optimisticConversation } from "@/lib/chat/active";
import { backendFor } from "@/lib/chat/backend";
import { resolveChatContext } from "@/lib/chat/context";
import { draftStore, type Draft } from "@/lib/chat/draft";
import { getWorkspace } from "@/lib/chat/prompts";
import { conversationHref } from "@/lib/chat/route-utils";
import { chatStore } from "@/lib/chat/store";
import { useActiveConversation } from "@/lib/chat/use-active-conversation";
import { useChatStore } from "@/lib/chat/use-chat-store";
import { instructionsPref, languagePref, modelPref, webSearchPref } from "@/lib/prefs";
import { usePref } from "@/lib/use-pref";
import { cn } from "@/lib/utils";
import { Composer, type ComposerChip, type ComposerSendPayload } from "./composer";
import { HomeExtras } from "./home-extras";
import { HomeHero } from "./home-hero";
import { Thread, ThreadSkeleton } from "./thread";

const EMPTY_DRAFT: Draft = { text: "", nonce: 0 };
const EASE_OUT: [number, number, number, number] = [0.16, 1, 0.3, 1];

function MissingConversation() {
  const router = useRouter();
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
      <span className="flex size-12 items-center justify-center rounded-2xl border bg-card text-muted-foreground shadow-sm">
        <MessageSquare className="size-5" />
      </span>
      <div className="space-y-1">
        <h1 className="font-display text-3xl tracking-tight">Conversation not found</h1>
        <p className="mx-auto max-w-sm text-pretty text-sm text-muted-foreground">
          It may have been deleted, or it was created in another browser. Conversations are stored in this browser for now.
        </p>
      </div>
      <Button
        onClick={() => {
          optimisticConversation.set(OPTIMISTIC_HOME);
          router.push("/");
        }}
      >
        Start a new chat
      </Button>
    </div>
  );
}

/**
 * Home and conversations are one persistent surface. The composer is a single
 * element that glides from the middle of the page (home) to the bottom (chat)
 * when the first message is sent, so the transition never remounts or flickers.
 */
export function ChatSurface() {
  const { id, conversation, ready, isHome } = useActiveConversation();
  const { models, status } = useShellData();
  const draft = useSyncExternalStore(draftStore.subscribe, draftStore.get, () => EMPTY_DRAFT);
  const projects = useChatStore((s) => s.projects);
  const modelChoice = usePref(modelPref);
  const customInstructions = usePref(instructionsPref);
  const language = usePref(languagePref);
  const webSearch = usePref(webSearchPref);

  const knownModel = (candidate: string | undefined) => (candidate && models.some((m) => m.id === candidate) ? candidate : undefined);
  const selectedModel = knownModel(conversation?.model) ?? knownModel(modelChoice) ?? models[0]?.id ?? "";

  const streaming = conversation?.messages.some((m) => m.status === "streaming") ?? false;
  const missing = id !== null && ready && !conversation;

  const send = useCallback(
      ({ text, attachments, webSearch: searchEnabled }: ComposerSendPayload): boolean => {
      const context = resolveChatContext({ conversation, draft, projects, customInstructions, language });
      const outcome = chatStore.send({
        conversationId: conversation?.id,
        text,
        attachments,
        webSearch: searchEnabled,
        model: selectedModel || undefined,
        systemInstruction: context.systemInstruction,
        projectId: context.projectId,
        workspaceId: context.workspaceId,
        ...backendFor(status),
      });
      if (!outcome.ok) {
        if (outcome.reason === "too_long") toast("That message is too long to send.", "error");
        return false;
      }
      if (!conversation) {
        // First message: switch the surface now, then reflect it in the URL without a server round trip.
        optimisticConversation.set(outcome.conversationId);
        window.history.pushState(null, "", conversationHref(outcome.conversationId));
        draftStore.reset();
      }
      return true;
    },
    [conversation, draft, projects, customInstructions, language, selectedModel, status],
  );

  const retry = useCallback(() => {
    if (!conversation) return;
    const context = resolveChatContext({ conversation, draft, projects, customInstructions, language });
    chatStore.regenerate(conversation.id, {
      model: selectedModel || undefined,
      systemInstruction: context.systemInstruction,
      webSearch: conversation.messages.at(-1)?.webSearch ?? webSearch,
      ...backendFor(status),
    });
  }, [conversation, draft, projects, customInstructions, language, selectedModel, status, webSearch]);

  const stop = useCallback(() => {
    if (conversation) chatStore.stop(conversation.id);
  }, [conversation]);

  const changeModel = useCallback(
    (modelId: string) => {
      modelPref.set(modelId);
      if (conversation) chatStore.setConversationModel(conversation.id, modelId);
    },
    [conversation],
  );

  const chips: ComposerChip[] = [];
  if (isHome) {
    const workspace = getWorkspace(draft.workspaceId);
    if (workspace) chips.push({ id: "workspace", kind: "workspace", label: workspace.name, onRemove: () => draftStore.clear("workspace") });
    const project = draft.projectId ? projects.find((p) => p.id === draft.projectId) : undefined;
    if (project) chips.push({ id: "project", kind: "project", label: project.name, onRemove: () => draftStore.clear("project") });
  }

  const footnote =
    status.preview && !status.supabase ? (
      <span className="inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
        <Badge variant="amber">{status.localChat ? "Local chat" : "Preview mode"}</Badge>
        <span>
          {status.localChat
            ? "Replies use Orrera Cascade v1. Conversations stay in this browser."
            : status.gemini
              ? "Replies are off in preview mode."
              : "Add an AI provider key to .env.local to enable replies."}
        </span>
      </span>
    ) : (
      `${BRAND.name} can make mistakes. Check important information.`
    );

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <AnimatePresence mode="popLayout">
        {isHome ? (
          <motion.div
            key="hero"
            className="flex min-h-0 flex-[0.9] flex-col justify-end"
            exit={{ opacity: 0, y: -18, transition: { duration: 0.2 } }}
          >
            <HomeHero />
          </motion.div>
        ) : !ready ? (
          <motion.div key="loading" className="flex min-h-0 flex-1 flex-col" exit={{ opacity: 0, transition: { duration: 0.12 } }}>
            <ThreadSkeleton />
          </motion.div>
        ) : conversation ? (
          <motion.div
            key={`thread-${conversation.id}`}
            className="flex min-h-0 flex-1 flex-col"
            exit={{ opacity: 0, transition: { duration: 0.14 } }}
          >
            <Thread conversation={conversation} onRetry={retry} />
          </motion.div>
        ) : (
          <motion.div key="missing" className="flex min-h-0 flex-1 flex-col">
            <MissingConversation />
          </motion.div>
        )}
      </AnimatePresence>

      {missing ? null : (
        <motion.div
          layout="position"
          transition={{ type: "spring", stiffness: 260, damping: 32, mass: 0.9 }}
          className={cn(
            "relative z-10 shrink-0 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6",
            !isHome && "before:pointer-events-none before:absolute before:inset-x-0 before:-top-7 before:h-7 before:bg-linear-to-t before:from-background before:to-transparent",
          )}
        >
          <div className="mx-auto w-full max-w-3xl">
            <Composer
              variant={isHome ? "home" : "chat"}
              streaming={streaming}
              onSend={send}
              onStop={stop}
              models={models}
              selectedModel={selectedModel}
              onModelChange={changeModel}
              projectId={conversation?.projectId ?? (isHome ? draft.projectId : undefined)}
              chips={chips}
              footnote={footnote}
            />
          </div>
        </motion.div>
      )}

      <AnimatePresence>
        {isHome ? (
          <motion.div
            key="extras"
            className="flex min-h-0 flex-[1.1] flex-col overflow-hidden"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.5, delay: 0.2, ease: EASE_OUT } }}
            exit={{ opacity: 0, y: 10, transition: { duration: 0.15 } }}
          >
            <HomeExtras />
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
