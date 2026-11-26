import { z } from "zod";
import { webSourceSchema } from "@/lib/web/types";

const uuid = z.string().uuid();
const safeText = (max: number) => z.string().max(max);

export const attachmentMetaSchema = z.object({
  id: uuid,
  name: safeText(255).min(1),
  size: z.number().int().positive().max(52_428_800),
  type: safeText(160),
  projectId: uuid.optional(),
}).strict();

export const messageSyncSchema = z.object({
  id: uuid,
  role: z.enum(["user", "assistant"]),
  text: safeText(32_000),
  createdAt: z.number().int().nonnegative(),
  status: z.enum(["done", "streaming", "error", "stopped"]),
  error: z.object({ code: safeText(80), message: safeText(500) }).strict().optional(),
  attachments: z.array(attachmentMetaSchema).max(10).optional(),
  model: safeText(120).optional(),
  webSearch: z.boolean().optional(),
  sources: z.array(webSourceSchema).max(20).optional(),
  searchQueries: z.array(safeText(500)).max(5).optional(),
  searchRetrievedAt: z.string().datetime().optional(),
}).strict().superRefine((message, context) => {
  if (message.role === "assistant" && (message.attachments?.length ?? 0) > 0) {
    context.addIssue({ code: "custom", message: "Attachments can only be linked to user messages.", path: ["attachments"] });
  }
});

export const conversationSyncSchema = z.object({
  id: uuid,
  title: safeText(200).min(1),
  createdAt: z.number().int().nonnegative(),
  updatedAt: z.number().int().nonnegative(),
  pinned: z.boolean().optional(),
  model: safeText(120).optional(),
  projectId: uuid.optional(),
  workspaceId: safeText(120).optional(),
  messages: z.array(messageSyncSchema).max(50),
}).strict();

export const projectSyncSchema = z.object({
  id: uuid,
  name: safeText(80).min(1),
  description: safeText(280),
  instructions: safeText(8_000),
  color: z.enum(["jade", "amber", "sky", "rose", "violet", "slate"]),
  createdAt: z.number().int().nonnegative(),
  updatedAt: z.number().int().nonnegative(),
}).strict();

export const savedItemSyncSchema = z.object({
  id: uuid,
  key: safeText(240).min(1),
  kind: z.enum(["response", "code"]),
  title: safeText(240).min(1),
  content: safeText(200_000),
  language: safeText(80).optional(),
  conversationId: uuid.optional(),
  createdAt: z.number().int().nonnegative(),
}).strict();

export const userPreferencesSchema = z.object({
  theme: z.enum(["light", "dark", "system"]),
  defaultModel: safeText(120),
  customInstructions: safeText(3_000),
  language: safeText(35).min(2),
  webSearch: z.boolean(),
  saveHistory: z.boolean(),
  privacyPreferences: z.record(z.string().max(80), z.boolean()).default({}),
}).strict();

export const syncRequestSchema = z.object({
  conversations: z.array(conversationSyncSchema).max(1).default([]),
  deletedConversationIds: z.array(uuid).max(100).default([]),
  deletedMessageIds: z.array(uuid).max(500).default([]),
  projects: z.array(projectSyncSchema).max(1).default([]),
  deletedProjectIds: z.array(uuid).max(100).default([]),
  saved: z.array(savedItemSyncSchema).max(1).default([]),
  deletedSavedIds: z.array(uuid).max(200).default([]),
  preferences: userPreferencesSchema.optional(),
}).strict();

export type UserPreferencesRecord = z.infer<typeof userPreferencesSchema>;
export type SyncRequest = z.infer<typeof syncRequestSchema>;
