import { z } from "zod";

export const chatMessageSchema = z.object({
  role: z.enum(["user", "model"]),
  content: z.string().trim().min(1).max(32_000),
});

export type ChatMessage = z.infer<typeof chatMessageSchema>;

export const chatRequestSchema = z
  .object({
    messages: z.array(chatMessageSchema).min(1).max(100),
    model: z.string().max(100).optional(),
    systemInstruction: z.string().max(8_000).optional(),
  })
  .refine((v) => v.messages.at(-1)?.role === "user", {
    message: "The last message must be from the user.",
    path: ["messages"],
  });

export type ChatRequest = z.infer<typeof chatRequestSchema>;
