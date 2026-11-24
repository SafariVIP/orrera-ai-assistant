"use client";

import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { OPTIMISTIC_HOME, optimisticConversation } from "./active";
import { isChatPath, parseConversationId } from "./route-utils";
import { useChatStore } from "./use-chat-store";

/**
 * Which conversation the chat surface shows. The URL is the source of truth;
 * the optimistic override only bridges the gap until navigation completes.
 */
export function useActiveConversation() {
  const pathname = usePathname();
  const optimistic = useSyncExternalStore(optimisticConversation.subscribe, optimisticConversation.get, () => null);
  const chatRoute = isChatPath(pathname);
  const routeId = parseConversationId(pathname);
  const id = !chatRoute ? null : optimistic === OPTIMISTIC_HOME ? null : (optimistic ?? routeId);
  const ready = useChatStore((s) => s.ready);
  const conversation = useChatStore((s) => (id ? s.conversations.find((c) => c.id === id) : undefined));
  return { id, conversation, ready, chatRoute, routeId, isHome: chatRoute && id === null };
}
