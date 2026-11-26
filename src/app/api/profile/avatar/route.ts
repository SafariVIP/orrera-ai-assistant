import type { NextRequest } from "next/server";
import { AppError } from "@/lib/api/errors";
import { authedRoute } from "@/lib/api/route";
import { logger } from "@/lib/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function inspectImage(bytes: Uint8Array): { mime: string; extension: string } | null {
  if (bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value)) {
    return { mime: "image/png", extension: "png" };
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: "image/jpeg", extension: "jpg" };
  }
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") {
    return { mime: "image/webp", extension: "webp" };
  }
  return null;
}

const upload = authedRoute<undefined>({ maxBodyBytes: 2_200_000, rateLimit: { name: "avatar-upload", max: 8, windowMs: 60_000 } }, async ({ request, supabase, user }) => {
  const lengthHeader = request.headers.get("content-length");
  const length = lengthHeader === null ? null : Number(lengthHeader);
  if (length !== null && (!Number.isFinite(length) || length <= 0 || length > 2_200_000)) {
    throw new AppError("PAYLOAD_TOO_LARGE", "Choose an image smaller than 2 MB.");
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw new AppError("BAD_REQUEST", "Choose an image file to upload.");
  }
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0 || file.size > 2 * 1024 * 1024) {
    throw new AppError("VALIDATION_FAILED", "Choose a non-empty image smaller than 2 MB.");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const image = inspectImage(bytes);
  if (!image) throw new AppError("VALIDATION_FAILED", "Use a valid PNG, JPEG, or WebP image.");

  const { data: previous } = await supabase.from("profiles").select("avatar_path").eq("id", user.id).maybeSingle();

  const path = `${user.id}/${crypto.randomUUID()}.${image.extension}`;
  const uploaded = await supabase.storage.from("avatars").upload(path, bytes, {
    contentType: image.mime,
    upsert: false,
    cacheControl: "3600",
  });
  if (uploaded.error) throw uploaded.error;

  const profile = await supabase.from("profiles").upsert({ id: user.id, avatar_path: path }, { onConflict: "id" });
  if (profile.error) {
    await supabase.storage.from("avatars").remove([path]);
    throw profile.error;
  }

  if (previous?.avatar_path && previous.avatar_path !== path) {
    const { error } = await supabase.storage.from("avatars").remove([previous.avatar_path]);
    if (error) logger.warn("avatar_previous_cleanup_failed", { userId: user.id, errorName: error.name });
  }

  const signed = await supabase.storage.from("avatars").createSignedUrl(path, 3600);
  if (signed.error || !signed.data) throw signed.error ?? new Error("Could not create an avatar preview URL.");
  return Response.json({ path, avatarUrl: signed.data.signedUrl }, { headers: { "cache-control": "private, no-store" } });
});

export const POST = (request: NextRequest) => upload(request);

export const DELETE = authedRoute<undefined>({ rateLimit: { name: "avatar-delete", max: 8, windowMs: 60_000 } }, async ({ supabase, user }) => {
  const { data: profile, error: readError } = await supabase.from("profiles").select("avatar_path").eq("id", user.id).maybeSingle();
  if (readError) throw readError;
  if (profile?.avatar_path) {
    const { error } = await supabase.storage.from("avatars").remove([profile.avatar_path]);
    if (error) throw error;
    const { error: updateError } = await supabase.from("profiles").update({ avatar_path: null }).eq("id", user.id);
    if (updateError) throw updateError;
  }
  return Response.json({ ok: true });
});
