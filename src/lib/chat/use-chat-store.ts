"use client";

import { useSyncExternalStore } from "react";
import { chatStore, type ChatState } from "./store";

/**
 * Subscribes to a slice of the conversation store.
 * The selector must return existing references (fields, `.find`), never fresh
 * arrays/objects, or React will re-render in a loop. Derive lists with useMemo.
 */
export function useChatStore<T>(selector: (state: ChatState) => T): T {
  return useSyncExternalStore(
    chatStore.subscribe,
    () => selector(chatStore.getState()),
    () => selector(chatStore.getServerState()),
  );
}
