import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";
import { AppError, errorResponse } from "@/lib/api/errors";
import { authedRoute } from "@/lib/api/route";
import { limitAuthenticatedUser } from "@/lib/api/rate-limit";
import { attachmentRowToLibraryFile } from "@/lib/files/library";
import { attachmentIdSchema } from "@/lib/files/schema";
import { FileInspectionError, inspectUploadedFile, MAX_FILE_BYTES } from "@/lib/files/inspect";
import { createClient, getAuthUser } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const listFiles = authedRoute<undefined>(
  { rateLimit: { name: "file-list", max: 120, windowMs: 60_000 } },
  async ({ supabase }) => {
    const { data, error } = await supabase.from("attachments")
      .select("id,file_name,size_bytes,mime_type,project_id,conversation_id,created_at")
      .order("created_at", { ascending: false })
      .range(0, 499);
    if (error) throw error;
    return Response.json({ files: (data ?? []).map(attachmentRowToLibraryFile) }, { headers: { "cache-control": "private, no-store" } });
  },
);

async function uploadFile(request: NextRequest): Promise<Response> {
  const requestId = crypto.randomUUID();
  let uploadedPath: string | null = null;
  let uploadSupabase: Awaited<ReturnType<typeof createClient>> | null = null;
  try {
    const origin = request.headers.get("origin");
    if (origin && origin !== request.nextUrl.origin) throw new AppError("FORBIDDEN", "This request is not allowed.");
    const lengthHeader = request.headers.get("content-length");
    const length = lengthHeader === null ? null : Number(lengthHeader);
    if (length === null) throw new AppError("BAD_REQUEST", "The upload size couldn't be verified. Please retry the upload.");
    if (!Number.isFinite(length) || length <= 0 || length > MAX_FILE_BYTES + 256_000) {
      throw new AppError("PAYLOAD_TOO_LARGE", "Each file must be 20 MB or smaller.");
    }
    const supabase = await createClient(request.signal);
    uploadSupabase = supabase;
    const user = await getAuthUser(supabase);
    if (!user) throw new AppError("UNAUTHORIZED", "Sign in to store and analyze files.");
    const limit = await limitAuthenticatedUser(supabase, "file-upload", user.id);
    if (!limit.success) throw new AppError("RATE_LIMITED", "You're uploading files too quickly. Wait a moment and try again.");

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw new AppError("BAD_REQUEST", "Choose one file to upload.");
    }
    if (Array.from(form.keys()).some((key) => !["file", "id", "sha256", "projectId"].includes(key)) || form.getAll("file").length !== 1) {
      throw new AppError("BAD_REQUEST", "Upload one file at a time. Extra form fields aren't supported.");
    }
    const rawFile = form.get("file");
    if (!(rawFile instanceof File)) throw new AppError("BAD_REQUEST", "Choose one file to upload.");
    const idResult = attachmentIdSchema.safeParse(form.get("id"));
    if (!idResult.success) throw new AppError("VALIDATION_FAILED", "The upload identifier is invalid.");
    const sha256 = form.get("sha256");
    if (typeof sha256 !== "string" || !/^[0-9a-f]{64}$/.test(sha256)) throw new AppError("VALIDATION_FAILED", "The file fingerprint is invalid.");
    const projectRaw = form.get("projectId");
    const projectCheck = projectRaw ? attachmentIdSchema.safeParse(projectRaw) : null;
    if (projectCheck && !projectCheck.success) throw new AppError("VALIDATION_FAILED", "The project identifier is invalid.");
    const projectId = projectCheck?.success ? projectCheck.data : null;
    if (projectId) {
      const project = await supabase.from("projects").select("id").eq("id", projectId).maybeSingle();
      if (project.error) throw project.error;
      if (!project.data) throw new AppError("NOT_FOUND", "This project could not be found.");
    }

    if (rawFile.size <= 0 || rawFile.size > MAX_FILE_BYTES) throw new AppError("PAYLOAD_TOO_LARGE", "Choose a non-empty file that is 20 MB or smaller.");
    const bytes = Buffer.from(await rawFile.arrayBuffer());
    const actualHash = createHash("sha256").update(bytes).digest("hex");
    if (actualHash !== sha256) throw new AppError("VALIDATION_FAILED", "The file changed while it was being uploaded. Try again.");

    const duplicate = await supabase.from("attachments")
      .select("id,file_name,size_bytes,mime_type,project_id,conversation_id,created_at")
      .eq("sha256", actualHash)
      .maybeSingle();
    if (duplicate.error) throw duplicate.error;
    if (duplicate.data) {
      return Response.json({ file: attachmentRowToLibraryFile(duplicate.data), duplicate: true }, { headers: { "cache-control": "private, no-store", "x-request-id": requestId } });
    }

    let inspection;
    try {
      inspection = await inspectUploadedFile({ name: rawFile.name, declaredMime: rawFile.type, bytes });
    } catch (error) {
      if (error instanceof FileInspectionError) throw new AppError("VALIDATION_FAILED", error.message);
      throw error;
    }

    const storageName = inspection.name.replace(/[^\p{L}\p{N}._ -]/gu, "_").replace(/^\.+/, "").slice(0, 180) || "file";
    const storagePath = `${user.id}/${idResult.data}/${storageName}`;
    const object = await supabase.storage.from("attachments").upload(storagePath, new Blob([new Uint8Array(bytes)], { type: inspection.mimeType }), {
      contentType: inspection.mimeType,
      cacheControl: "3600",
      upsert: false,
    });
    if (object.error) throw object.error;
    uploadedPath = storagePath;
    if (request.signal.aborted) throw new AppError("BAD_REQUEST", "The upload was cancelled.");

    const inserted = await supabase.from("attachments").insert({
      id: idResult.data,
      user_id: user.id,
      project_id: projectId,
      storage_path: storagePath,
      file_name: inspection.name,
      mime_type: inspection.mimeType,
      size_bytes: bytes.byteLength,
      sha256: actualHash,
    }).select("id,file_name,size_bytes,mime_type,project_id,conversation_id,created_at").single();

    if (inserted.error?.code === "23505") {
      await supabase.storage.from("attachments").remove([storagePath]);
      uploadedPath = null;
      const raced = await supabase.from("attachments")
        .select("id,file_name,size_bytes,mime_type,project_id,conversation_id,created_at")
        .eq("sha256", actualHash)
        .maybeSingle();
      if (raced.error) throw raced.error;
      if (raced.data) return Response.json({ file: attachmentRowToLibraryFile(raced.data), duplicate: true }, { headers: { "cache-control": "private, no-store", "x-request-id": requestId } });
    }
    if (inserted.error) throw inserted.error;
    uploadedPath = null;
    return Response.json({ file: attachmentRowToLibraryFile(inserted.data), duplicate: false }, { status: 201, headers: { "cache-control": "private, no-store", "x-request-id": requestId } });
  } catch (error) {
    if (uploadedPath && uploadSupabase) {
      const cleanup = request.signal.aborted ? await createClient().catch(() => null) : uploadSupabase;
      if (cleanup) await cleanup.storage.from("attachments").remove([uploadedPath]).catch(() => undefined);
    }
    const response = errorResponse(error, requestId);
    return response;
  }
}

export const GET = listFiles;
export const POST = uploadFile;
