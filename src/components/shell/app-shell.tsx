"use client";

import { MotionConfig } from "motion/react";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { ChatSurface } from "@/components/chat/chat-surface";
import { ToastViewport } from "@/components/ui/toast";
import { TooltipProvider } from "@/components/ui/tooltip";
import { OPTIMISTIC_HOME, optimisticConversation } from "@/lib/chat/active";
import { draftStore } from "@/lib/chat/draft";
import { chatStore } from "@/lib/chat/store";
import type { ModelChoice, ServiceStatus, ShellUser } from "@/lib/chat/types";
import { useActiveConversation } from "@/lib/chat/use-active-conversation";
import { motionPref, sidebarPref } from "@/lib/prefs";
import { useSystemThemeSync } from "@/lib/theme/use-theme";
import { focusComposer, isEditableTarget } from "@/lib/ui/focus";
import { useMediaQuery } from "@/lib/ui/use-media-query";
import { AmbientBackground } from "./ambient-background";
import { CommandPalette } from "./command-palette";
import { MobileDrawer } from "./mobile-drawer";
import { ShellDataProvider, ShellUiProvider, type ShellUi } from "./shell-context";
import { ShortcutsDialog } from "./shortcuts-dialog";
import { Sidebar } from "./sidebar";
import { TopBar } from "./top-bar";
import { useModKey } from "./use-mod-key";

type Props = { user: ShellUser; models: ModelChoice[]; status: ServiceStatus; children: ReactNode };

export function AppShell({ user, models, status, children }: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const modKey = useModKey();
  const isDesktop = useMediaQuery("(min-width: 1024px)");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerPath, setDrawerPath] = useState(pathname);
  const { chatRoute, isHome } = useActiveConversation();

  // Adjust state while rendering (no effect): close the drawer after navigating or when the viewport grows.
  if (pathname !== drawerPath) {
    setDrawerPath(pathname);
    if (drawerOpen) setDrawerOpen(false);
  }
  if (isDesktop && drawerOpen) setDrawerOpen(false);

  useSystemThemeSync();

  // Load persisted conversations once (browser only). Sample data is seeded in UI preview mode only.
  useEffect(() => {
    chatStore.init({ seedSamples: status.preview });
  }, [status.preview]);

  // First paint comes from the inline script; these keep the DOM in step when the user changes a preference.
  useEffect(() => {
    const root = document.documentElement;
    const applySidebar = () => {
      if (sidebarPref.get() === "collapsed") root.setAttribute("data-sidebar", "collapsed");
      else root.removeAttribute("data-sidebar");
    };
    const applyMotion = () => {
      if (motionPref.get() === "reduced") root.setAttribute("data-motion", "reduced");
      else root.removeAttribute("data-motion");
    };
    const offSidebar = sidebarPref.subscribe(applySidebar);
    const offMotion = motionPref.subscribe(applyMotion);
    return () => {
      offSidebar();
      offMotion();
    };
  }, []);

  // Once navigation has completed the URL is the source of truth again.
  useEffect(() => {
    optimisticConversation.set(null);
  }, [pathname]);

  const toggleSidebar = useCallback(() => {
    if (isDesktop) sidebarPref.set(sidebarPref.get() === "collapsed" ? "expanded" : "collapsed");
    else setDrawerOpen((open) => !open);
  }, [isDesktop]);

  const newChat = useCallback(() => {
    optimisticConversation.set(OPTIMISTIC_HOME);
    draftStore.seed({}); // clears text and chat context, and asks the composer to focus
    setDrawerOpen(false);
    if (pathname !== "/") router.push("/");
    focusComposer();
  }, [pathname, router]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();
      if (mod && key === "k") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      } else if (mod && event.shiftKey && key === "o") {
        event.preventDefault();
        newChat();
      } else if (mod && !event.shiftKey && key === "b") {
        event.preventDefault();
        toggleSidebar();
      } else if (event.key === "?" && !mod && !isEditableTarget(event.target)) {
        event.preventDefault();
        setShortcutsOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [newChat, toggleSidebar]);

  const ui = useMemo<ShellUi>(
    () => ({ paletteOpen, setPaletteOpen, shortcutsOpen, setShortcutsOpen, drawerOpen, setDrawerOpen, toggleSidebar, newChat, modKey }),
    [paletteOpen, shortcutsOpen, drawerOpen, toggleSidebar, newChat, modKey],
  );
  const data = useMemo(() => ({ user, models, status }), [user, models, status]);

  return (
    <ShellDataProvider value={data}>
      <ShellUiProvider value={ui}>
        <TooltipProvider>
          <MotionConfig reducedMotion="user">
            <a
              href="#main"
              className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[90] focus:rounded-xl focus:border focus:bg-popover focus:px-4 focus:py-2 focus:text-sm focus:shadow-pop"
            >
              Skip to content
            </a>
            <div className="flex h-dvh w-full overflow-hidden bg-background">
              <aside aria-label="Sidebar" className="sb-docked hidden shrink-0 border-r bg-sidebar lg:flex">
                <Sidebar variant="docked" />
              </aside>
              <div className="relative flex min-w-0 flex-1 flex-col">
                <AmbientBackground intensity={chatRoute && isHome ? "high" : "low"} />
                <TopBar />
                <main id="main" tabIndex={-1} className="relative z-10 flex min-h-0 flex-1 flex-col outline-none">
                  {chatRoute ? <ChatSurface /> : <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>}
                </main>
              </div>
            </div>
            <MobileDrawer open={drawerOpen} onOpenChange={setDrawerOpen} />
            <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
            <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
            <ToastViewport />
          </MotionConfig>
        </TooltipProvider>
      </ShellUiProvider>
    </ShellDataProvider>
  );
}

