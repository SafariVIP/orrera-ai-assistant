/**
 * Optimistic "active conversation" override.
 *
 * Sending the first message creates a conversation and moves the URL from `/`
 * to `/chat/<id>` with history.pushState (no server round trip). Clicking a
 * conversation or "New chat" navigates with the router. In every case this
 * override makes the surface switch immediately; the shell clears it as soon
 * as the pathname changes, after which the URL is the single source of truth.
 */
/** Marker meaning "show the new-chat home even though the URL has not caught up yet". */
export const OPTIMISTIC_HOME = "__home__";

let optimisticId: string | null = null;
const listeners = new Set<() => void>();

export const optimisticConversation = {
  get: () => optimisticId,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  set(id: string | null) {
    if (optimisticId === id) return;
    optimisticId = id;
    for (const l of listeners) l();
  },
};
