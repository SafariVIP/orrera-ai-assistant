import { redirect } from "next/navigation";
import { tryPublicEnv } from "@/lib/env/public";
import { createClient, getAuthUser } from "@/lib/supabase/server";

/**
 * Authenticated area. The proxy already redirects signed-out users; this
 * server-side check is defense in depth.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!tryPublicEnv()) {
    return (
      <main className="mx-auto max-w-md px-6 py-12 text-sm text-muted-foreground">
        Supabase is not configured yet. Add the Supabase values to .env.local and restart the dev server.
      </main>
    );
  }
  const supabase = await createClient();
  const user = await getAuthUser(supabase);
  if (!user) redirect("/login");
  return <div className="min-h-dvh">{children}</div>;
}
