/**
 * Hand-off between pages and the home composer (Explore, Projects, suggestion
 * cards). In memory only; consumed by the composer, which bumps `nonce` readers.
 */
export type Draft = {
  text: string;
  workspaceId?: string;
  projectId?: string;
  /** Increases on every seed so the composer can tell a new seed from a re-render. */
  nonce: number;
};

let draft: Draft = { text: "", nonce: 0 };
const listeners = new Set<() => void>();

export const draftStore = {
  get: () => draft,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  /** Seeds the composer: text and/or chat context (workspace, project). */
  seed(input: { text?: string; workspaceId?: string; projectId?: string }) {
    draft = {
      text: input.text ?? "",
      ...(input.workspaceId ? { workspaceId: input.workspaceId } : {}),
      ...(input.projectId ? { projectId: input.projectId } : {}),
      nonce: draft.nonce + 1,
    };
    for (const l of listeners) l();
  },
  /** Replaces the composer text but keeps workspace/project context. */
  setText(text: string) {
    draft = { ...draft, text, nonce: draft.nonce + 1 };
    for (const l of listeners) l();
  },
  /** Removes one piece of chat context (the user dismissed its chip). */
  clear(which: "workspace" | "project") {
    const next: Draft = { ...draft };
    if (which === "workspace") delete next.workspaceId;
    else delete next.projectId;
    draft = next;
    for (const l of listeners) l();
  },
  /** Forgets everything after a message was sent. */
  reset() {
    draft = { text: "", nonce: draft.nonce };
    for (const l of listeners) l();
  },
};
