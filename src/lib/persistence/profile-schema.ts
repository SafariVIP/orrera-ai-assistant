import { z } from "zod";

export const profileInputSchema = z.object({
  displayName: z.string().trim().min(1).max(120),
}).strict();
