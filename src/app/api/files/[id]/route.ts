import type { NextRequest } from "next/server";
import { AppError, errorResponse } from "@/lib/api/errors";
import { attachmentIdSchema } from "@/lib/files/schema";
import { deleteGeminiReference, readOwnedAttachment, requireFileRequest } from "@/lib/files/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function DELETE(request: NextRequest, context: Context) {
  const requestId = crypto.randomUUID();
  try {
    const { id } = await context.params;
    const parsed = attachmentIdSchema.safeParse(id);
    if (!parsed.success) return errorResponse(new AppError("VALIDATION_FAILED", "Invalid file ID."), requestId);
    const { supabase } = await requireFileRequest(request, "file-delete");
    const file = await readOwnedAttachment(supabase, parsed.data);
    const { error: storageError } = await supabase.storage.from("attachments").remove([file.storage_path]);
    if (storageError) throw storageError;
    const { error: rowError } = await supabase.from("attachments").delete().eq("id", file.id);
    if (rowError) throw rowError;
    await deleteGeminiReference(file.gemini_file_uri);
    return Response.json({ ok: true }, { headers: { "cache-control": "no-store", "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
