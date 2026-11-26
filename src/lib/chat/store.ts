import { BRAND } from "@/config/brand";
import { MAX_MESSAGE_CHARS } from "@/config/capabilities";
import { ChatClientError, streamChat } from "./client";
import { buildHistory } from "./history";
import { newId } from "./ids";
import { buildSampleData } from "./sample-data";
import { deriveTitle } from "./title";
import { normalizeWebSources } from "@/lib/web/types";
import {
  PROJECT_COLORS,
  type AttachmentMeta,
  type Conversation,
  type Message,
  type PersistedState,
  type Project,
  type ProjectColor,
  type SavedItem,
} from "./types";

export type ChatState = {
  /** False until the browser has loaded persisted data (server render and first paint). */
  ready: boolean;
  conversations: Conversation[];
  projects: Project[];
  saved: SavedItem[];
};

export type RunContext = {
  model?: string;
  systemInstruction?: string;
  webSearch?: boolean;
  /** "unavailable" means the backend is known not to work (e.g. UI preview without Supabase). */
  backend: "ready" | "unavailable";
  /** Error code recorded when the backend is unavailable. Defaults to PREVIEW_MODE. */
  unavailableCode?: "PREVIEW_MODE" | "GEMINI_MISSING";
};

export type SendInput = RunContext & {
  conversationId?: string;
  text: string;
  attachments?: AttachmentMeta[];
  projectId?: string;
  workspaceId?: string;
};

export type SendOutcome =
  | { ok: true; conversationId: string; done: Promise<void> }
  | { ok: false; reason: "empty" | "too_long" | "busy" | "not_found" };

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export type StoreDeps = {
  /** `null` disables persistence. Defaults to window.localStorage in the browser. */
  storage?: StorageLike | null;
  now?: () => number;
  id?: () => string;
  stream?: typeof streamChat;
};

const FLUSH_MS = 40;
const PERSIST_MS = 400;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, fallback = ""): string => (typeof v === "string" ? v : fallback);
const num = (v: unknown, fallback: number): number => (typeof v === "number" && Number.isFinite(v) ? v : fallback);

function sanitizeMessage(raw: unknown): Message | null {
  if (!isRecord(raw)) return null;
  const role = raw.role === "user" || raw.role === "assistant" ? raw.role : null;
  const id = str(raw.id);
  if (!role || !id) return null;
  let status: Message["status"] =
    raw.status === "done" || raw.status === "error" || raw.status === "stopped" || raw.status === "streaming"
      ? raw.status
      : "done";
  // A message still "streaming" after a reload lost its connection.
  if (status === "streaming") status = "stopped";
  const message: Message = { id, role, text: str(raw.text), createdAt: num(raw.createdAt, 0), status };
  if (isRecord(raw.error)) message.error = { code: str(raw.error.code, "INTERNAL"), message: str(raw.error.message) };
  if (typeof raw.model === "string") message.model = raw.model;
  if (raw.webSearch === true) message.webSearch = true;
  const sources = normalizeWebSources(raw.sources);
  if (sources.length) message.sources = sources;
  if (Array.isArray(raw.searchQueries)) message.searchQueries = raw.searchQueries.filter((query): query is string => typeof query === "string").slice(0, 5);
  if (typeof raw.searchRetrievedAt === "string" && Number.isFinite(Date.parse(raw.searchRetrievedAt))) message.searchRetrievedAt = raw.searchRetrievedAt;
  if (Array.isArray(raw.attachments)) {
    message.attachments = raw.attachments.flatMap((a): AttachmentMeta[] =>
      isRecord(a) && typeof a.id === "string" && typeof a.name === "string"
        ? [{ id: a.id, name: a.name, size: num(a.size, 0), type: str(a.type) }]
        : [],
    );
  }
  return message;
}

function sanitizeConversation(raw: unknown): Conversation | null {
  if (!isRecord(raw)) return null;
  const id = str(raw.id);
  if (!id) return null;
  const messages = Array.isArray(raw.messages) ? raw.messages.flatMap((m) => sanitizeMessage(m) ?? []) : [];
  const createdAt = num(raw.createdAt, Date.now());
  const conversation: Conversation = {
    id,
    title: str(raw.title, "New chat") || "New chat",
    createdAt,
    updatedAt: num(raw.updatedAt, createdAt),
    messages,
  };
  if (raw.pinned === true) conversation.pinned = true;
  if (raw.sample === true) conversation.sample = true;
  for (const k of ["model", "projectId", "workspaceId"] as const) {
    const v = raw[k];
    if (typeof v === "string" && v) conversation[k] = v;
  }
  return conversation;
}

function sanitizeProject(raw: unknown): Project | null {
  if (!isRecord(raw)) return null;
  const id = str(raw.id);
  if (!id) return null;
  const color = PROJECT_COLORS.find((c) => c === raw.color) ?? "slate";
  const createdAt = num(raw.createdAt, Date.now());
  const project: Project = {
    id,
    name: str(raw.name, "Untitled project") || "Untitled project",
    description: str(raw.description),
    instructions: str(raw.instructions),
    color,
    createdAt,
    updatedAt: num(raw.updatedAt, createdAt),
  };
  if (raw.sample === true) project.sample = true;
  return project;
}

function sanitizeSaved(raw: unknown): SavedItem | null {
  if (!isRecord(raw)) return null;
  const id = str(raw.id);
  const key = str(raw.key);
  if (!id || !key) return null;
  const item: SavedItem = {
    id,
    key,
    kind: raw.kind === "code" ? "code" : "response",
    title: str(raw.title, "Saved item"),
    content: str(raw.content),
    createdAt: num(raw.createdAt, Date.now()),
  };
  if (typeof raw.language === "string") item.language = raw.language;
  if (typeof raw.conversationId === "string") item.conversationId = raw.conversationId;
  if (raw.sample === true) item.sample = true;
  return item;
}

export function parsePersisted(raw: string | null): PersistedState | null {
  if (!raw) return null;
  try {
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data) || data.version !== 1) return null;
    return {
      version: 1,
      conversations: Array.isArray(data.conversations) ? data.conversations.flatMap((c) => sanitizeConversation(c) ?? []) : [],
      projects: Array.isArray(data.projects) ? data.projects.flatMap((p) => sanitizeProject(p) ?? []) : [],
      saved: Array.isArray(data.saved) ? data.saved.flatMap((s) => sanitizeSaved(s) ?? []) : [],
      sampleSeeded: data.sampleSeeded === true,
    };
  } catch {
    return null;
  }
}

function isAbortError(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { name?: unknown }).name === "AbortError";
}

/**
 * Client-side chat state and streaming lifecycle. localStorage is a
 * per-account browser cache; `src/lib/persistence/client-sync.ts` hydrates it
 * from and syncs changes to the authenticated Supabase account.
 */
export function createChatStore(deps: StoreDeps = {}) {
  const now = deps.now ?? Date.now;
  const makeId = deps.id ?? newId;
  const stream = deps.stream ?? streamChat;
  let storageKey = `${BRAND.storageNamespace}:data:v1`;
  const legacyStorageKey = storageKey;

  const getStorage = (): StorageLike | null => {
    if (deps.storage !== undefined) return deps.storage;
    try {
      return typeof window !== "undefined" ? window.localStorage : null;
    } catch {
      return null; // storage blocked (private mode, disabled cookies)
    }
  };

  const serverState: ChatState = { ready: false, conversations: [], projects: [], saved: [] };
  let state: ChatState = serverState;
  let sampleSeeded = false;
  let listenersAttached = false;

  const listeners = new Set<() => void>();
  const controllers = new Map<string, AbortController>(); // assistant message id -> controller
  const pending = new Map<string, { conversationId: string; text: string }>(); // unflushed stream chunks
  let flushTimer: ReturnType<typeof setTimeout> | undefined;
  let persistTimer: ReturnType<typeof setTimeout> | undefined;

  const emit = () => {
    for (const listener of listeners) listener();
  };

  const serialize = (): string => {
    const data: PersistedState = {
      version: 1,
      conversations: state.conversations.map((conversation) => ({
        ...conversation,
        messages: conversation.messages.map((message) => {
          const persisted = { ...message };
          delete persisted.searchSuggestionsHtml;
          return persisted;
        }),
      })),
      projects: state.projects,
      saved: state.saved,
      sampleSeeded,
    };
    return JSON.stringify(data);
  };

  function flushPersist() {
    if (persistTimer) clearTimeout(persistTimer);
    persistTimer = undefined;
    if (!state.ready) return;
    const storage = getStorage();
    if (!storage) return;
    try {
      storage.setItem(storageKey, serialize());
    } catch {
      // Quota exceeded or storage blocked: keep working in memory.
    }
  }

  function persistSoon() {
    if (persistTimer) return;
    persistTimer = setTimeout(flushPersist, PERSIST_MS);
  }

  function commit(next: ChatState, persist = true) {
    state = next;
    emit();
    if (persist) persistSoon();
  }

  function updateConversation(id: string, fn: (c: Conversation) => Conversation) {
    commit({ ...state, conversations: state.conversations.map((c) => (c.id === id ? fn(c) : c)) });
  }

  function flushPending() {
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = undefined;
    if (pending.size === 0) return;
    const batch = [...pending.entries()];
    pending.clear();
    let conversations = state.conversations;
    for (const [messageId, chunk] of batch) {
      conversations = conversations.map((c) =>
        c.id === chunk.conversationId
          ? { ...c, messages: c.messages.map((m) => (m.id === messageId ? { ...m, text: m.text + chunk.text } : m)) }
          : c,
      );
    }
    commit({ ...state, conversations });
  }

  function queueText(conversationId: string, messageId: string, text: string) {
    const existing = pending.get(messageId);
    pending.set(messageId, { conversationId, text: (existing?.text ?? "") + text });
    flushTimer ??= setTimeout(flushPending, FLUSH_MS);
  }

  function finish(
    conversationId: string,
    messageId: string,
    patch: Pick<Message, "status"> & Partial<Pick<Message, "error" | "model">>,
  ) {
    updateConversation(conversationId, (c) => ({
      ...c,
      updatedAt: now(),
      messages: c.messages.map((m) => {
        if (m.id !== messageId) return m;
        const next: Message = { ...m, status: patch.status };
        if (patch.error) next.error = patch.error;
        else delete next.error;
        if (patch.model) next.model = patch.model;
        return next;
      }),
    }));
    flushPersist();
  }

  async function run(conversationId: string, assistantId: string, ctx: RunContext): Promise<void> {
    const conversation = state.conversations.find((c) => c.id === conversationId);
    if (!conversation) return;

    if (ctx.backend === "unavailable") {
      finish(conversationId, assistantId, {
        status: "error",
        error: {
          code: ctx.unavailableCode ?? "PREVIEW_MODE",
          message: "Replies are off until Supabase and an AI provider are configured.",
        },
      });
      return;
    }

    const history = buildHistory(conversation.messages.filter((m) => m.id !== assistantId));
    if (history[history.length - 1]?.role !== "user") {
      finish(conversationId, assistantId, {
        status: "error",
        error: { code: "BAD_REQUEST", message: "There is nothing to send." },
      });
      return;
    }

    const controller = new AbortController();
    controllers.set(assistantId, controller);
    let model: string | undefined;
    try {
      for await (const event of stream({
        messages: history,
        model: ctx.model,
        systemInstruction: ctx.systemInstruction,
        webSearch: ctx.webSearch,
        signal: controller.signal,
      })) {
        if (event.type === "start") {
          model = event.model;
        } else if (event.type === "text") {
          queueText(conversationId, assistantId, event.text);
        } else if (event.type === "sources") {
          updateConversation(conversationId, (c) => ({
            ...c,
            messages: c.messages.map((message) => message.id === assistantId
              ? {
                  ...message,
                  sources: event.sources,
                  searchQueries: event.queries,
                  searchRetrievedAt: event.retrievedAt,
                  ...(event.suggestionsHtml ? { searchSuggestionsHtml: event.suggestionsHtml } : {}),
                }
              : message),
          }));
        } else if (event.type === "error") {
          flushPending();
          finish(conversationId, assistantId, { status: "error", error: { code: event.code, message: event.message }, model });
          return;
        } else {
          break; // "done"
        }
      }
      flushPending();
      const message = state.conversations
        .find((c) => c.id === conversationId)
        ?.messages.find((m) => m.id === assistantId);
      if (!message?.text.trim()) {
        finish(conversationId, assistantId, {
          status: "error",
          error: { code: "EMPTY_RESPONSE", message: "The model returned an empty response." },
          model,
        });
      } else {
        finish(conversationId, assistantId, { status: "done", model });
      }
    } catch (err) {
      flushPending();
      if (isAbortError(err)) {
        finish(conversationId, assistantId, { status: "stopped", model });
      } else if (err instanceof ChatClientError) {
        finish(conversationId, assistantId, { status: "error", error: { code: err.code, message: err.message }, model });
      } else {
        finish(conversationId, assistantId, {
          status: "error",
          error: { code: "INTERNAL", message: "Something went wrong. Please try again." },
          model,
        });
      }
    } finally {
      controllers.delete(assistantId);
    }
  }

  const placeholder = (model?: string, webSearch = false): Message => ({
    id: makeId(),
    role: "assistant",
    text: "",
    createdAt: now() + 1,
    status: "streaming",
    ...(model ? { model } : {}),
    ...(webSearch ? { webSearch: true } : {}),
  });

  const isStreaming = (c: Conversation) => c.messages.some((m) => m.status === "streaming");

  function load() {
    const storage = getStorage();
    if (!storage) return null;
    try {
      return parsePersisted(storage.getItem(storageKey));
    } catch {
      return null;
    }
  }

  function attachListeners() {
    if (listenersAttached || typeof window === "undefined") return;
    listenersAttached = true;
    window.addEventListener("pagehide", flushPersist);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") flushPersist();
    });
    // Keep tabs in sync, but never overwrite state while this tab is streaming.
    window.addEventListener("storage", (event) => {
      if (event.key !== storageKey || controllers.size > 0) return;
      const loaded = parsePersisted(event.newValue);
      if (loaded) {
        sampleSeeded = loaded.sampleSeeded;
        commit({ ready: true, conversations: loaded.conversations, projects: loaded.projects, saved: loaded.saved }, false);
      }
    });
  }

  const store = {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getState: () => state,
    getServerState: () => serverState,

    /** Loads persisted data (browser only). Optionally seeds sample data once. */
    init(options: { seedSamples?: boolean; deferReady?: boolean } = {}) {
      if (state.ready) return;
      const loaded = load();
      sampleSeeded = loaded?.sampleSeeded ?? false;
      let next: ChatState = {
        ready: !options.deferReady,
        conversations: loaded?.conversations ?? [],
        projects: loaded?.projects ?? [],
        saved: loaded?.saved ?? [],
      };
      if (options.seedSamples && !sampleSeeded) {
        const sample = buildSampleData(now());
        next = {
          ready: !options.deferReady,
          conversations: [...next.conversations, ...sample.conversations],
          projects: [...next.projects, ...sample.projects],
          saved: [...next.saved, ...sample.saved],
        };
        sampleSeeded = true;
      }
      commit(next, !options.deferReady);
      attachListeners();
    },

    /** Switches the browser cache to an account-specific key after server auth. */
    bindAccount(userId: string) {
      if (!/^[0-9a-f-]{36}$/i.test(userId)) throw new Error("Invalid user ID.");
      storageKey = `${legacyStorageKey}:${userId}`;
      const storage = getStorage();
      try {
        const loaded = storage ? parsePersisted(storage.getItem(storageKey)) : null;
        if (loaded) {
          sampleSeeded = loaded.sampleSeeded;
          commit({ ready: false, conversations: loaded.conversations, projects: loaded.projects, saved: loaded.saved }, false);
        }
      } catch {
        // A blocked browser storage leaves the server as the source of truth.
      }
    },

    /** Installs a server snapshot (or migrated local data) and persists its cache. */
    hydrate(data: Pick<ChatState, "conversations" | "projects" | "saved">) {
      sampleSeeded = false;
      commit({ ready: true, conversations: data.conversations, projects: data.projects, saved: data.saved }, false);
      flushPersist();
    },

    getLegacySnapshot() {
      try {
        const storage = getStorage();
        return storage ? parsePersisted(storage.getItem(legacyStorageKey)) : null;
      } catch {
        return null;
      }
    },

    getConversation: (id: string) => state.conversations.find((c) => c.id === id),
    isStreaming: (id: string) => {
      const c = state.conversations.find((x) => x.id === id);
      return c ? isStreaming(c) : false;
    },

    send(input: SendInput): SendOutcome {
      const text = input.text.trim();
      const attachments = input.attachments?.length ? input.attachments : undefined;
      if (!text && !attachments) return { ok: false, reason: "empty" };
      if (text.length > MAX_MESSAGE_CHARS) return { ok: false, reason: "too_long" };

      let existing: Conversation | undefined;
      if (input.conversationId) {
        existing = state.conversations.find((c) => c.id === input.conversationId);
        if (!existing) return { ok: false, reason: "not_found" };
        if (isStreaming(existing)) return { ok: false, reason: "busy" };
      }

      const t = now();
      const userMessage: Message = {
        id: makeId(),
        role: "user",
        text,
        createdAt: t,
        status: "done",
        ...(attachments ? { attachments } : {}),
      };
      const assistant = placeholder(input.model, input.webSearch);

      let conversation: Conversation;
      if (existing) {
        conversation = {
          ...existing,
          updatedAt: t,
          ...(input.model ? { model: input.model } : {}),
          messages: [...existing.messages, userMessage, assistant],
        };
        commit({ ...state, conversations: state.conversations.map((c) => (c.id === conversation.id ? conversation : c)) });
      } else {
        conversation = {
          id: makeId(),
          title: deriveTitle(text || attachments?.[0]?.name || ""),
          createdAt: t,
          updatedAt: t,
          ...(input.model ? { model: input.model } : {}),
          ...(input.projectId ? { projectId: input.projectId } : {}),
          ...(input.workspaceId ? { workspaceId: input.workspaceId } : {}),
          messages: [userMessage, assistant],
        };
        commit({ ...state, conversations: [conversation, ...state.conversations] });
      }

      const done = run(conversation.id, assistant.id, input);
      return { ok: true, conversationId: conversation.id, done };
    },

    /** Replaces the last assistant reply with a fresh one (also used to retry failures). */
    regenerate(conversationId: string, ctx: RunContext): SendOutcome {
      const conversation = state.conversations.find((c) => c.id === conversationId);
      if (!conversation) return { ok: false, reason: "not_found" };
      if (isStreaming(conversation)) return { ok: false, reason: "busy" };
      const last = conversation.messages[conversation.messages.length - 1];
      if (!last) return { ok: false, reason: "empty" };
      const base = last.role === "assistant" ? conversation.messages.slice(0, -1) : conversation.messages;
      if (base[base.length - 1]?.role !== "user") return { ok: false, reason: "empty" };
      const assistant = placeholder(ctx.model, ctx.webSearch);
      commit({
        ...state,
        conversations: state.conversations.map((c) =>
          c.id === conversationId ? { ...c, updatedAt: now(), messages: [...base, assistant] } : c,
        ),
      });
      return { ok: true, conversationId, done: run(conversationId, assistant.id, ctx) };
    },

    stop(conversationId: string) {
      const conversation = state.conversations.find((c) => c.id === conversationId);
      if (!conversation) return;
      for (const m of conversation.messages) controllers.get(m.id)?.abort();
    },

    renameConversation(id: string, title: string) {
      const clean = title.replace(/\s+/g, " ").trim().slice(0, 120);
      if (!clean) return;
      updateConversation(id, (c) => ({ ...c, title: clean }));
    },

    togglePin(id: string) {
      updateConversation(id, (c) => {
        const next = { ...c };
        if (c.pinned) delete next.pinned;
        else next.pinned = true;
        return next;
      });
    },

    setConversationModel(id: string, model: string) {
      updateConversation(id, (c) => ({ ...c, model }));
    },

    deleteConversation(id: string) {
      store.stop(id);
      commit({ ...state, conversations: state.conversations.filter((c) => c.id !== id) });
      flushPersist();
    },

    deleteAll() {
      for (const c of state.conversations) store.stop(c.id);
      commit({ ...state, conversations: [], projects: [], saved: [] });
      flushPersist();
    },

    createProject(input: { name: string; description?: string; instructions?: string; color?: ProjectColor }): Project {
      const t = now();
      const project: Project = {
        id: makeId(),
        name: input.name.trim().slice(0, 80) || "Untitled project",
        description: (input.description ?? "").trim().slice(0, 280),
        instructions: (input.instructions ?? "").slice(0, 8000),
        color: input.color ?? "jade",
        createdAt: t,
        updatedAt: t,
      };
      commit({ ...state, projects: [project, ...state.projects] });
      return project;
    },

    updateProject(id: string, patch: Partial<Pick<Project, "name" | "description" | "instructions" | "color">>) {
      commit({
        ...state,
        projects: state.projects.map((p) =>
          p.id === id
            ? {
                ...p,
                ...(patch.name !== undefined ? { name: patch.name.trim().slice(0, 80) || p.name } : {}),
                ...(patch.description !== undefined ? { description: patch.description.trim().slice(0, 280) } : {}),
                ...(patch.instructions !== undefined ? { instructions: patch.instructions.slice(0, 8000) } : {}),
                ...(patch.color !== undefined ? { color: patch.color } : {}),
                updatedAt: now(),
              }
            : p,
        ),
      });
    },

    /** Removes a project; its chats stay and simply leave the project. */
    deleteProject(id: string) {
      commit({
        ...state,
        projects: state.projects.filter((p) => p.id !== id),
        conversations: state.conversations.map((c) => {
          if (c.projectId !== id) return c;
          const next = { ...c };
          delete next.projectId;
          return next;
        }),
      });
      flushPersist();
    },

    /** Adds the item, or removes it when its key is already saved. Returns the new saved state. */
    toggleSaved(item: Omit<SavedItem, "id" | "createdAt">): boolean {
      const existing = state.saved.find((s) => s.key === item.key);
      if (existing) {
        commit({ ...state, saved: state.saved.filter((s) => s.id !== existing.id) });
        return false;
      }
      commit({ ...state, saved: [{ ...item, id: makeId(), createdAt: now() }, ...state.saved] });
      return true;
    },

    removeSaved(id: string) {
      commit({ ...state, saved: state.saved.filter((s) => s.id !== id) });
    },

    hasSamples: () =>
      state.conversations.some((c) => c.sample) || state.projects.some((p) => p.sample) || state.saved.some((s) => s.sample),

    clearSamples() {
      for (const c of state.conversations) if (c.sample) store.stop(c.id);
      commit({
        ...state,
        conversations: state.conversations.filter((c) => !c.sample),
        projects: state.projects.filter((p) => !p.sample),
        saved: state.saved.filter((s) => !s.sample),
      });
      flushPersist();
    },

    exportJson(): string {
      return JSON.stringify(
        { exportedAt: new Date(now()).toISOString(), conversations: state.conversations, projects: state.projects, saved: state.saved },
        null,
        2,
      );
    },

    /** Writes pending changes immediately (tests, navigation away). */
    flush() {
      flushPending();
      flushPersist();
    },
  };

  return store;
}

export type ChatStore = ReturnType<typeof createChatStore>;

/** App-wide singleton. Safe to import on the server: it touches no browser API until init(). */
export const chatStore: ChatStore = createChatStore();
