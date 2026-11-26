import "server-only";

import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { publicEnv } from "@/lib/env/public";
import type { Database } from "@/types/database";

/**
 * Per-request server client for Server Components, Route Handlers and
 * Server Actions. Create a new one per request; never share across requests.
 */
export async function createClient(signal?: AbortSignal) {
  const env = publicEnv();
  const cookieStore = await cookies();

  return createServerClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      ...(signal ? { global: { fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, {
        ...init,
        signal: init?.signal ? AbortSignal.any([signal, init.signal]) : signal,
      }) } } : {}),
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // Called from a Server Component, where cookies are read-only.
            // The proxy refreshes the session, so this is safe to ignore.
          }
        },
      },
    },
  );
}

export type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export type AuthUser = { id: string; email: string | null; name: string | null; avatarUrl: string | null };

/**
 * Verified identity for the current request. getClaims() validates the JWT
 * signature; never use getSession() for authorization decisions on the server.
 */
export async function getAuthUser(supabase: ServerSupabase): Promise<AuthUser | null> {
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) return null;
  const meta = (claims as { user_metadata?: Record<string, unknown> }).user_metadata;
  const text = (key: string) => (typeof meta?.[key] === "string" && meta[key] ? (meta[key] as string) : null);
  return {
    id: claims.sub,
    email: typeof claims.email === "string" ? claims.email : null,
    name: text("full_name") ?? text("name"),
    avatarUrl: text("avatar_url") ?? text("picture"),
  };
}
