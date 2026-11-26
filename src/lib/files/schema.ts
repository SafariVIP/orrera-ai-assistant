import { z } from "zod";

export const attachmentIdSchema = z.string().uuid();
export const fileCheckSchema = z.object({
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  projectId: z.string().uuid().optional(),
}).strict();
