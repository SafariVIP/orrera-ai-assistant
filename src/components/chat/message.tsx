"use client";

import { motion } from "motion/react";
import Link from "next/link";
import { memo, useEffect, useRef, useState } from "react";
import { Bookmark, BookmarkCheck, Check, CircleAlert, Copy, File, FileText, ImageIcon, RotateCcw, Square } from "@/components/icons";
import { BrandMark } from "@/components/brand/brand-mark";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { Tooltip } from "@/components/ui/tooltip";
import { describeChatError } from "@/lib/chat/error-copy";
import { responseSaveKey } from "@/lib/chat/ids";
import { chatStore } from "@/lib/chat/store";
import type { AttachmentMeta, Message } from "@/lib/chat/types";
import { useChatStore } from "@/lib/chat/use-chat-store";
import { useCopy } from "@/lib/ui/use-copy";
import { cn, formatBytes } from "@/lib/utils";
import { MarkdownContent } from "./markdown";
import { WebSources } from "./web-sources";
import { SpeechReplyControls } from "@/components/voice/speech-controls";
import { usePref } from "@/lib/use-pref";
import { voicePreferencesPref } from "@/lib/prefs";
import { speakText } from "@/lib/ui/speech-playback";
import { markdownToPlain } from "@/lib/chat/plain";

const EASE_OUT: [number, number, number, number] = [0.16, 1, 0.3, 1];
const ENTER = { duration: 0.38, ease: EASE_OUT };
const hoverOnly =
  "transition-opacity duration-200 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/msg:opacity-100 [@media(hover:hover)]:group-focus-within/msg:opacity-100";

function AttachmentChip({ file }: { file: AttachmentMeta }) {
  const Icon = file.type.startsWith("image/") ? ImageIcon : file.type.startsWith("text/") || file.type === "application/pdf" ? FileText : File;
  return (
    <Link href={`/api/files/${encodeURIComponent(file.id)}/download`} target="_blank" rel="noreferrer" className="inline-flex max-w-full items-center gap-2 rounded-xl border bg-card px-2.5 py-1.5 text-xs outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/40" aria-label={`Preview ${file.name}`}>
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 truncate font-medium">{file.name}</span>
      <span className="shrink-0 text-muted-foreground">{formatBytes(file.size)}</span>
    </Link>
  );
}

/** After this long with no text, tell the user the app is still working instead of looking frozen. */
const SLOW_REPLY_MS = 6_000;

export function ThinkingIndicator({ label = "Thinking…" }: { label?: string }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), SLOW_REPLY_MS);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <div role="status" className="flex items-center gap-2.5 py-2 text-sm text-muted-foreground">
      <span className="flex items-center gap-1" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <span key={i} className="thinking-dot" style={{ animationDelay: `${i * 0.16}s` }} />
        ))}
      </span>
      <span>{slow ? "Still working — this is taking longer than usual. Trying another model if needed…" : label}</span>
    </div>
  );
}

function Notice({ message, canRetry, onRetry }: { message: Message; canRetry: boolean; onRetry?: () => void }) {
  const copy = describeChatError(message.error?.code ?? "INTERNAL", message.error?.message);
  return (
    <div role="alert" className="mt-3 flex gap-3 rounded-2xl border bg-card p-3.5 text-sm shadow-sm">
      <CircleAlert className="mt-0.5 size-4 shrink-0 text-amber" />
      <div className="min-w-0 flex-1">
        <p className="font-medium">{copy.title}</p>
        <p className="mt-0.5 text-pretty text-muted-foreground">{copy.body}</p>
        {(copy.canRetry && canRetry && onRetry) || copy.needsSignIn ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {copy.canRetry && canRetry && onRetry ? (
              <Button size="sm" variant="outline" onClick={onRetry}>
                <RotateCcw /> Retry
              </Button>
            ) : null}
            {copy.needsSignIn ? (
              <Button size="sm" asChild>
                <Link href="/login">Sign in</Link>
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function UserMessage({ message }: { message: Message }) {
  const { copied, copy } = useCopy();
  return (
    <motion.article
      className="group/msg relative flex flex-col items-end gap-1.5"
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={ENTER}
      aria-label="You"
    >
      {message.attachments?.length ? (
        <div className="flex max-w-[85%] flex-wrap justify-end gap-2 sm:max-w-[78%]">
          {message.attachments.map((file) => (
            <AttachmentChip key={file.id} file={file} />
          ))}
        </div>
      ) : null}
      {message.text ? (
        <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-3xl rounded-br-lg bg-surface-2 px-4 py-2.5 text-[15px] leading-relaxed sm:max-w-[78%] sm:text-base">
          {message.text}
        </div>
      ) : null}
      {message.text ? (
        // Overlaid in the gap below the bubble so it never adds vertical space; touch devices copy by long-press.
        <div className="absolute right-0 top-full z-10 hidden pt-0.5 transition-opacity duration-200 focus-within:opacity-100 [@media(hover:hover)]:flex [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/msg:opacity-100">
          <Tooltip label={copied ? "Copied" : "Copy"}>
            <Button
              variant="ghost"
              size="icon-sm"
              className="size-7 md:size-7"
              aria-label="Copy message"
              onClick={async () => {
                if (!(await copy(message.text))) toast("Couldn't copy to the clipboard", "error");
              }}
            >
              {copied ? <Check className="text-success" /> : <Copy />}
            </Button>
          </Tooltip>
        </div>
      ) : null}
    </motion.article>
  );
}

function AssistantMessage({
  message,
  conversationId,
  isLast,
  onRetry,
}: {
  message: Message;
  conversationId: string;
  isLast: boolean;
  onRetry?: () => void;
}) {
  const streaming = message.status === "streaming";
  const hasText = message.text.length > 0;
  const key = responseSaveKey(message.id);
  const saved = useChatStore((s) => s.saved.some((item) => item.key === key));
  const { copied, copy } = useCopy();
  const speechPreferences = usePref(voicePreferencesPref);
  const wasStreaming = useRef(streaming);

  useEffect(() => {
    if (wasStreaming.current && !streaming && hasText && isLast && speechPreferences.autoPlay) {
      speakText(message.id, markdownToPlain(message.text, 32_000), speechPreferences);
    }
    wasStreaming.current = streaming;
  }, [hasText, isLast, message.id, message.text, speechPreferences, streaming]);

  const onSave = () => {
    const nowSaved = chatStore.toggleSaved({
      key,
      kind: "response",
      title: chatStore.getConversation(conversationId)?.title ?? "Saved response",
      content: message.text,
      conversationId,
    });
    toast(nowSaved ? "Saved to your library" : "Removed from your library", "success");
  };

  return (
    <motion.article
      className="group/msg flex gap-3 sm:gap-4"
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={ENTER}
      aria-label="Assistant"
      aria-busy={streaming}
    >
      <div className="mt-1 shrink-0">
        <BrandMark size={26} state={streaming ? "thinking" : "static"} />
      </div>
      <div className="min-w-0 flex-1">
        {streaming && !hasText ? <ThinkingIndicator label={message.webSearch ? "Searching the web and preparing a cited answer…" : undefined} /> : null}
        {hasText ? <MarkdownContent text={message.text} messageId={message.id} conversationId={conversationId} streaming={streaming} /> : null}

        {message.webSearch && hasText && !streaming ? (
          <>
            <p className="mt-3 text-xs text-muted-foreground">AI-generated explanation grounded in live Google Search results.</p>
            {message.sources?.length ? (
              <WebSources sources={message.sources} retrievedAt={message.searchRetrievedAt} queries={message.searchQueries} suggestions={message.searchSuggestionsHtml} />
            ) : (
              <p className="mt-3 rounded-xl border border-amber/30 bg-amber/5 px-3 py-2 text-xs text-muted-foreground">
                Orrera Search returned no verifiable source links for this answer. Its explanation is not source-checked.
              </p>
            )}
          </>
        ) : null}

        {message.status === "error" ? <Notice message={message} canRetry={isLast} onRetry={onRetry} /> : null}

        {message.status === "stopped" ? (
          <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <Square className="size-3 fill-current" /> Stopped
          </p>
        ) : null}

        {!streaming && hasText ? (
          <div className={cn("-ml-2 mt-2 flex items-center gap-0.5", hoverOnly, isLast && "[@media(hover:hover)]:opacity-100")}>
            <SpeechReplyControls id={message.id} text={markdownToPlain(message.text, 32_000)} compact />
            <Tooltip label={copied ? "Copied" : "Copy"}>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Copy response"
                onClick={async () => {
                  if (!(await copy(message.text))) toast("Couldn't copy to the clipboard", "error");
                }}
              >
                {copied ? <Check className="text-success" /> : <Copy />}
              </Button>
            </Tooltip>
            <Tooltip label={saved ? "Remove from library" : "Save to library"}>
              <Button variant="ghost" size="icon-sm" aria-label={saved ? "Remove from library" : "Save to library"} aria-pressed={saved} onClick={onSave}>
                {saved ? <BookmarkCheck className="text-jade" /> : <Bookmark />}
              </Button>
            </Tooltip>
            {isLast && onRetry ? (
              <Tooltip label="Regenerate">
                <Button variant="ghost" size="icon-sm" aria-label="Regenerate response" onClick={onRetry}>
                  <RotateCcw />
                </Button>
              </Tooltip>
            ) : null}
            {message.model ? (
              <span className="ml-2 truncate font-mono text-[11px] text-muted-foreground/70">{message.model}</span>
            ) : null}
          </div>
        ) : null}
      </div>
    </motion.article>
  );
}

export const MessageItem = memo(function MessageItem({
  message,
  conversationId,
  isLast,
  onRetry,
}: {
  message: Message;
  conversationId: string;
  isLast: boolean;
  onRetry?: () => void;
}) {
  if (message.role === "user") return <UserMessage message={message} />;
  return <AssistantMessage message={message} conversationId={conversationId} isLast={isLast} onRetry={onRetry} />;
});
