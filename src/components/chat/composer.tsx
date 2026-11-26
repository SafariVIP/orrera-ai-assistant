"use client";

import { AnimatePresence, motion } from "motion/react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
  type ClipboardEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { CircleAlert, Paperclip, Upload, X } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { BRAND } from "@/config/brand";
import { ATTACHMENT_LIMITS, CAPABILITIES, MAX_MESSAGE_CHARS } from "@/config/capabilities";
import { validateFiles } from "@/lib/chat/attachments";
import { draftStore, type Draft } from "@/lib/chat/draft";
import { newId } from "@/lib/chat/ids";
import type { AttachmentMeta, ModelChoice } from "@/lib/chat/types";
import { webSearchPref } from "@/lib/prefs";
import { usePref } from "@/lib/use-pref";
import { FOCUS_COMPOSER_EVENT } from "@/lib/ui/focus";
import { useDictation } from "@/lib/ui/use-dictation";
import { deleteFile, uploadFile } from "@/lib/files/upload";
import { libraryFileToAttachmentMeta } from "@/lib/files/library";
import { cn } from "@/lib/utils";
import { FileChip, ModelPicker, SearchToggle, SendButton, VoiceButton, type PendingFile } from "./composer-parts";

export type ComposerSendPayload = { text: string; attachments: AttachmentMeta[]; webSearch: boolean };
export type ComposerChip = { id: string; label: string; kind: "workspace" | "project"; onRemove: () => void };

const MAX_HEIGHT = 224; // px, about eight lines
const EMPTY_DRAFT: Draft = { text: "", nonce: 0 };

type Props = {
  variant: "home" | "chat";
  streaming: boolean;
  /** Return true when the message was accepted (the composer then clears itself). */
  onSend: (payload: ComposerSendPayload) => boolean;
  onStop: () => void;
  models: ModelChoice[];
  selectedModel: string;
  onModelChange: (id: string) => void;
  projectId?: string;
  chips?: ComposerChip[];
  footnote?: ReactNode;
};

function hasFiles(event: DragEvent): boolean {
  return Array.from(event.dataTransfer?.types ?? []).includes("Files");
}

export function Composer({ variant, streaming, onSend, onStop, models, selectedModel, onModelChange, projectId, chips = [], footnote }: Props) {
  const draft = useSyncExternalStore(draftStore.subscribe, draftStore.get, () => EMPTY_DRAFT);
  const [text, setText] = useState(draft.text);
  const [appliedNonce, setAppliedNonce] = useState(draft.nonce);
  // A suggestion card or workspace pushed new text into the composer (derived state, no effect needed).
  if (draft.nonce !== appliedNonce) {
    setAppliedNonce(draft.nonce);
    setText(draft.text);
  }

  const [files, setFiles] = useState<PendingFile[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const webSearch = usePref(webSearchPref);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const dictationStartTextRef = useRef("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const filesRef = useRef<PendingFile[]>([]);
  const uploadsRef = useRef(new Map<string, AbortController>());
  const uploadQueueRef = useRef(Promise.resolve());
  const aliveRef = useRef(true);
  const setCurrentFiles = useCallback((update: (current: PendingFile[]) => PendingFile[]) => {
    const next = update(filesRef.current);
    filesRef.current = next;
    setFiles(next);
  }, []);
  useEffect(() => {
    filesRef.current = files;
  }, [files]);

  const dictation = useDictation(
    useCallback((phrase: string) => {
      if (!phrase) return;
      setText((current) => (current && !/\s$/.test(current) ? `${current} ${phrase}` : `${current}${phrase}`));
    }, []),
    useCallback(() => { dictationStartTextRef.current = text; }, [text]),
  );

  // Auto-grow the textarea up to MAX_HEIGHT.
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT)}px`;
    el.style.overflowY = el.scrollHeight > MAX_HEIGHT ? "auto" : "hidden";
  }, [text, variant]);

  const focus = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    const end = el.value.length;
    el.setSelectionRange(end, end);
  }, []);

  // Focus on seeded text, on request (New chat) and, on devices with a precise pointer, on mount.
  useEffect(() => {
    if (draft.nonce > 0) focus();
  }, [draft.nonce, focus]);
  useEffect(() => {
    const onRequest = () => focus();
    window.addEventListener(FOCUS_COMPOSER_EVENT, onRequest);
    if (window.matchMedia("(pointer: fine)").matches) focus();
    return () => window.removeEventListener(FOCUS_COMPOSER_EVENT, onRequest);
  }, [focus]);

  // Notices disappear on their own.
  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 6000);
    return () => window.clearTimeout(t);
  }, [notice]);

  // Revoke local previews and stop network requests when the composer goes away.
  useEffect(
    () => {
      aliveRef.current = true;
      const uploads = uploadsRef.current;
      return () => {
        aliveRef.current = false;
        for (const controller of uploads.values()) controller.abort();
        uploads.clear();
        for (const f of filesRef.current) if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
      };
    },
    [],
  );

  const startUpload = useCallback(async (item: PendingFile) => {
    if (!aliveRef.current) return;
    const controller = new AbortController();
    uploadsRef.current.get(item.id)?.abort();
    uploadsRef.current.set(item.id, controller);
    setCurrentFiles((current) => current.map((file) => file.id === item.id
      ? { ...file, state: "uploading", progress: 1, error: undefined }
      : file));
    try {
      const result = await uploadFile(item.file, item.id, projectId, controller.signal, (progress) => {
        setCurrentFiles((current) => current.map((file) => file.id === item.id ? { ...file, progress } : file));
      });
      if (controller.signal.aborted) return;
      const stillSelected = filesRef.current.some((file) => file.id === item.id);
      if (!stillSelected) {
        if (!result.duplicate) void deleteFile(result.file.id).catch(() => undefined);
        return;
      }
      setCurrentFiles((current) => current.map((file) => file.id === item.id
        ? { ...file, state: "uploaded", progress: 100, attachment: result.file, duplicate: result.duplicate }
        : file));
    } catch (error) {
      if (!controller.signal.aborted) {
        const message = error instanceof Error ? error.message : "The file couldn't be stored. Please try again.";
        setCurrentFiles((current) => current.map((file) => file.id === item.id
          ? { ...file, state: "error", error: message }
          : file));
      }
    } finally {
      if (uploadsRef.current.get(item.id) === controller) uploadsRef.current.delete(item.id);
    }
  }, [projectId, setCurrentFiles]);

  const addFiles = useCallback((incoming: File[]) => {
    if (incoming.length === 0) return;
    const { accepted, problems } = validateFiles(filesRef.current.map((f) => f.file), incoming);
    if (problems.length) setNotice(problems.join(" "));
    if (accepted.length === 0) return;
    const added: PendingFile[] = accepted.map((file) => ({
      id: newId(),
      file,
      previewUrl: file.type.startsWith("image/") ? URL.createObjectURL(file) : null,
      projectId,
      state: "uploading",
      progress: 1,
    }));
    setCurrentFiles((current) => [...current, ...added]);
    uploadQueueRef.current = uploadQueueRef.current.then(async () => {
      for (const item of added) {
        if (!aliveRef.current) return;
        if (!filesRef.current.some((file) => file.id === item.id)) continue;
        await startUpload(item);
      }
    });
  }, [projectId, setCurrentFiles, startUpload]);

  const removeFile = (id: string) => {
    const target = filesRef.current.find((f) => f.id === id);
    uploadsRef.current.get(id)?.abort();
    uploadsRef.current.delete(id);
    if (target?.state === "uploaded" && target.attachment && !target.duplicate) {
      void deleteFile(target.attachment.id).catch((error: unknown) => {
        setNotice(error instanceof Error ? `Removed from chat, but couldn't delete ${target.file.name} from Library: ${error.message}` : `Couldn't delete ${target.file.name} from Library.`);
      });
    } else if (target?.state === "uploading") {
      // A request may have reached the server just before cancellation. A cleanup
      // delete is safe because the ID is scoped to this signed-in user's account.
      void deleteFile(id).catch(() => undefined);
    }
    setCurrentFiles((current) => {
      const item = current.find((f) => f.id === id);
      if (item?.previewUrl) URL.revokeObjectURL(item.previewUrl);
      return current.filter((f) => f.id !== id);
    });
  };

  const retryFile = (id: string) => {
    const item = filesRef.current.find((f) => f.id === id);
    if (item) {
      uploadQueueRef.current = uploadQueueRef.current.then(() => startUpload(item));
    }
  };

  // Whole-window drop zone: dropping anywhere attaches files instead of navigating to them.
  useEffect(() => {
    let depth = 0;
    const onEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth++;
      setDragActive(true);
    };
    const onOver = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    const onLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragActive(false);
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragActive(false);
      addFiles(Array.from(e.dataTransfer?.files ?? []));
    };
    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragover", onOver);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, [addFiles]);

  const overLimit = text.length > MAX_MESSAGE_CHARS;
  const hasContent = text.trim().length > 0 || files.length > 0;
  const allFilesReady = files.every((file) => file.state === "uploaded" && file.attachment);
  const canSend = hasContent && allFilesReady && !overLimit && !streaming && !dictation.listening;

  const submit = () => {
    if (!canSend) return;
    if (!allFilesReady) {
      setNotice("Wait for each attachment to finish uploading before sending.");
      return;
    }
    const attachments: AttachmentMeta[] = files.flatMap((item) => item.attachment ? [libraryFileToAttachmentMeta(item.attachment)] : []);
    if (onSend({ text, attachments, webSearch })) {
      for (const f of files) if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
      setText("");
      setFiles([]);
      setNotice(null);
      dictation.stop();
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    const coarse = window.matchMedia("(pointer: coarse)").matches; // on touch keyboards Enter inserts a newline
    if ((event.metaKey || event.ctrlKey) || (!event.shiftKey && !coarse)) {
      event.preventDefault();
      submit();
    }
  };

  const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = Array.from(event.clipboardData.files);
    if (pasted.length > 0) {
      event.preventDefault();
      addFiles(pasted);
    }
  };

  const onFileInput = (event: ChangeEvent<HTMLInputElement>) => {
    addFiles(Array.from(event.target.files ?? []));
    event.target.value = ""; // allow picking the same file again
  };

  const placeholder = variant === "home" ? `Ask ${BRAND.name} anything…` : `Reply to ${BRAND.name}…`;
  const showCounter = text.length > MAX_MESSAGE_CHARS * 0.8;

  return (
    <div className="w-full">
      <div className="composer-frame" data-drag={dragActive}>
        <AnimatePresence>
          {dragActive ? (
            <motion.div
              className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 rounded-[inherit] bg-card/92 text-sm font-medium"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
            >
              <span className="inline-flex size-10 items-center justify-center rounded-full bg-brand">
                <Upload className="size-5" />
              </span>
              Drop files to attach
            </motion.div>
          ) : null}
        </AnimatePresence>

        {chips.length > 0 ? (
          <ul className="flex flex-wrap gap-2 px-4 pt-3.5" aria-label="Chat context">
            {chips.map((chip) => (
              <li
                key={chip.id}
                className="inline-flex max-w-full items-center gap-1 rounded-full border bg-surface py-1 pl-3 pr-1 text-xs font-medium"
              >
                <span className="text-muted-foreground">{chip.kind === "workspace" ? "Workspace" : "Project"}</span>
                <span className="min-w-0 truncate">{chip.label}</span>
                <button
                  type="button"
                  onClick={chip.onRemove}
                  aria-label={`Remove ${chip.kind} ${chip.label}`}
                  className="inline-flex size-6 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
                >
                  <X className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        <AnimatePresence initial={false}>
          {files.length > 0 ? (
            <motion.ul
              key="files"
              layout
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2 }}
              className="flex flex-wrap gap-2 overflow-hidden px-4 pt-3.5"
              aria-label="Attachments"
            >
              <AnimatePresence initial={false}>
              {files.map((item) => (
                  <FileChip key={item.id} item={item} onRemove={() => removeFile(item.id)} onRetry={() => retryFile(item.id)} />
                ))}
              </AnimatePresence>
            </motion.ul>
          ) : null}
        </AnimatePresence>

        <textarea
          ref={textareaRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          rows={1}
          enterKeyHint="send"
          aria-label="Message"
          placeholder={placeholder}
          className={cn(
            "block w-full resize-none bg-transparent px-5 pb-1.5 pt-4 text-base leading-7 outline-none placeholder:text-muted-foreground/70 sm:text-[15.5px]",
            variant === "home" ? "min-h-[3.75rem]" : "min-h-[3.25rem]",
          )}
        />

        {dictation.listening || dictation.error ? (
          <p className="px-5 pb-1 text-xs text-muted-foreground" role="status" aria-live="polite">
            {dictation.error === "denied"
              ? "Microphone access is blocked. Allow it in your browser's site settings."
              : dictation.error === "unavailable"
                ? "No microphone was found."
                : dictation.error === "unknown"
                  ? "Dictation stopped unexpectedly. Try again."
                  : dictation.interim
                    ? dictation.interim
                    : "Listening…"}
          </p>
        ) : null}

        {notice || (webSearch && !CAPABILITIES.webSearch) ? (
          <div className="space-y-1 px-5 pb-1.5" role="status">
            {notice ? (
              <p className="flex items-start gap-1.5 text-xs text-destructive">
                <CircleAlert className="mt-px size-3.5 shrink-0" />
                <span>{notice}</span>
              </p>
            ) : null}
            {webSearch && !CAPABILITIES.webSearch ? (
              <p className="text-xs text-muted-foreground">Orrera will search the web and show the sources it returns.</p>
            ) : null}
          </div>
        ) : null}

        <div className="flex items-center gap-1 px-2.5 pb-2.5 sm:px-3 sm:pb-3">
          <Tooltip label="Attach files">
            <Button variant="ghost" size="icon-sm" aria-label="Attach files" onClick={() => fileInputRef.current?.click()}>
              <Paperclip />
            </Button>
          </Tooltip>
          <input ref={fileInputRef} type="file" multiple hidden accept={ATTACHMENT_LIMITS.accept} onChange={onFileInput} tabIndex={-1} aria-hidden="true" />
          <SearchToggle active={webSearch} onToggle={() => webSearchPref.set(!webSearch)} />
          <ModelPicker models={models} value={selectedModel} onChange={onModelChange} />
          <div className="min-w-0 flex-1" />
          {showCounter ? (
            <span className={cn("mr-1 hidden text-xs tabular-nums sm:inline", overLimit ? "text-destructive" : "text-muted-foreground")} aria-live="polite">
              {text.length.toLocaleString("en-US")} / {MAX_MESSAGE_CHARS.toLocaleString("en-US")}
            </span>
          ) : null}
          <VoiceButton dictation={dictation} onCancel={() => { dictation.cancel(); setText(dictationStartTextRef.current); }} />
          <SendButton mode={streaming ? "stop" : "send"} disabled={!canSend} onClick={streaming ? onStop : submit} />
        </div>
      </div>
      {footnote ? <div className="mt-2.5 px-3 text-center text-[11px] leading-snug text-muted-foreground">{footnote}</div> : null}
    </div>
  );
}
