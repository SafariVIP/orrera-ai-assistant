import { authedRoute } from "@/lib/api/route";
import { profileInputSchema } from "@/lib/persistence/profile-schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = authedRoute({
  body: profileInputSchema,
  maxBodyBytes: 2_000,
  rateLimit: { name: "profile-write", max: 20, windowMs: 60_000 },
}, async ({ body, supabase, user }) => {
  const result = await supabase.from("profiles").upsert({ id: user.id, display_name: body.displayName }, { onConflict: "id" });
  if (result.error) throw result.error;
  return Response.json({ ok: true });
});
