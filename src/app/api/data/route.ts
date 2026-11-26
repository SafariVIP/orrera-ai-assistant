import { NextResponse } from "next/server";
import { authedRoute } from "@/lib/api/route";
import { encodeConversation, encodePreferences, encodeProject, encodeSavedItem, decodeSnapshot } from "@/lib/persistence/codec";
import { syncRequestSchema } from "@/lib/persistence/schema";
import type { Database } from "@/types/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PAGE_SIZE = 500;
const readOptions = { rateLimit: { name: "data-read", max: 120, windowMs: 60_000 } } as const;
const writeOptions = { body: syncRequestSchema, maxBodyBytes: 3_000_000, rateLimit: { name: "data-write", max: 120, windowMs: 60_000 } } as const;

type PageResponse<T> = { data: T[] | null; error: { message: string } | null };

async function readAllPages<T>(fetchPage: (from: number, to: number) => PromiseLike<PageResponse<T>>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await fetchPage(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    const page = data ?? [];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}

function failIfError(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

const getRoute = authedRoute<undefined>(readOptions, async ({ supabase, user }) => {
  const [conversations, messages, projects, instructions, saved, prefResult, profileResult] = await Promise.all([
    readAllPages((from, to) => supabase.from("conversations").select("*").order("updated_at", { ascending: false }).range(from, to)),
    readAllPages((from, to) => supabase.from("messages").select("*").order("created_at", { ascending: true }).range(from, to)),
    readAllPages((from, to) => supabase.from("projects").select("*").order("updated_at", { ascending: false }).range(from, to)),
    readAllPages((from, to) => supabase.from("project_instructions").select("*").range(from, to)),
    readAllPages((from, to) => supabase.from("library_items").select("*").order("created_at", { ascending: false }).range(from, to)),
    supabase.from("user_preferences").select("*").eq("user_id", user.id).maybeSingle(),
    supabase.from("profiles").select("display_name,avatar_path").eq("id", user.id).maybeSingle(),
  ]);
  failIfError(prefResult.error);
  failIfError(profileResult.error);
  const snapshot = decodeSnapshot({
    userId: user.id,
    conversations: conversations as unknown as Record<string, unknown>[],
    messages: messages as unknown as Record<string, unknown>[],
    projects: projects as unknown as Record<string, unknown>[],
    instructions: instructions as unknown as Record<string, unknown>[],
    saved: saved as unknown as Record<string, unknown>[],
    preferences: prefResult.data as unknown as Record<string, unknown> | null,
    profile: profileResult.data as unknown as Record<string, unknown> | null,
  });
  return NextResponse.json(snapshot, { headers: { "cache-control": "private, no-store" } });
});

const postRoute = authedRoute(writeOptions, async ({ body, supabase, user }) => {
  // Only rows whose IDs belong to the verified JWT user are ever written. RLS
  // remains the second authorization boundary if an ID is forged by a client.
  if (body.preferences) {
    const { error } = await supabase.from("user_preferences").upsert(encodePreferences(body.preferences, user.id), { onConflict: "user_id" });
    failIfError(error);
  }

  let saveHistory = body.preferences?.saveHistory;
  if (saveHistory === undefined && (body.conversations.length > 0 || body.deletedConversationIds.length > 0)) {
    const result = await supabase.from("user_preferences").select("save_history").eq("user_id", user.id).maybeSingle();
    failIfError(result.error);
    saveHistory = result.data?.save_history ?? true;
  }
  if (saveHistory === false && body.conversations.length > 0) {
    return NextResponse.json({ error: { code: "FORBIDDEN", message: "Account chat history saving is turned off." } }, { status: 403 });
  }

  if (body.projects.length) {
    const rows = body.projects.map((project) => encodeProject(project, user.id));
    const projectResult = await supabase.from("projects").upsert(rows.map((row) => row.project), { onConflict: "id" });
    failIfError(projectResult.error);
    const instructionResult = await supabase.from("project_instructions").upsert(rows.map((row) => row.instructions), { onConflict: "project_id" });
    failIfError(instructionResult.error);
  }

  if (body.conversations.length) {
    const rows = body.conversations.map((conversation) => encodeConversation(conversation, user.id));
    const conversationResult = await supabase.from("conversations").upsert(rows.map((row) => row.conversation), { onConflict: "id" });
    failIfError(conversationResult.error);
    const messageRows = rows.flatMap((row) => row.messages);
    if (messageRows.length) {
      const messageResult = await supabase.from("messages").upsert(messageRows, { onConflict: "id" });
      failIfError(messageResult.error);
    }

    const attachmentLinks = new Map<string, { conversationId: string; messageId: string; projectId: string | null }>();
    for (const conversation of body.conversations) {
      for (const message of conversation.messages) {
        if (message.role !== "user") continue;
        for (const attachment of message.attachments ?? []) {
          attachmentLinks.set(attachment.id, {
            conversationId: conversation.id,
            messageId: message.id,
            projectId: conversation.projectId ?? attachment.projectId ?? null,
          });
        }
      }
    }
    for (const [attachmentId, link] of attachmentLinks) {
      const linked = await supabase.from("attachments").update({
        conversation_id: link.conversationId,
        message_id: link.messageId,
        project_id: link.projectId,
      }).eq("id", attachmentId).select("id");
      failIfError(linked.error);
      if (linked.data?.length !== 1) throw new Error("A referenced upload isn't available to this account.");
    }
  }

  if (body.deletedMessageIds.length) {
    const result = await supabase.from("messages").delete().in("id", body.deletedMessageIds);
    failIfError(result.error);
  }

  if (body.saved.length) {
    const result = await supabase.from("library_items").upsert(body.saved.map((item) => encodeSavedItem(item, user.id)), { onConflict: "user_id,item_key" });
    failIfError(result.error);
  }
  if (body.deletedSavedIds.length) {
    const result = await supabase.from("library_items").delete().in("id", body.deletedSavedIds);
    failIfError(result.error);
  }
  if (body.deletedConversationIds.length) {
    const result = await supabase.from("conversations").delete().in("id", body.deletedConversationIds);
    failIfError(result.error);
  }
  if (body.deletedProjectIds.length) {
    const result = await supabase.from("projects").delete().in("id", body.deletedProjectIds);
    failIfError(result.error);
  }

  return new NextResponse(null, { status: 204, headers: { "cache-control": "no-store" } });
});

export const GET = getRoute;
export const POST = postRoute;

export type DataDatabase = Database;
