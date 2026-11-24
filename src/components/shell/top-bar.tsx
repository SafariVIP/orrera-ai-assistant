"use client";

import { BrandLogo } from "@/components/brand/brand-logo";
import { Download, Ellipsis, MenuIcon, Pencil, Pin, PinOff, Search, Trash2 } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Menu, MenuItem, MenuSeparator } from "@/components/ui/menu";
import { Tooltip } from "@/components/ui/tooltip";
import { getWorkspace } from "@/lib/chat/prompts";
import { useActiveConversation } from "@/lib/chat/use-active-conversation";
import { useChatStore } from "@/lib/chat/use-chat-store";
import { useConversationActions } from "./conversation-actions";
import { useShellUi } from "./shell-context";
import { ThemeToggle } from "./theme-toggle";
import { formatShortcut } from "@/lib/ui/shortcut";

export function TopBar() {
  const ui = useShellUi();
  const { conversation } = useActiveConversation();
  const actions = useConversationActions();
  const project = useChatStore((s) => (conversation?.projectId ? s.projects.find((p) => p.id === conversation.projectId) : undefined));
  const workspace = getWorkspace(conversation?.workspaceId);

  return (
    <header className="relative z-20 flex h-14 shrink-0 items-center gap-1 px-2 pt-[env(safe-area-inset-top)] sm:gap-1.5 sm:px-4">
      <Tooltip label="Open menu">
        <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open menu" onClick={() => ui.setDrawerOpen(true)}>
          <MenuIcon />
        </Button>
      </Tooltip>

      <div className="flex min-w-0 flex-1 items-center gap-2 px-1">
        {conversation ? (
          <>
            <h1 className="min-w-0 truncate text-[15px] font-medium tracking-tight" title={conversation.title}>
              {conversation.title}
            </h1>
            {conversation.sample ? <Badge variant="amber">Sample</Badge> : null}
            {workspace ? (
              <Badge variant="outline" className="hidden sm:inline-flex">
                {workspace.name}
              </Badge>
            ) : null}
            {project ? (
              <Badge variant="outline" className="hidden sm:inline-flex">
                {project.name}
              </Badge>
            ) : null}
          </>
        ) : (
          <span className="lg:hidden">
            <BrandLogo size={26} />
          </span>
        )}
      </div>

      <Tooltip label="Search" shortcut={formatShortcut(ui.modKey, "K")}>
        <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Search conversations" onClick={() => ui.setPaletteOpen(true)}>
          <Search />
        </Button>
      </Tooltip>
      <ThemeToggle />
      {conversation ? (
        <Menu
          trigger={
            <Button variant="ghost" size="icon" aria-label="Conversation options">
              <Ellipsis />
            </Button>
          }
        >
          <MenuItem icon={Pencil} onSelect={() => actions.requestRename(conversation)}>
            Rename
          </MenuItem>
          <MenuItem icon={conversation.pinned ? PinOff : Pin} onSelect={() => actions.togglePin(conversation)}>
            {conversation.pinned ? "Unpin" : "Pin"}
          </MenuItem>
          <MenuItem icon={Download} onSelect={() => actions.exportMarkdown(conversation)}>
            Export as Markdown
          </MenuItem>
          <MenuSeparator />
          <MenuItem icon={Trash2} destructive onSelect={() => actions.requestDelete(conversation)}>
            Delete
          </MenuItem>
        </Menu>
      ) : null}
      {actions.dialogs}
    </header>
  );
}
