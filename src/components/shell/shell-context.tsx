"use client";

import { createContext, useContext } from "react";
import type { ModelChoice, ServiceStatus, ShellUser } from "@/lib/chat/types";

/** Facts computed on the server (viewer, available models, service status). */
export type ShellData = { user: ShellUser; models: ModelChoice[]; status: ServiceStatus };

const DataContext = createContext<ShellData | null>(null);
export const ShellDataProvider = DataContext.Provider;

export function useShellData(): ShellData {
  const value = useContext(DataContext);
  if (!value) throw new Error("useShellData must be used inside the app shell.");
  return value;
}

/** Shell-level UI state and commands shared by the sidebar, top bar and palette. */
export type ShellUi = {
  paletteOpen: boolean;
  setPaletteOpen: (open: boolean) => void;
  shortcutsOpen: boolean;
  setShortcutsOpen: (open: boolean) => void;
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  /** Collapses/expands the docked sidebar on large screens, opens the drawer on small ones. */
  toggleSidebar: () => void;
  newChat: () => void;
  /** "⌘" on Apple platforms, "Ctrl" elsewhere. */
  modKey: string;
};

const UiContext = createContext<ShellUi | null>(null);
export const ShellUiProvider = UiContext.Provider;

export function useShellUi(): ShellUi {
  const value = useContext(UiContext);
  if (!value) throw new Error("useShellUi must be used inside the app shell.");
  return value;
}
