import { authedRoute } from "@/lib/api/route";
import { attachmentRowToLibraryFile } from "@/lib/files/library";
import { fileCheckSchema } from "@/lib/files/schema";
import { AppError } from "@/lib/api/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = authedRoute({
  body: fileCheckSchema,
  maxBodyBytes: 2_000,
  rateLimit: { name: "file-check", max: 120, windowMs: 60_000 },
}, async ({ body, supabase }) => {
  if (body.projectId) {
    const project = await supabase.from("projects").select("id").eq("id", body.projectId).maybeSingle();
    if (project.error) throw project.error;
    if (!project.data) throw new AppError("NOT_FOUND", "This project could not be found.");
  }
  const { data, error } = await supabase.from("attachments")
    .select("id,file_name,size_bytes,mime_type,project_id,conversation_id,created_at")
    .eq("sha256", body.sha256)
    .maybeSingle();
  if (error) throw error;
  if (!data) return Response.json({ file: null }, { headers: { "cache-control": "private, no-store" } });
  if (body.projectId && !data.project_id) {
    const updated = await supabase.from("attachments").update({ project_id: body.projectId }).eq("id", data.id)
      .select("id,file_name,size_bytes,mime_type,project_id,conversation_id,created_at").single();
    if (updated.error) throw updated.error;
    return Response.json({ file: attachmentRowToLibraryFile(updated.data), duplicate: true }, { headers: { "cache-control": "private, no-store" } });
  }
  return Response.json({ file: attachmentRowToLibraryFile(data), duplicate: true }, { headers: { "cache-control": "private, no-store" } });
});
