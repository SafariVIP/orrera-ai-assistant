"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo } from "react";
import { BrandLogo } from "@/components/brand/brand-logo";
import { BrandMark } from "@/components/brand/brand-mark";
import {
  Compass,
  AudioLines,
  Download,
  Ellipsis,
  Folder,
  Library,
  Layers,
  PanelLeftClose,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Settings,
  Telescope,
  Trash2,
  type IconComponent,
} from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Menu, MenuItem, MenuSeparator } from "@/components/ui/menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip } from "@/components/ui/tooltip";
import { BRAND } from "@/config/brand";
import { optimisticConversation } from "@/lib/chat/active";
import { groupByRecency } from "@/lib/chat/group";
import { conversationHref } from "@/lib/chat/route-utils";
import type { Conversation } from "@/lib/chat/types";
import { useActiveConversation } from "@/lib/chat/use-active-conversation";
import { useChatStore } from "@/lib/chat/use-chat-store";
import { sidebarPref } from "@/lib/prefs";
import { usePref } from "@/lib/use-pref";
import { cn } from "@/lib/utils";
import { useConversationActions } from "./conversation-actions";
import { useShellUi } from "./shell-context";
import { UserMenu } from "./user-menu";
import { formatShortcut } from "@/lib/ui/shortcut";

const rowBase =
  "sb-item relative flex h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/40 lg:h-10";

function NavItem({
  href,
  icon: Icon,
  label,
  active,
  onNavigate,
  tooltip,
}: {
  href: string;
  icon: IconComponent;
  label: string;
  active: boolean;
  onNavigate?: () => void;
  tooltip: boolean;
}) {
  return (
    <Tooltip label={tooltip ? label : null} side="right">
      <Link
        href={href}
        onClick={onNavigate}
        aria-current={active ? "page" : undefined}
        aria-label={label}
        className={cn(rowBase, active ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground")}
      >
        <Icon className="size-[18px] shrink-0" />
        <span className="sb-label">{label}</span>
      </Link>
    </Tooltip>
  );
}

function ConversationItem({
  conversation,
  active,
  onNavigate,
  actions,
}: {
  conversation: Conversation;
  active: boolean;
  onNavigate?: () => void;
  actions: ReturnType<typeof useConversationActions>;
}) {
  const streaming = conversation.messages.some((m) => m.status === "streaming");
  return (
    <li className="group/item relative">
      <Link
        href={conversationHref(conversation.id)}
        onClick={() => {
          optimisticConversation.set(conversation.id);
          onNavigate?.();
        }}
        aria-current={active ? "page" : undefined}
        className={cn(
          "relative flex h-11 items-center gap-2 rounded-xl px-3 text-sm outline-none transition-[background-color,color,padding] focus-visible:ring-[3px] focus-visible:ring-ring/40 group-focus-within/item:pr-10 lg:h-9 [@media(hover:hover)]:group-hover/item:pr-10 [@media(hover:none)]:pr-10",
          active ? "bg-accent font-medium text-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
        )}
      >
        {active ? (
          <span aria-hidden="true" className="absolute inset-y-2.5 left-0 w-0.5 rounded-full bg-[linear-gradient(180deg,var(--jade-fill),var(--amber-fill))]" />
        ) : null}
        <span className="min-w-0 flex-1 truncate">{conversation.title}</span>
        {streaming ? <span role="img" aria-label="Generating a reply" className="thinking-dot shrink-0" /> : null}
        {conversation.pinned ? (
          <>
            <Pin aria-hidden="true" className="size-3 shrink-0 opacity-60" />
            <span className="sr-only">Pinned</span>
          </>
        ) : null}
      </Link>
      <Menu
        align="start"
        trigger={
          <button
            type="button"
            aria-label={`Options for ${conversation.title}`}
            className="absolute right-1 top-1/2 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground outline-none transition-opacity hover:bg-background/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 data-[state=open]:opacity-100 lg:size-8 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-focus-within/item:opacity-100 [@media(hover:hover)]:group-hover/item:opacity-100"
          >
            <Ellipsis className="size-4" />
          </button>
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
    </li>
  );
}

function History({ onNavigate }: { onNavigate?: () => void }) {
  const ready = useChatStore((s) => s.ready);
  const conversations = useChatStore((s) => s.conversations);
  const hasSamples = useChatStore((s) => s.conversations.some((c) => c.sample));
  const { id: activeId } = useActiveConversation();
  const actions = useConversationActions();
  const groups = useMemo(() => groupByRecency(conversations), [conversations]);

  if (!ready) {
    return (
      <div className="space-y-1.5 px-1 pt-2" aria-hidden="true">
        {[68, 84, 56, 76, 62, 80].map((width, i) => (
          <div key={i} style={{ width: `${width}%` }}>
            <Skeleton className="h-9" />
          </div>
        ))}
      </div>
    );
  }

  if (groups.length === 0) {
    return (
      <p className="px-3 pt-4 text-sm leading-relaxed text-muted-foreground">
        No conversations yet. Start a chat and it will show up here.
      </p>
    );
  }

  return (
    <nav aria-label="Conversation history" className="pb-2">
      {hasSamples ? (
        <p className="px-3 pb-1 pt-2 text-[11px] leading-snug text-muted-foreground">
          Sample conversations are shown for review. Remove them in Settings.
        </p>
      ) : null}
      {groups.map((group) => (
        <section key={group.key} aria-label={group.label}>
          <h3 className="sticky top-0 z-10 bg-sidebar px-3 pb-1 pt-3.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            {group.label}
          </h3>
          <ul className="space-y-0.5">
            {group.items.map((c) => (
              <ConversationItem key={c.id} conversation={c} active={c.id === activeId} onNavigate={onNavigate} actions={actions} />
            ))}
          </ul>
        </section>
      ))}
      {actions.dialogs}
    </nav>
  );
}

export function Sidebar({ variant, onNavigate }: { variant: "docked" | "drawer"; onNavigate?: () => void }) {
  const ui = useShellUi();
  const pathname = usePathname();
  const collapsedPref = usePref(sidebarPref) === "collapsed";
  const docked = variant === "docked";
  const tooltips = docked && collapsedPref;

  return (
    <div className="flex h-full min-h-0 w-full flex-col">
      <div className="sb-header flex h-14 shrink-0 items-center justify-between gap-2 px-3.5">
        <Link
          href="/"
          onClick={() => {
            onNavigate?.();
            ui.newChat();
          }}
          aria-label={`${BRAND.name} home`}
          className="sb-hide-in-rail rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40"
        >
          <BrandLogo size={28} state="idle" />
        </Link>
        {docked ? (
          <>
            <Tooltip label="Expand sidebar" shortcut={formatShortcut(ui.modKey, "B")} side="right">
              <button
                type="button"
                onClick={ui.toggleSidebar}
                aria-label="Expand sidebar"
                className="sb-show-collapsed size-10 items-center justify-center rounded-xl outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/40"
              >
                <BrandMark size={28} state="static" />
              </button>
            </Tooltip>
            <Tooltip label="Collapse sidebar" shortcut={formatShortcut(ui.modKey, "B")}>
              <Button variant="ghost" size="icon-sm" className="sb-hide-collapsed" aria-label="Collapse sidebar" onClick={ui.toggleSidebar}>
                <PanelLeftClose />
              </Button>
            </Tooltip>
          </>
        ) : null}
      </div>

      <div className="shrink-0 space-y-1 px-2.5 pt-1">
        <Tooltip label={tooltips ? "New chat" : null} side="right">
          <button
            type="button"
            onClick={() => {
              onNavigate?.();
              ui.newChat();
            }}
            aria-label="New chat"
            className={cn(rowBase, "border bg-card/70 text-foreground shadow-sm hover:bg-card hover:shadow-surface")}
          >
            <span className="flex size-6 shrink-0 items-center justify-center rounded-lg bg-brand">
              <Plus className="size-4" strokeWidth={2.2} />
            </span>
            <span className="sb-label flex-1 text-left">New chat</span>
          </button>
        </Tooltip>
        <Tooltip label={tooltips ? "Search" : null} side="right" shortcut={tooltips ? formatShortcut(ui.modKey, "K") : undefined}>
          <button
            type="button"
            onClick={() => {
              onNavigate?.();
              ui.setPaletteOpen(true);
            }}
            aria-label="Search conversations"
            className={cn(rowBase, "text-muted-foreground hover:bg-accent/60 hover:text-foreground")}
          >
            <Search className="size-[18px] shrink-0" />
            <span className="sb-label flex-1 text-left">Search</span>
            <Kbd className="sb-label sb-hide-in-rail">{formatShortcut(ui.modKey, "K")}</Kbd>
          </button>
        </Tooltip>
      </div>

      <nav aria-label="Primary" className="shrink-0 space-y-0.5 px-2.5 pt-2">
        <NavItem href="/projects" icon={Folder} label="Projects" active={pathname.startsWith("/projects")} onNavigate={onNavigate} tooltip={tooltips} />
        <NavItem href="/research" icon={Telescope} label="Deep Research" active={pathname.startsWith("/research")} onNavigate={onNavigate} tooltip={tooltips} />
        <NavItem href="/voice" icon={AudioLines} label="Voice studio" active={pathname.startsWith("/voice")} onNavigate={onNavigate} tooltip={tooltips} />
        <NavItem href="/workspaces" icon={Layers} label="AI workspaces" active={pathname.startsWith("/workspaces")} onNavigate={onNavigate} tooltip={tooltips} />
        <NavItem href="/library" icon={Library} label="Library" active={pathname.startsWith("/library")} onNavigate={onNavigate} tooltip={tooltips} />
        <NavItem href="/explore" icon={Compass} label="Explore" active={pathname.startsWith("/explore")} onNavigate={onNavigate} tooltip={tooltips} />
      </nav>

      <div className="min-h-0 flex-1">
        <div className="sb-hide-collapsed sb-history h-full overflow-y-auto px-2.5">
          <History onNavigate={onNavigate} />
        </div>
      </div>

      <div className="shrink-0 space-y-0.5 border-t p-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
        <NavItem href="/settings" icon={Settings} label="Settings" active={pathname.startsWith("/settings")} onNavigate={onNavigate} tooltip={tooltips} />
        <UserMenu />
      </div>
    </div>
  );
}
