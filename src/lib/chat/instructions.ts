export const MAX_SYSTEM_INSTRUCTION_CHARS = 8_000; // mirrors chatRequestSchema

/**
 * Combines the pieces that shape a chat into one system instruction:
 * the workspace role, project instructions, then what the user said about themselves.
 * Returns undefined when there is nothing to send.
 */
export function buildSystemInstruction(parts: {
  workspace?: string;
  project?: string;
  custom?: string;
}): string | undefined {
  const sections: string[] = [];
  if (parts.workspace?.trim()) sections.push(`Role for this chat:\n${parts.workspace.trim()}`);
  if (parts.project?.trim()) sections.push(`Project instructions:\n${parts.project.trim()}`);
  if (parts.custom?.trim()) sections.push(`About the user and how they want answers:\n${parts.custom.trim()}`);
  if (sections.length === 0) return undefined;
  return sections.join("\n\n").slice(0, MAX_SYSTEM_INSTRUCTION_CHARS);
}
