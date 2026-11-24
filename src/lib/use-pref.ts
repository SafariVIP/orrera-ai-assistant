"use client";

import { useSyncExternalStore } from "react";
import type { Pref } from "./prefs";

export function usePref<T>(pref: Pref<T>): T {
  return useSyncExternalStore(pref.subscribe, pref.get, pref.getServer);
}
