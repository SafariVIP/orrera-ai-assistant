import type { Conversation, Message, Project, SavedItem } from "@/lib/chat/types";
import type { UserPreferences } from "@/lib/prefs";
import { normalizeWebSources } from "@/lib/web/types";

type Row = Record<string, unknown>;

const asObject = (value: unknown): Row => (typeof value === "object" && value !== null && !Array.isArray(value) ? value as Row : {});
const asText = (value: unknown, fallback = "") => typeof value === "string" ? value : fallback;
const asMillis = (value: unknown) => {
  if (typeof value === "number") return value;
  if (typeof value !== "string") return 0;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
};
const asIso = (value: number) => new Date(value).toISOString();

export type DataSnapshot = {
  userId: string;
  conversations: Conversation[];
  projects: Project[];
  saved: SavedItem[];
  preferences: UserPreferences | null;
  profile: { displayName: string | null; avatarPath: string | null };
};

export function decodeSnapshot(input: {
  userId: string;
  conversations: Row[];
  messages: Row[];
  projects: Row[];
  instructions: Row[];
  saved: Row[];
  preferences: Row | null;
  profile: Row | null;
}): DataSnapshot {
  const messagesByConversation = new Map<string, Message[]>();
  for (const row of input.messages) {
    const conversationId = asText(row.conversation_id);
    const parts = asObject(row.parts);
    const maybeAttachments = Array.isArray(parts.attachments) ? parts.attachments : [];
    const attachments = maybeAttachments.flatMap((item) => {
      const value = asObject(item);
      if (typeof value.id !== "string" || typeof value.name !== "string" || typeof value.size !== "number" || typeof value.type !== "string") return [];
      return [{ id: value.id, name: value.name, size: value.size, type: value.type }];
    });
    const status = row.status === "error" || row.status === "stopped" ? row.status : row.status === "streaming" ? "stopped" : "done";
    const errorRow = asObject(row.error_json);
    const message: Message = {
      id: asText(row.id),
      role: row.role === "model" ? "assistant" : "user",
      text: asText(row.text_content),
      createdAt: asMillis(row.created_at),
      status,
      ...(Object.keys(errorRow).length && typeof errorRow.code === "string" && typeof errorRow.message === "string"
        ? { error: { code: errorRow.code, message: errorRow.message } }
        : {}),
      ...(attachments.length ? { attachments } : {}),
      ...(typeof row.model === "string" ? { model: row.model } : {}),
      ...(parts.webSearch === true ? { webSearch: true } : {}),
      ...(normalizeWebSources(parts.sources).length ? { sources: normalizeWebSources(parts.sources) } : {}),
      ...(Array.isArray(parts.searchQueries) ? { searchQueries: parts.searchQueries.filter((query): query is string => typeof query === "string").slice(0, 5) } : {}),
      ...(typeof parts.searchRetrievedAt === "string" && Number.isFinite(Date.parse(parts.searchRetrievedAt)) ? { searchRetrievedAt: parts.searchRetrievedAt } : {}),
    };
    const group = messagesByConversation.get(conversationId) ?? [];
    group.push(message);
    messagesByConversation.set(conversationId, group);
  }

  const projectInstructions = new Map(input.instructions.map((row) => [asText(row.project_id), asText(row.instructions)]));
  const projects: Project[] = input.projects.map((row) => {
    const createdAt = asMillis(row.created_at);
    const color = ["jade", "amber", "sky", "rose", "violet", "slate"].includes(asText(row.color)) ? asText(row.color) : "slate";
    return {
      id: asText(row.id),
      name: asText(row.name, "Untitled project"),
      description: asText(row.description),
      instructions: projectInstructions.get(asText(row.id)) ?? "",
      color: color as Project["color"],
      createdAt,
      updatedAt: asMillis(row.updated_at) || createdAt,
    };
  });

  const conversations: Conversation[] = input.conversations.map((row) => {
    const createdAt = asMillis(row.created_at);
    return {
      id: asText(row.id),
      title: asText(row.title, "New conversation"),
      createdAt,
      updatedAt: asMillis(row.updated_at) || createdAt,
      ...(row.pinned === true ? { pinned: true } : {}),
      ...(typeof row.model === "string" ? { model: row.model } : {}),
      ...(typeof row.project_id === "string" ? { projectId: row.project_id } : {}),
      ...(typeof row.workspace_id === "string" ? { workspaceId: row.workspace_id } : {}),
      messages: (messagesByConversation.get(asText(row.id)) ?? []).sort((a, b) => a.createdAt - b.createdAt),
    };
  }).sort((a, b) => b.updatedAt - a.updatedAt);

  const saved: SavedItem[] = input.saved.map((row) => ({
    id: asText(row.id),
    key: asText(row.item_key),
    kind: row.kind === "code" ? "code" as const : "response" as const,
    title: asText(row.title, "Saved item"),
    content: asText(row.content),
    ...(typeof row.language === "string" ? { language: row.language } : {}),
    ...(typeof row.conversation_id === "string" ? { conversationId: row.conversation_id } : {}),
    createdAt: asMillis(row.created_at),
  })).sort((a, b) => b.createdAt - a.createdAt);

  const preferenceRow = input.preferences;
  const preferences: UserPreferences | null = preferenceRow ? {
    theme: preferenceRow.theme === "light" || preferenceRow.theme === "dark" ? preferenceRow.theme : "system",
    defaultModel: asText(preferenceRow.default_model),
    customInstructions: asText(preferenceRow.custom_instructions),
    language: asText(preferenceRow.language, "en"),
    webSearch: preferenceRow.web_search === true,
    saveHistory: preferenceRow.save_history !== false,
    privacyPreferences: Object.fromEntries(Object.entries(asObject(preferenceRow.privacy_preferences)).filter((entry): entry is [string, boolean] => typeof entry[1] === "boolean")),
  } : null;

  return {
    userId: input.userId,
    conversations,
    projects,
    saved,
    preferences,
    profile: {
      displayName: typeof input.profile?.display_name === "string" ? input.profile.display_name : null,
      avatarPath: typeof input.profile?.avatar_path === "string" ? input.profile.avatar_path : null,
    },
  };
}

export function encodeConversation(conversation: Conversation, userId: string) {
  return {
    conversation: {
      id: conversation.id,
      user_id: userId,
      title: conversation.title,
      model: conversation.model ?? null,
      project_id: conversation.projectId ?? null,
      workspace_id: conversation.workspaceId ?? null,
      pinned: conversation.pinned === true,
      created_at: asIso(conversation.createdAt),
      updated_at: asIso(conversation.updatedAt),
    },
    messages: conversation.messages.map((message) => ({
      id: message.id,
      conversation_id: conversation.id,
      user_id: userId,
      role: (message.role === "assistant" ? "model" : "user") as "model" | "user",
      parts: {
        attachments: message.attachments ?? [],
        ...(message.webSearch ? { webSearch: true } : {}),
        ...(message.sources ? { sources: message.sources } : {}),
        ...(message.searchQueries ? { searchQueries: message.searchQueries } : {}),
        ...(message.searchRetrievedAt ? { searchRetrievedAt: message.searchRetrievedAt } : {}),
      },
      text_content: message.text,
      model: message.model ?? null,
      status: message.status,
      error_json: message.error ?? null,
      created_at: asIso(message.createdAt),
    })),
  };
}

export function encodeProject(project: Project, userId: string) {
  return {
    project: {
      id: project.id,
      user_id: userId,
      name: project.name,
      description: project.description,
      color: project.color,
      created_at: asIso(project.createdAt),
      updated_at: asIso(project.updatedAt),
    },
    instructions: {
      project_id: project.id,
      user_id: userId,
      instructions: project.instructions,
      updated_at: asIso(project.updatedAt),
    },
  };
}

export function encodeSavedItem(item: SavedItem, userId: string) {
  return {
    id: item.id,
    user_id: userId,
    item_key: item.key,
    kind: item.kind,
    title: item.title,
    content: item.content,
    language: item.language ?? null,
    conversation_id: item.conversationId ?? null,
    created_at: asIso(item.createdAt),
  };
}

export function encodePreferences(preferences: UserPreferences, userId: string) {
  return {
    user_id: userId,
    theme: preferences.theme,
    default_model: preferences.defaultModel,
    custom_instructions: preferences.customInstructions,
    language: preferences.language,
    web_search: preferences.webSearch,
    save_history: preferences.saveHistory,
    privacy_preferences: preferences.privacyPreferences,
  };
}
