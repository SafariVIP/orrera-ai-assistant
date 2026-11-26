import type { Draft } from "./draft";
import { buildSystemInstruction } from "./instructions";
import { getWorkspace } from "./prompts";
import type { Conversation, Project } from "./types";

export type ResolvedContext = {
  projectId?: string;
  workspaceId?: string;
  systemInstruction?: string;
};

/**
 * What shapes a chat besides its messages. An existing conversation keeps its own
 * workspace and project; a new one takes them from the composer draft. Deleted
 * projects and unknown workspaces are ignored rather than failing the send.
 */
export function resolveChatContext(input: {
  conversation?: Pick<Conversation, "projectId" | "workspaceId">;
  draft: Pick<Draft, "projectId" | "workspaceId">;
  projects: readonly Pick<Project, "id" | "instructions">[];
  customInstructions: string;
  language?: string;
}): ResolvedContext {
  const source = input.conversation ?? input.draft;
  const workspace = getWorkspace(source.workspaceId);
  const project = source.projectId ? input.projects.find((p) => p.id === source.projectId) : undefined;
  const language = ({ en: "English", ur: "Urdu", ar: "Arabic", es: "Spanish", fr: "French", de: "German" } as Record<string, string>)[input.language ?? "en"] ?? "English";
  const systemInstruction = buildSystemInstruction({
    workspace: workspace?.instruction,
    project: project?.instructions,
    custom: [input.customInstructions, language !== "English" ? `Respond in ${language} unless the user requests a different language.` : ""].filter(Boolean).join("\n\n"),
  });
  return {
    ...(project ? { projectId: project.id } : {}),
    ...(workspace ? { workspaceId: workspace.id } : {}),
    ...(systemInstruction ? { systemInstruction } : {}),
  };
}
