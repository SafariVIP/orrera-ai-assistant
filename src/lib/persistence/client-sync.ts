"use client";

import { BRAND } from "@/config/brand";
import { chatStore } from "@/lib/chat/store";
import type { Conversation, PersistedState, Project, SavedItem } from "@/lib/chat/types";
import {
  applyUserPreferences,
  DEFAULT_USER_PREFERENCES,
  readUserPreferences,
  subscribeUserPreferences,
  type UserPreferences,
} from "@/lib/prefs";
import type { DataSnapshot } from "./codec";
import type { SyncRequest } from "./schema";

type SyncSnapshot = Pick<DataSnapshot, "conversations" | "projects" | "saved"> & { preferences: UserPreferences };
type SyncErrorHandler = (message: string) => void;

const ownerKey = `${BRAND.storageNamespace}:account-owner`;
const legacyImportKey = (userId: string) => `${ownerKey}:legacy-import:${userId}`;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const usableConversations = (items: Conversation[]) => items.filter((item) => !item.sample);
const usableProjects = (items: Project[]) => items.filter((item) => !item.sample);
const usableSaved = (items: SavedItem[]) => items.filter((item) => !item.sample);

async function send(payload: SyncRequest, signal?: AbortSignal) {
  const body = JSON.stringify(payload);
  const response = await fetch("/api/data", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
    // Keep small last-minute changes alive during navigation/reload. Browsers
    // cap keepalive request bodies, so larger history batches use normal fetch.
    keepalive: new TextEncoder().encode(body).byteLength <= 60_000,
    signal,
  });
  if (response.ok) return;
  let message = "Your changes could not be saved to your account.";
  try {
    const data = await response.json() as { error?: { message?: string } };
    if (typeof data.error?.message === "string") message = data.error.message;
  } catch {
    // Keep safe copy for non-JSON proxy failures.
  }
  throw new Error(message);
}

function emptyPayload(): SyncRequest {
  return { conversations: [], deletedConversationIds: [], deletedMessageIds: [], projects: [], deletedProjectIds: [], saved: [], deletedSavedIds: [] };
}

async function writeConversation(conversation: Conversation, messages: Conversation["messages"], deletedMessageIds: string[] = [], signal?: AbortSignal, chunkSize = 1) {
  const messageChunks = messages.length ? Array.from({ length: Math.ceil(messages.length / chunkSize) }, (_, i) => messages.slice(i * chunkSize, (i + 1) * chunkSize)) : [[]];
  for (let i = 0; i < messageChunks.length; i++) {
    const payload = emptyPayload();
    payload.conversations = [{
      ...conversation,
      messages: (messageChunks[i] ?? []).map((message) => {
        const synced = { ...message };
        delete synced.searchSuggestionsHtml;
        return synced;
      }),
    }];
    if (i === messageChunks.length - 1) payload.deletedMessageIds = deletedMessageIds.slice(0, 500);
    await send(payload, signal);
  }
  for (let i = 500; i < deletedMessageIds.length; i += 500) {
    const payload = emptyPayload();
    payload.deletedMessageIds = deletedMessageIds.slice(i, i + 500);
    await send(payload, signal);
  }
}

async function writeProject(project: Project, signal?: AbortSignal) {
  const payload = emptyPayload();
  payload.projects = [project];
  await send(payload, signal);
}

async function writeSaved(item: SavedItem, signal?: AbortSignal) {
  const payload = emptyPayload();
  payload.saved = [item];
  await send(payload, signal);
}

async function importLegacy(snapshot: PersistedState | null, preferences: UserPreferences, signal: AbortSignal) {
  if (snapshot) {
    for (const project of usableProjects(snapshot.projects)) await writeProject(project, signal);
    if (preferences.saveHistory) {
      for (const conversation of usableConversations(snapshot.conversations)) {
        await writeConversation(conversation, conversation.messages, [], signal, 50);
      }
    }
    const saved = usableSaved(snapshot.saved).map((item) => {
      if (preferences.saveHistory || !item.conversationId) return item;
      const withoutConversation: SavedItem = { ...item };
      delete withoutConversation.conversationId;
      return withoutConversation;
    });
    for (const item of saved) await writeSaved(item, signal);
  }
  const payload = emptyPayload();
  payload.preferences = preferences;
  await send(payload, signal);
}

async function listAvailableFileIds(signal: AbortSignal): Promise<Set<string>> {
  const response = await fetch("/api/files", { cache: "no-store", signal });
  if (!response.ok) {
    throw new Error("Couldn't check your saved files before importing this browser's chat history.");
  }
  const result = await response.json() as { files?: Array<{ id?: unknown }> };
  return new Set((result.files ?? []).flatMap((file) => typeof file.id === "string" ? [file.id] : []));
}

function removeUnavailableLegacyAttachments(snapshot: PersistedState | null, availableIds: Set<string>) {
  let removedCount = 0;
  if (!snapshot) return { snapshot, removedCount };
  const conversations = snapshot.conversations.map((conversation) => ({
    ...conversation,
    messages: conversation.messages.map((message) => {
      if (!message.attachments?.length) return message;
      const attachments = message.attachments.filter((attachment) => availableIds.has(attachment.id));
      removedCount += message.attachments.length - attachments.length;
      if (attachments.length) return { ...message, attachments };
      const withoutAttachments = { ...message };
      delete withoutAttachments.attachments;
      return withoutAttachments;
    }),
  }));
  return { snapshot: { ...snapshot, conversations }, removedCount };
}

function toStoreSnapshot(snapshot: DataSnapshot, preferences: UserPreferences): SyncSnapshot {
  return {
    conversations: snapshot.conversations,
    projects: snapshot.projects,
    saved: snapshot.saved,
    preferences,
  };
}

export async function startAccountSync(userId: string, onError: SyncErrorHandler, externalSignal?: AbortSignal): Promise<() => void> {
  const controller = new AbortController();
  const signal = externalSignal ? AbortSignal.any([controller.signal, externalSignal]) : controller.signal;
  const legacy = chatStore.getLegacySnapshot();
  const legacyPreferences = readUserPreferences();
  let previousOwner: string | null = null;
  let legacyImportPending = false;
  try {
    previousOwner = window.localStorage.getItem(ownerKey);
    legacyImportPending = window.localStorage.getItem(legacyImportKey(userId)) === "pending";
  } catch {
    // The browser may block persistent storage; Supabase still works.
  }
  chatStore.bindAccount(userId);

  const response = await fetch("/api/data", { cache: "no-store", signal });
  if (!response.ok) throw new Error("Couldn't load your Supabase account data. Refresh to retry.");
  const remote = await response.json() as DataSnapshot;
  if (remote.userId !== userId) throw new Error("The account data response did not match the signed-in user.");

  const noRemoteRecords = remote.conversations.length === 0 && remote.projects.length === 0 && remote.saved.length === 0 && remote.preferences === null;
  const importBrowserData = legacyImportPending || (previousOwner === null && noRemoteRecords);
  const initialPreferences = importBrowserData ? legacyPreferences : (remote.preferences ?? DEFAULT_USER_PREFERENCES);
  let initial: SyncSnapshot;

  if (importBrowserData) {
    // Claim this one-time import before the first write. If the browser closes
    // or the network fails halfway through, the same user can safely retry the
    // idempotent upserts without another account importing this local data.
    try {
      window.localStorage.setItem(ownerKey, userId);
      window.localStorage.setItem(legacyImportKey(userId), "pending");
    } catch {
      // Without browser storage there is no legacy local cache to migrate.
    }
    const availableFileIds = await listAvailableFileIds(signal);
    const sanitizedLegacy = removeUnavailableLegacyAttachments(legacy, availableFileIds);
    if (sanitizedLegacy.removedCount > 0) {
      onError("Some older chat attachments weren't saved in your Supabase file library, so they couldn't be imported. Upload those files again to analyze them.");
    }
    await importLegacy(sanitizedLegacy.snapshot, initialPreferences, signal);
    const conversations = usableConversations(sanitizedLegacy.snapshot?.conversations ?? []);
    const projects = usableProjects(legacy?.projects ?? []);
    const saved = usableSaved(legacy?.saved ?? []).map((item) => {
      if (initialPreferences.saveHistory || !item.conversationId) return item;
      const withoutConversation: SavedItem = { ...item };
      delete withoutConversation.conversationId;
      return withoutConversation;
    });
    initial = { conversations, projects, saved, preferences: initialPreferences };
  } else {
    initial = toStoreSnapshot(remote, initialPreferences);
    if (!remote.preferences) {
      const payload = emptyPayload();
      payload.preferences = initialPreferences;
      await send(payload, signal);
    }
  }

  if (signal.aborted) throw new DOMException("Account sync was cancelled.", "AbortError");
  applyUserPreferences(initialPreferences);
  chatStore.hydrate(initial);
  try {
    window.localStorage.setItem(ownerKey, userId);
    window.localStorage.removeItem(legacyImportKey(userId));
  } catch {
    // Keep the in-memory account scope when storage is unavailable.
  }

  const baselineConversations = new Map((importBrowserData && !initialPreferences.saveHistory ? [] : initial.conversations).map((item) => [item.id, item]));
  const baselineProjects = new Map(initial.projects.map((item) => [item.id, item]));
  const baselineSaved = new Map(initial.saved.map((item) => [item.id, item]));
  let baselinePreferences = initialPreferences;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let active = true;
  let saving = false;
  let failed = false;

  const sync = async () => {
    if (!active || saving) return;
    saving = true;
    try {
      const current = chatStore.getState();
      if (!current.ready) return;
      const currentPreferences = readUserPreferences();

      if (!same(currentPreferences, baselinePreferences)) {
        const payload = emptyPayload();
        payload.preferences = currentPreferences;
        await send(payload, signal);
        baselinePreferences = currentPreferences;
      }

      for (const project of usableProjects(current.projects)) {
        const baseline = baselineProjects.get(project.id);
        if (same(baseline, project)) continue;
        await writeProject(project, signal);
        baselineProjects.set(project.id, project);
      }

      if (currentPreferences.saveHistory) {
        for (const conversation of usableConversations(current.conversations)) {
          const baseline = baselineConversations.get(conversation.id);
          if (same(baseline, conversation)) continue;
          const oldMessages = new Map((baseline?.messages ?? []).map((item) => [item.id, item]));
          const messages = conversation.messages.filter((item) => !same(oldMessages.get(item.id), item));
          const currentMessageIds = new Set(conversation.messages.map((item) => item.id));
          const removed = (baseline?.messages ?? []).filter((item) => !currentMessageIds.has(item.id)).map((item) => item.id);
          await writeConversation(conversation, messages, removed, signal);
          baselineConversations.set(conversation.id, conversation);
        }
      }

      for (const item of usableSaved(current.saved)) {
        const baseline = baselineSaved.get(item.id);
        if (same(baseline, item)) continue;
        await writeSaved(item, signal);
        baselineSaved.set(item.id, item);
      }

      const currentConversationIds = new Set(current.conversations.filter((item) => !item.sample).map((item) => item.id));
      const deletedConversationIds = [...baselineConversations.keys()].filter((id) => !currentConversationIds.has(id));
      for (let i = 0; i < deletedConversationIds.length; i += 100) {
        const payload = emptyPayload();
        payload.deletedConversationIds = deletedConversationIds.slice(i, i + 100);
        await send(payload, signal);
        for (const id of payload.deletedConversationIds) baselineConversations.delete(id);
      }

      const currentProjectIds = new Set(current.projects.filter((item) => !item.sample).map((item) => item.id));
      const deletedProjectIds = [...baselineProjects.keys()].filter((id) => !currentProjectIds.has(id));
      for (let i = 0; i < deletedProjectIds.length; i += 100) {
        const payload = emptyPayload();
        payload.deletedProjectIds = deletedProjectIds.slice(i, i + 100);
        await send(payload, signal);
        for (const id of payload.deletedProjectIds) baselineProjects.delete(id);
      }

      const currentSavedIds = new Set(current.saved.filter((item) => !item.sample).map((item) => item.id));
      const deletedSavedIds = [...baselineSaved.keys()].filter((id) => !currentSavedIds.has(id));
      for (let i = 0; i < deletedSavedIds.length; i += 100) {
        const payload = emptyPayload();
        payload.deletedSavedIds = deletedSavedIds.slice(i, i + 100);
        await send(payload, signal);
        for (const id of payload.deletedSavedIds) baselineSaved.delete(id);
      }

      failed = false;
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = undefined;
    } catch (error) {
      if (!active || signal.aborted) return;
      const message = error instanceof Error ? error.message : "Your changes could not be saved to your account.";
      if (!failed) onError(message);
      failed = true;
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = setTimeout(() => void sync(), 4_000);
    } finally {
      saving = false;
    }
  };

  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void sync(), 650);
  };
  const unsubscribeStore = chatStore.subscribe(schedule);
  const unsubscribePreferences = subscribeUserPreferences(schedule);
  schedule();

  return () => {
    active = false;
    controller.abort();
    unsubscribeStore();
    unsubscribePreferences();
    if (timer) clearTimeout(timer);
    if (retryTimer) clearTimeout(retryTimer);
  };
}
