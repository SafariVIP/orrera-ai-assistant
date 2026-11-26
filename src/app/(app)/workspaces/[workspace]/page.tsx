import { notFound } from "next/navigation";
import { WorkspaceClient } from "@/components/pages/workspace-client";
import { WORKSPACE_IDS } from "@/lib/workspaces/gemini";

export default async function WorkspacePage({ params }: { params: Promise<{ workspace: string }> }) {
  const { workspace } = await params;
  if (!WORKSPACE_IDS.includes(workspace as (typeof WORKSPACE_IDS)[number])) notFound();
  return <WorkspaceClient key={workspace} workspace={workspace as (typeof WORKSPACE_IDS)[number]} />;
}
