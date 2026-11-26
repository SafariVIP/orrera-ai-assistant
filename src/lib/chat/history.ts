import { MAX_MESSAGE_CHARS } from "@/config/capabilities";
import { MAX_CHAT_HISTORY_CHARS } from "@/lib/validation/chat";
import type { Message } from "./types";

export const MAX_HISTORY_MESSAGES = 100;

export type HistoryMessage = { role: "user" | "model"; content: string; attachmentIds?: string[] };

/**
 * Converts stored messages into the request shape of POST /api/chat.
 * - failed / empty / in-flight assistant messages are skipped
 * - consecutive messages of the same role are merged (Gemini expects alternation)
 * - each entry is capped to the server's per-message limit, the list to 100 entries
 * - the list always starts with a user message
 */
export function buildHistory(messages: readonly Message[]): HistoryMessage[] {
  const out: HistoryMessage[] = [];
  for (const m of messages) {
    const text = m.text.trim();
    const attachmentIds = m.role === "user" ? [...new Set(m.attachments?.map((attachment) => attachment.id) ?? [])] : [];
    if (!text && attachmentIds.length === 0) continue;
    if (m.role === "assistant" && m.status !== "done" && m.status !== "stopped") continue;
    const role = m.role === "user" ? "user" : "model";
    const content = text.slice(0, MAX_MESSAGE_CHARS);
    const last = out[out.length - 1];
    if (last && last.role === role) {
      last.content = [last.content, content].filter(Boolean).join("\n\n").slice(0, MAX_MESSAGE_CHARS);
      if (attachmentIds.length) last.attachmentIds = [...new Set([...(last.attachmentIds ?? []), ...attachmentIds])];
    } else {
      out.push({ role, content, ...(attachmentIds.length ? { attachmentIds } : {}) });
    }
  }
  let list = out.length > MAX_HISTORY_MESSAGES ? out.slice(out.length - MAX_HISTORY_MESSAGES) : out;
  while (list.length > 0 && list[0]?.role !== "user") list = list.slice(1);

  let totalChars = list.reduce((total, message) => total + message.content.length, 0);
  while (list.length > 1 && totalChars > MAX_CHAT_HISTORY_CHARS) {
    const removed = list.shift();
    if (removed) totalChars -= removed.content.length;
    while (list.length > 0 && list[0]?.role !== "user") list = list.slice(1);
    totalChars = list.reduce((total, message) => total + message.content.length, 0);
  }
  return list;
}
