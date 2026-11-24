import type { Conversation } from "./types";

/** Renders a conversation as Markdown for download. */
export function conversationToMarkdown(conversation: Conversation): string {
  const lines: string[] = [`# ${conversation.title}`, ""];
  if (conversation.sample) lines.push("> Sample conversation (development data, not model output).", "");
  for (const m of conversation.messages) {
    if (m.status === "error" && !m.text.trim()) continue;
    lines.push(m.role === "user" ? "## You" : "## Assistant", "", m.text.trim(), "");
  }
  return `${lines.join("\n").trimEnd()}\n`;
}
