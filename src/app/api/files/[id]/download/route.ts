import type { NextRequest } from "next/server";
import { AppError, errorResponse } from "@/lib/api/errors";
import { attachmentIdSchema } from "@/lib/files/schema";
import { readOwnedAttachment, requireFileRequest } from "@/lib/files/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

function contentDisposition(name: string, attachment: boolean) {
  const fallback = name.replace(/[^\x20-\x7e]|["\\]/g, "_").slice(0, 180) || "download";
  return `${attachment ? "attachment" : "inline"}; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

export async function GET(request: NextRequest, context: Context) {
  const requestId = crypto.randomUUID();
  try {
    const { id } = await context.params;
    const parsed = attachmentIdSchema.safeParse(id);
    if (!parsed.success) return errorResponse(new AppError("VALIDATION_FAILED", "Invalid file ID."), requestId);
    const { supabase } = await requireFileRequest(request, "file-download");
    const file = await readOwnedAttachment(supabase, parsed.data);
    const { data, error } = await supabase.storage.from("attachments").download(file.storage_path);
    if (error || !data) throw error ?? new Error("File data is unavailable.");
    const forceDownload = request.nextUrl.searchParams.get("download") === "1";
    const disposition = forceDownload ? "attachment" : "inline";
    return new Response(data.stream(), {
      headers: {
        "content-type": file.mime_type,
        "content-length": String(file.size_bytes),
        "content-disposition": contentDisposition(file.file_name, disposition === "attachment"),
        "cache-control": "private, no-store, max-age=0",
        "x-content-type-options": "nosniff",
        "x-request-id": requestId,
      },
    });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
