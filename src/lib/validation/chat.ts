import { z } from "zod";
import { GEMINI_MODEL_ID_PATTERN } from "@/lib/ai/model-config";

export const MAX_CHAT_HISTORY_CHARS = 96_000;

export const chatMessageSchema = z.object({
  role: z.enum(["user", "model"]),
  content: z.string().trim().min(1).max(32_000),
}).strict();

export type ChatMessage = z.infer<typeof chatMessageSchema>;

export const chatRequestSchema = z
  .object({
    messages: z.array(chatMessageSchema).min(1).max(100),
    model: z.string().regex(GEMINI_MODEL_ID_PATTERN).optional(),
    systemInstruction: z.string().max(8_000).optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.messages[0]?.role !== "user") {
      context.addIssue({ code: "custom", message: "The first message must be from the user.", path: ["messages", 0, "role"] });
    }
    if (value.messages.at(-1)?.role !== "user") {
      context.addIssue({ code: "custom", message: "The last message must be from the user.", path: ["messages"] });
    }
    if (value.messages.some((message, index) => index > 0 && message.role === value.messages[index - 1]?.role)) {
      context.addIssue({ code: "custom", message: "Conversation roles must alternate.", path: ["messages"] });
    }
    const chars = value.messages.reduce((total, message) => total + message.content.length, 0);
    if (chars > MAX_CHAT_HISTORY_CHARS) {
      context.addIssue({ code: "custom", message: "Conversation history is too large.", path: ["messages"] });
    }
  });

export type ChatRequest = z.infer<typeof chatRequestSchema>;
