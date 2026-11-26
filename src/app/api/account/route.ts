import type { NextRequest } from "next/server";
import { AppError, errorResponse } from "@/lib/api/errors";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient, getAuthUser } from "@/lib/supabase/server";
import { limitAuthenticatedUser } from "@/lib/api/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function collectPaths(client: ReturnType<typeof createAdminClient>, bucket: string, folder: string): Promise<string[]> {
  const output: string[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await client.storage.from(bucket).list(folder, { limit: 500, offset });
    if (error) throw error;
    const entries = data ?? [];
    for (const entry of entries) {
      const path = `${folder}/${entry.name}`;
      if (entry.id === null) output.push(...await collectPaths(client, bucket, path));
      else output.push(path);
    }
    if (entries.length < 500) return output;
  }
}

export async function DELETE(request: NextRequest) {
  const requestId = crypto.randomUUID();
  try {
    const origin = request.headers.get("origin");
    if (origin && origin !== request.nextUrl.origin) throw new AppError("FORBIDDEN", "This request is not allowed.");
    const supabase = await createClient();
    const user = await getAuthUser(supabase);
    if (!user) throw new AppError("UNAUTHORIZED", "Please sign in to continue.");
    const limit = await limitAuthenticatedUser(supabase, "account-delete", user.id);
    if (!limit.success) throw new AppError("RATE_LIMITED", "Please wait a moment before trying again.");

    let admin: ReturnType<typeof createAdminClient>;
    try {
      admin = createAdminClient();
    } catch {
      throw new AppError("CONFIGURATION", "Account deletion needs the server-side Supabase secret key to be configured.");
    }

    for (const bucket of ["attachments", "avatars"]) {
      const paths = await collectPaths(admin, bucket, user.id);
      for (let offset = 0; offset < paths.length; offset += 100) {
        const { error } = await admin.storage.from(bucket).remove(paths.slice(offset, offset + 100));
        if (error) throw error;
      }
    }

    const { error } = await admin.auth.admin.deleteUser(user.id);
    if (error) throw error;
    await supabase.auth.signOut({ scope: "local" });
    return Response.json({ ok: true }, { status: 200, headers: { "cache-control": "no-store" } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
