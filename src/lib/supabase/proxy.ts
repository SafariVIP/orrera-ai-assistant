import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { tryPublicEnv } from "@/lib/env/public";
import { isUiPreview } from "@/lib/preview";
import { createContentSecurityPolicy } from "@/lib/security/csp";

/**
 * Refreshes the Supabase session cookie on every request when Supabase is
 * configured. Authentication is never required: requests pass through whether
 * or not there is a signed-in user, and if Supabase is not configured yet the
 * dev server still runs.
 */
export async function updateSession(request: NextRequest) {
  const env = tryPublicEnv();
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const policy = createContentSecurityPolicy({
    nonce,
    development: process.env.NODE_ENV === "development",
    supabaseUrl: env?.NEXT_PUBLIC_SUPABASE_URL,
  });
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", policy);
  const next = () => {
    const result = NextResponse.next({ request: { headers: requestHeaders } });
    result.headers.set("Content-Security-Policy", policy);
    return result;
  };
  let response = next();
  // UI preview (development only, see src/lib/preview.ts) skips the session refresh.
  if (isUiPreview()) return response;
  if (!env) return response;

  const supabase = createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          const updatedCookies = request.headers.get("cookie");
          if (updatedCookies) requestHeaders.set("cookie", updatedCookies);
          response = next();
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // Do not run code between client creation and getClaims(): it refreshes the session.
  await supabase.auth.getClaims();

  return response;
}
