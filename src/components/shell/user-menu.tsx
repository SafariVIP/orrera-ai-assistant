"use client";

import { useRouter } from "next/navigation";
import { useRef } from "react";
import { ChevronsUpDown, Keyboard, LogIn, LogOut, Monitor, Moon, Settings, Sun } from "@/components/icons";
import { Avatar } from "@/components/ui/avatar";
import { Menu, MenuItem, MenuLabel, MenuRadioGroup, MenuRadioItem, MenuSeparator } from "@/components/ui/menu";
import type { ThemePreference } from "@/lib/prefs";
import { useTheme } from "@/lib/theme/use-theme";
import { useShellData, useShellUi } from "./shell-context";

function parseTheme(value: string): ThemePreference {
  return value === "light" || value === "dark" ? value : "system";
}

/** Signs out with a plain form POST so it works even if client JavaScript is unavailable. */
export function signOut() {
  const form = document.createElement("form");
  form.method = "post";
  form.action = "/auth/signout";
  document.body.appendChild(form);
  form.submit();
}

export function UserMenu() {
  const { user } = useShellData();
  const ui = useShellUi();
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const triggerRef = useRef<HTMLButtonElement>(null);

  const origin = () => {
    const rect = triggerRef.current?.getBoundingClientRect();
    return rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : undefined;
  };

  return (
    <Menu
      align="start"
      side="top"
      className="w-64"
      trigger={
        <button
          ref={triggerRef}
          type="button"
          aria-label={`Account menu for ${user.name}`}
          className="sb-item flex h-12 w-full items-center gap-3 rounded-xl px-2 text-left outline-none transition-colors hover:bg-accent/60 focus-visible:ring-[3px] focus-visible:ring-ring/40 data-[state=open]:bg-accent"
        >
          <Avatar name={user.name} src={user.avatarUrl} size={32} />
          <span className="sb-label min-w-0 flex-1">
            <span className="block truncate text-sm font-medium leading-tight">{user.name}</span>
            <span className="block truncate text-xs leading-tight text-muted-foreground">{user.preview ? "Preview mode" : (user.email ?? "Signed in")}</span>
          </span>
          <ChevronsUpDown className="sb-label size-4 shrink-0 text-muted-foreground" />
        </button>
      }
    >
      <div className="px-2.5 pb-1 pt-1.5">
        <p className="truncate text-sm font-medium">{user.name}</p>
        <p className="truncate text-xs text-muted-foreground">{user.preview ? "Not signed in (UI preview)" : (user.email ?? "")}</p>
      </div>
      <MenuSeparator />
      <MenuItem icon={Settings} onSelect={() => router.push("/settings")}>
        Settings
      </MenuItem>
      <MenuItem icon={Keyboard} onSelect={() => ui.setShortcutsOpen(true)} shortcut="?">
        Keyboard shortcuts
      </MenuItem>
      <MenuSeparator />
      <MenuLabel>Appearance</MenuLabel>
      <MenuRadioGroup value={theme} onValueChange={(value) => setTheme(parseTheme(value), origin())}>
        <MenuRadioItem value="light" icon={Sun}>
          Light
        </MenuRadioItem>
        <MenuRadioItem value="dark" icon={Moon}>
          Dark
        </MenuRadioItem>
        <MenuRadioItem value="system" icon={Monitor}>
          System
        </MenuRadioItem>
      </MenuRadioGroup>
      <MenuSeparator />
      {user.preview ? (
        <MenuItem icon={LogIn} onSelect={() => router.push("/login")}>
          Sign in
        </MenuItem>
      ) : (
        <MenuItem icon={LogOut} onSelect={signOut}>
          Sign out
        </MenuItem>
      )}
    </Menu>
  );
}
