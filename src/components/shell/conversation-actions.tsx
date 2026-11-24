"use client";

import { useRouter } from "next/navigation";
import { useCallback, useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toast";
import { OPTIMISTIC_HOME, optimisticConversation } from "@/lib/chat/active";
import { conversationToMarkdown } from "@/lib/chat/export";
import { chatStore } from "@/lib/chat/store";
import type { Conversation } from "@/lib/chat/types";
import { useActiveConversation } from "@/lib/chat/use-active-conversation";
import { downloadText, safeFilename } from "@/lib/ui/download";
import { useLastDefined } from "@/lib/ui/use-last-defined";

function RenameDialog({ target, onClose }: { target: Conversation | null; onClose: () => void }) {
  const conversation = useLastDefined(target);
  const inputId = useId();
  const [draft, setDraft] = useState<{ id: string; title: string } | null>(null);
  const title = draft && conversation && draft.id === conversation.id ? draft.title : (conversation?.title ?? "");

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!conversation || !title.trim()) return;
    chatStore.renameConversation(conversation.id, title);
    toast("Conversation renamed", "success");
    setDraft(null);
    onClose();
  };

  return (
    <Modal
      open={target !== null}
      onOpenChange={(open) => {
        if (!open) {
          setDraft(null);
          onClose();
        }
      }}
      title="Rename conversation"
      size="sm"
    >
      <form onSubmit={submit} className="space-y-4">
        <label htmlFor={inputId} className="sr-only">
          Conversation title
        </label>
        <Input
          id={inputId}
          autoFocus
          value={title}
          maxLength={120}
          onChange={(e) => conversation && setDraft({ id: conversation.id, title: e.target.value })}
          onFocus={(e) => e.currentTarget.select()}
        />
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={!title.trim()}>
            Save
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function DeleteDialog({ target, onClose, onConfirm }: { target: Conversation | null; onClose: () => void; onConfirm: (c: Conversation) => void }) {
  const conversation = useLastDefined(target);
  return (
    <Modal
      open={target !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Delete this conversation?"
      description={conversation ? `“${conversation.title}” will be removed from this browser. This can't be undone.` : undefined}
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={() => conversation && onConfirm(conversation)}>
            Delete
          </Button>
        </>
      }
    />
  );
}

/** Rename / pin / export / delete for a conversation, with the dialogs they need. Render `dialogs` once. */
export function useConversationActions() {
  const router = useRouter();
  const { id: activeId } = useActiveConversation();
  const [renaming, setRenaming] = useState<Conversation | null>(null);
  const [deleting, setDeleting] = useState<Conversation | null>(null);

  const confirmDelete = useCallback(
    (conversation: Conversation) => {
      chatStore.deleteConversation(conversation.id);
      setDeleting(null);
      toast("Conversation deleted");
      if (conversation.id === activeId) {
        optimisticConversation.set(OPTIMISTIC_HOME);
        router.push("/");
      }
    },
    [activeId, router],
  );

  const exportMarkdown = useCallback((conversation: Conversation) => {
    downloadText(`${safeFilename(conversation.title, "conversation")}.md`, conversationToMarkdown(conversation), "text/markdown;charset=utf-8");
  }, []);

  return {
    requestRename: setRenaming,
    requestDelete: setDeleting,
    togglePin: (conversation: Conversation) => chatStore.togglePin(conversation.id),
    exportMarkdown,
    dialogs: (
      <>
        <RenameDialog target={renaming} onClose={() => setRenaming(null)} />
        <DeleteDialog target={deleting} onClose={() => setDeleting(null)} onConfirm={confirmDelete} />
      </>
    ),
  };
}
