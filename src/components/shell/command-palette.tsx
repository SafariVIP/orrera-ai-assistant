"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useState, type KeyboardEvent } from "react";
import {
  Compass,
  AudioLines,
  CornerDownLeft,
  Folder,
  Keyboard,
  Library,
  Layers,
  MessageSquare,
  Moon,
  PanelLeft,
  Search,
  Settings,
  SquarePen,
  type IconComponent,
} from "@/components/icons";
import { Kbd } from "@/components/ui/kbd";
import { Modal } from "@/components/ui/modal";
import { optimisticConversation } from "@/lib/chat/active";
import { searchConversations, splitHighlight, tokenize, type Snippet } from "@/lib/chat/search";
import { conversationHref } from "@/lib/chat/route-utils";
import { useChatStore } from "@/lib/chat/use-chat-store";
import { useTheme } from "@/lib/theme/use-theme";
import { cn } from "@/lib/utils";
import { useShellUi } from "./shell-context";
import { formatShortcut } from "@/lib/ui/shortcut";

type Item = {
  id: string;
  group: "Actions" | "Recent" | "Conversations";
  label: string;
  icon: IconComponent;
  hint?: string;
  snippet?: Snippet;
  run: () => void;
};

function Highlight({ text, tokens }: { text: string; tokens: string[] }) {
  return (
    <>
      {splitHighlight(text, tokens).map((part, i) =>
        part.hit ? (
          <mark key={i} className="rounded-sm bg-jade-fill/25 text-foreground">
            {part.text}
          </mark>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </>
  );
}

function PaletteBody({ close }: { close: () => void }) {
  const router = useRouter();
  const ui = useShellUi();
  const { resolved, setTheme } = useTheme();
  const conversations = useChatStore((s) => s.conversations);
  const ready = useChatStore((s) => s.ready);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();

  const go = (href: string) => {
    close();
    router.push(href);
  };

  const actions: Item[] = useMemo(
    () => [
      {
        id: "a-new",
        group: "Actions",
        label: "New chat",
        icon: SquarePen,
        hint: formatShortcut(ui.modKey, "⇧", "O"),
        run: () => {
          close();
          ui.newChat();
        },
      },
      { id: "a-projects", group: "Actions", label: "Go to Projects", icon: Folder, run: () => go("/projects") },
      { id: "a-library", group: "Actions", label: "Go to Library", icon: Library, run: () => go("/library") },
      { id: "a-explore", group: "Actions", label: "Explore workspaces", icon: Compass, run: () => go("/explore") },
      { id: "a-workspaces", group: "Actions", label: "Open AI workspaces", icon: Layers, run: () => go("/workspaces") },
      { id: "a-voice", group: "Actions", label: "Open Voice studio", icon: AudioLines, run: () => go("/voice") },
      { id: "a-settings", group: "Actions", label: "Open settings", icon: Settings, run: () => go("/settings") },
      {
        id: "a-theme",
        group: "Actions",
        label: resolved === "dark" ? "Switch to light theme" : "Switch to dark theme",
        icon: Moon,
        run: () => {
          close();
          setTheme(resolved === "dark" ? "light" : "dark");
        },
      },
      {
        id: "a-sidebar",
        group: "Actions",
        label: "Toggle sidebar",
        icon: PanelLeft,
        hint: formatShortcut(ui.modKey, "B"),
        run: () => {
          close();
          ui.toggleSidebar();
        },
      },
      {
        id: "a-shortcuts",
        group: "Actions",
        label: "Keyboard shortcuts",
        icon: Keyboard,
        run: () => {
          close();
          ui.setShortcutsOpen(true);
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `go` and `close` are recreated each render but only call stable APIs
    [ui, resolved, setTheme],
  );

  const tokens = useMemo(() => tokenize(query), [query]);

  const openConversation = (id: string) => {
    close();
    optimisticConversation.set(id);
    router.push(conversationHref(id));
  };

  const items: Item[] = useMemo(() => {
    if (tokens.length === 0) {
      const recent = [...conversations]
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 6)
        .map<Item>((c) => ({ id: `c-${c.id}`, group: "Recent", label: c.title, icon: MessageSquare, run: () => openConversation(c.id) }));
      return [...actions, ...recent];
    }
    const hits = searchConversations(conversations, query, 8).map<Item>((hit) => ({
      id: `c-${hit.conversation.id}`,
      group: "Conversations",
      label: hit.conversation.title,
      icon: MessageSquare,
      snippet: hit.snippet,
      run: () => openConversation(hit.conversation.id),
    }));
    const matchingActions = actions.filter((a) => tokens.every((t) => a.label.toLowerCase().includes(t)));
    return [...hits, ...matchingActions];
    // eslint-disable-next-line react-hooks/exhaustive-deps -- openConversation only calls stable APIs
  }, [tokens, conversations, query, actions]);

  const activeIndex = Math.min(active, Math.max(items.length - 1, 0));
  const activeId = items[activeIndex] ? `${listId}-${items[activeIndex].id}` : undefined;

  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: "nearest" });
  }, [activeId]);

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((activeIndex + 1) % Math.max(items.length, 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((activeIndex - 1 + items.length) % Math.max(items.length, 1));
    } else if (event.key === "Home") {
      event.preventDefault();
      setActive(0);
    } else if (event.key === "End") {
      event.preventDefault();
      setActive(Math.max(items.length - 1, 0));
    } else if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      items[activeIndex]?.run();
    }
  };

  let lastGroup = "";
  return (
    <div className="flex max-h-[min(32rem,72dvh)] flex-col">
      <div className="flex items-center gap-3 border-b px-4">
        <Search className="size-[18px] shrink-0 text-muted-foreground" />
        <input
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={activeId}
          aria-autocomplete="list"
          aria-label="Search conversations and actions"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          placeholder="Search conversations and actions…"
          className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground/70 sm:text-[15px]"
        />
        <Kbd className="hidden sm:inline-flex">esc</Kbd>
      </div>

      <div id={listId} role="listbox" aria-label="Results" className="min-h-0 flex-1 overflow-y-auto p-2">
        {!ready && tokens.length > 0 ? <p className="px-3 py-6 text-center text-sm text-muted-foreground">Loading conversations…</p> : null}
        {items.length === 0 && ready ? (
          <p className="px-3 py-8 text-center text-sm text-muted-foreground">
            No results for <span className="font-medium text-foreground">&ldquo;{query}&rdquo;</span>.
          </p>
        ) : null}
        {items.map((item, index) => {
          const showHeading = item.group !== lastGroup;
          lastGroup = item.group;
          const Icon = item.icon;
          const selected = index === activeIndex;
          return (
            <div key={item.id} role="presentation">
              {showHeading ? <p className="px-3 pb-1 pt-2.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{item.group}</p> : null}
              <div
                id={`${listId}-${item.id}`}
                role="option"
                aria-selected={selected}
                onMouseMove={() => setActive(index)}
                onClick={item.run}
                className={cn("flex min-h-12 cursor-default items-center gap-3 rounded-xl px-3 py-2 text-sm sm:min-h-11", selected && "bg-accent")}
              >
                <Icon className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">
                    <Highlight text={item.label} tokens={tokens} />
                  </span>
                  {item.snippet ? (
                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                      {item.snippet.before}
                      <mark className="rounded-sm bg-jade-fill/25 text-foreground">{item.snippet.match}</mark>
                      {item.snippet.after}
                    </span>
                  ) : null}
                </span>
                {item.hint ? <Kbd>{item.hint}</Kbd> : null}
                {selected && !item.hint ? <CornerDownLeft className="hidden size-3.5 text-muted-foreground sm:block" /> : null}
              </div>
            </div>
          );
        })}
      </div>

      <div className="hidden items-center gap-4 border-t px-4 py-2.5 text-xs text-muted-foreground sm:flex">
        <span className="flex items-center gap-1.5">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd> to move
        </span>
        <span className="flex items-center gap-1.5">
          <Kbd>↵</Kbd> to open
        </span>
      </div>
    </div>
  );
}

export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Search" hideTitle hideClose align="top" size="lg" bodyClassName="p-0 sm:p-0">
      <PaletteBody close={() => onOpenChange(false)} />
    </Modal>
  );
}
