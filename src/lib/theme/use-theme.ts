"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { themePref, type ThemePreference } from "@/lib/prefs";
import { usePref } from "@/lib/use-pref";

type ViewTransitionDocument = {
  startViewTransition?: (update: () => void) => { ready: Promise<void> };
};

const DARK_QUERY = "(prefers-color-scheme: dark)";
const prefersDark = () => window.matchMedia(DARK_QUERY).matches;

function applyResolved(dark: boolean) {
  const root = document.documentElement;
  root.classList.toggle("dark", dark);
  root.style.colorScheme = dark ? "dark" : "light";
}

function motionReduced(): boolean {
  return (
    document.documentElement.getAttribute("data-motion") === "reduced" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** Switches theme with a circular reveal from `origin` (View Transitions API) or a short colour fade. */
export function applyTheme(next: ThemePreference, origin?: { x: number; y: number }) {
  const root = document.documentElement;
  const dark = next === "dark" || (next === "system" && prefersDark());
  const wasDark = root.classList.contains("dark");
  themePref.set(next);
  if (dark === wasDark) return;

  if (motionReduced()) {
    applyResolved(dark);
    return;
  }

  const doc = document as unknown as ViewTransitionDocument;
  if (typeof doc.startViewTransition === "function") {
    const x = origin?.x ?? window.innerWidth / 2;
    const y = origin?.y ?? 0;
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    const transition = doc.startViewTransition(() => applyResolved(dark));
    transition.ready
      .then(() => {
        root.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
          { duration: 560, easing: "cubic-bezier(0.22, 1, 0.36, 1)", pseudoElement: "::view-transition-new(root)" },
        );
      })
      .catch(() => {});
    return;
  }

  root.classList.add("theme-switching");
  applyResolved(dark);
  window.setTimeout(() => root.classList.remove("theme-switching"), 420);
}

function subscribeSystem(callback: () => void) {
  const mq = window.matchMedia(DARK_QUERY);
  mq.addEventListener("change", callback);
  return () => mq.removeEventListener("change", callback);
}

export function useTheme() {
  const theme = usePref(themePref);
  const systemDark = useSyncExternalStore(subscribeSystem, prefersDark, () => false);
  const resolved: "light" | "dark" = theme === "system" ? (systemDark ? "dark" : "light") : theme;
  const setTheme = useCallback((next: ThemePreference, origin?: { x: number; y: number }) => applyTheme(next, origin), []);
  return { theme, resolved, setTheme };
}

/** Mount once: follows OS theme changes while the preference is "system". */
export function useSystemThemeSync() {
  useEffect(() => {
    const mq = window.matchMedia(DARK_QUERY);
    const onChange = () => {
      if (themePref.get() === "system") applyResolved(mq.matches);
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
}
