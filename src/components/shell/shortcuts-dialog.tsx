"use client";

import { Kbd } from "@/components/ui/kbd";
import { Modal } from "@/components/ui/modal";
import { useShellUi } from "./shell-context";

export function ShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { modKey } = useShellUi();
  const rows: { label: string; keys: string[] }[] = [
    { label: "Search conversations and actions", keys: [modKey, "K"] },
    { label: "New chat", keys: [modKey, "⇧", "O"] },
    { label: "Collapse or expand the sidebar", keys: [modKey, "B"] },
    { label: "Send message", keys: ["Enter"] },
    { label: "New line in message", keys: ["⇧", "Enter"] },
    { label: "Show this list", keys: ["?"] },
  ];
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Keyboard shortcuts" size="sm">
      <dl className="divide-y">
        {rows.map((row) => (
          <div key={row.label} className="flex items-center justify-between gap-4 py-2.5 text-sm">
            <dt className="text-muted-foreground">{row.label}</dt>
            <dd className="flex shrink-0 items-center gap-1">
              {row.keys.map((key) => (
                <Kbd key={key}>{key}</Kbd>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </Modal>
  );
}
